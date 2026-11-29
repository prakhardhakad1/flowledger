import { INVARIANTS, runProof } from './proof-core.js';
import { $, esc } from '../shared/ui.js';
import { reducedMotion } from '../shared/motion.js';

const C = 2 * Math.PI * 52;
const el = { fg: $('#ring-fg'), pct: $('#ring-pct'), sub: $('#ring-sub'), done: $('#n-done'), viol: $('#n-viol'), rate: $('#n-rate'), checks: $('#n-checks'), where: $('#where'), run: $('#run'), stop: $('#stop'), tile: $('#viol-tile') };
const fmt = (n) => Math.round(n).toLocaleString('en-US');
$('#inv-list').innerHTML = INVARIANTS.map((i) => `<div class="check" data-id="${i.id}"><span class="mark" aria-hidden="true">&middot;</span><div class="name"><b>${esc(i.name)}</b><small>${esc(i.note)}</small></div><span class="n">0</span></div>`).join('');

let worker = null, mainStop = false, running = false;
const paint = (p) => {
  const frac = p.done / p.total;
  el.fg.style.strokeDashoffset = String(C * (1 - frac));
  el.pct.textContent = `${Math.floor(frac * 100)}%`;
  el.sub.textContent = p.finished ? 'done' : 'running';
  el.done.textContent = fmt(p.done);
  const viol = Object.values(p.counts).reduce((a, c) => a + c.fail, 0) + (p.escaped ?? 0);
  el.viol.textContent = fmt(viol);
  el.tile.classList.toggle('bad-tile', viol > 0);
  el.rate.textContent = fmt(p.done / Math.max(p.ms / 1000, 0.001));
  el.checks.textContent = fmt(Object.values(p.counts).reduce((a, c) => a + c.pass + c.fail, 0));
  for (const i of INVARIANTS) {
    const row = $(`.check[data-id="${i.id}"]`), c = p.counts[i.id];
    row.classList.toggle('pass', c.fail === 0 && c.pass > 0); row.classList.toggle('fail', c.fail > 0);
    $('.mark', row).textContent = c.fail ? '\u2715' : c.pass ? '\u2713' : '\u00b7';
    $('.n', row).textContent = c.fail ? `${fmt(c.fail)} failed` : fmt(c.pass);
  }
  const out = $('#inject-out');
  if (p.injected) {
    const ok = p.escaped === 0;
    out.innerHTML = `<span class="pill ${ok ? 'ok' : 'bad'}"><span class="dot"></span>${fmt(p.caught)} of ${fmt(p.injected)} injected bugs caught</span> <span class="hint">${ok ? 'Conservation check is alive.' : 'Some escaped. The proof is broken.'}</span>`;
  }
  $('#fail-wrap').hidden = !p.failures.length;
  $('#fail-body').innerHTML = p.failures.map((f) => `<tr><td>${esc(f.invariant)}</td><td class="num">${f.seed}</td><td class="num">${f.index}</td></tr>`).join('');
  if (p.finished) end('finished');
};
function end(why) {
  running = false; el.run.disabled = false; el.stop.disabled = true;
  el.where.textContent = why === 'finished' ? (worker ? 'finished (Web Worker)' : 'finished') : 'stopped';
  el.where.className = `pill ${why === 'finished' ? 'ok' : ''}`;
  if (worker) { worker.terminate(); worker = null; }
}
function start() {
  const seedStr = $('#seed').value.trim(), err = $('#seed-err');
  if (!/^\d{1,10}$/.test(seedStr) || Number(seedStr) > 4294967295) { err.hidden = false; err.textContent = 'Seed must be a whole number from 0 to 4294967295.'; $('#seed').setAttribute('aria-invalid', 'true'); return; }
  err.hidden = true; $('#seed').removeAttribute('aria-invalid');
  const opts = { seed: Number(seedStr), total: Number($('#total').value), inject: $('#inject').checked };
  $('#inject-out').innerHTML = opts.inject ? '<span class="pill hot">armed</span>' : '<span class="pill">off</span>';
  running = true; mainStop = false; el.run.disabled = true; el.stop.disabled = false; el.where.className = 'pill live'; el.where.innerHTML = '<span class="dot"></span>running';
  try {
    if (/[?&](noworker|still)=1/.test(location.search)) throw new Error('worker disabled');
    worker = new Worker(new URL('./proof-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => { if (e.data.error) { fallback(opts, e.data.error); } else paint(e.data); };
    worker.onerror = () => fallback(opts, 'worker failed');
    worker.postMessage({ cmd: 'start', ...opts });
  } catch (e) { fallback(opts, String(e)); }
}
// shortcut: main-thread fallback is chunked with setTimeout, so the UI stays alive but is slower than the worker.
function fallback(opts) {
  if (worker) { worker.terminate(); worker = null; }
  el.where.textContent = 'running (main thread)';
  runProof(opts, paint, () => mainStop);
}
$('#ctl').addEventListener('submit', (e) => { e.preventDefault(); if (!running) start(); });
el.stop.addEventListener('click', () => { mainStop = true; if (worker) worker.postMessage({ cmd: 'stop' }); end('stopped'); });
$('#inject').addEventListener('change', () => { if (!running) start(); });
start();
void reducedMotion;
