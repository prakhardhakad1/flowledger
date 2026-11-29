import { parseGraph, allocate, formatINR } from '../packages/core/src/index.js';
import { mountSankey, fmt, sumProof } from '../shared/sankey-frame.js';
import { $, $$, url, rangeFill, raf } from '../shared/ui.js';
import { tick, reveal } from '../shared/motion.js';

// ---- theme-aware screenshots
const swap = () => {
  const light = document.documentElement.dataset.theme === 'light' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: light)').matches);
  for (const img of $$('img[data-dark]')) img.src = url(light ? img.dataset.light : img.dataset.dark);
};
swap(); document.addEventListener('fl:theme', swap);

// ---- hero: live Sankey on the real core
const graph = parseGraph(await (await fetch(url('packages/core/examples/freelancer.json'))).text());
const range = $('#income-range'), out = $('#income-out'), badge = $('#sum-badge'), sumText = $('#sum-text'), counter = $('#check-count'), host = $('#hero-sankey');
const sk = mountSankey(host, { title: 'Freelancer month split by rules', format: (v, narrow) => (narrow ? fmt.inrCompact(v) : fmt.inr(v)), caption: 'Where this month\'s payments go' });
rangeFill(range);
let checks = 0;
const render = () => {
  const rupees = Number(range.value);
  const paise = BigInt(rupees) * 100n;
  const result = allocate(graph, { income: paise });
  const p = sumProof(result);
  checks++;
  out.textContent = formatINR(paise);
  badge.classList.toggle('ok', p.ok); badge.classList.toggle('bad', !p.ok);
  sumText.textContent = p.ok ? `sum = input \u2713 ${formatINR(p.lhs)}` : 'MISMATCH';
  counter.textContent = `${checks.toLocaleString('en-US')} exact checks`;
  sk.render(graph, result);
};
const frame = raf(render);
range.addEventListener('input', () => { rangeFill(range); frame(); });
render();

// drag the diagram sideways to change the amount
let drag = null;
host.addEventListener('pointerdown', (e) => { if (e.button) return; drag = { x: e.clientX, v: Number(range.value) }; host.setPointerCapture(e.pointerId); host.classList.add('dragging'); });
host.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const span = Number(range.max) - Number(range.min);
  const v = Math.round((drag.v + ((e.clientX - drag.x) / Math.max(host.clientWidth, 1)) * span * 1.4) / 1000) * 1000;
  const c = Math.min(Number(range.max), Math.max(Number(range.min), v));
  if (c !== Number(range.value)) { range.value = c; rangeFill(range); frame(); tick(out); }
});
const end = () => { drag = null; host.classList.remove('dragging'); };
host.addEventListener('pointerup', end); host.addEventListener('pointercancel', end);

// ---- exact to the paisa demo
const three = parseGraph({ nodes: [{ id: 's', type: 'source' }, { id: 'a', label: 'A', type: 'sink' }, { id: 'b', label: 'B', type: 'sink' }, { id: 'c', label: 'C', type: 'sink' }],
  edges: ['a', 'b', 'c'].map((t) => ({ from: 's', to: t, mode: 'remainder' })) });
const inp = $('#paise-in');
const split = () => {
  const raw = inp.value.trim();
  const note = $('#split-note');
  if (!/^\d{1,12}$/.test(raw)) { note.textContent = 'Type whole paise, digits only (up to 12).'; inp.setAttribute('aria-invalid', 'true'); return; }
  inp.removeAttribute('aria-invalid');
  const amt = BigInt(raw);
  const r = allocate(three, { s: amt });
  const shares = ['a', 'b', 'c'].map((k) => r.sinks[k]);
  const naive = BigInt(Math.round(Number(amt) / 3));
  const naiveTotal = naive * 3n;
  $('#naive-out').textContent = `${formatINR(naive)} \u00d7 3 = ${formatINR(naiveTotal)}`;
  $('#exact-out').textContent = shares.map(formatINR).join(' + ') + ` = ${formatINR(shares.reduce((a, b) => a + b, 0n))}`;
  const lost = amt - naiveTotal;
  note.textContent = lost === 0n ? 'This amount divides evenly, so both agree. Try another.' : lost > 0n ? `Plain rounding lost ${lost} paisa. FlowLedger lost none.` : `Plain rounding invented ${-lost} paisa. FlowLedger invented none.`;
  const max = shares.reduce((a, b) => (a > b ? a : b), 1n);
  $('#split-bars').innerHTML = shares.map((s, i) => `<div class="bar"><i style="width:${Number((s * 100n) / (max || 1n))}%"></i><span class="mono">${'ABC'[i]} ${formatINR(s)}</span></div>`).join('');
  tick($('#exact-out'));
};
inp.addEventListener('input', split); split();
reveal();
