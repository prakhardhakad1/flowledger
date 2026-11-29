// Mission Control: a seeded run streams live. Tanks fill, capped pools spill into cheaper ones, the sum stays exact.
import { $, toast } from '../../../shared/ui.js';
import { reducedMotion, tick as flash } from '../../../shared/motion.js';
import { mountSankey } from '../../../shared/sankey-frame.js';
import { buildGraph } from './policy.js';
import { fmtMicro, pctNum, pctText } from './units.js';
import { renderChart, tickFromX } from './ui/chart.js';
import { h, fill } from './ui/dom.js';
import { S, save, fmt, model, addRun, poolColor } from './common.js';
import { initByo, showVerdict } from './byo.js';
import { tryThis } from './tryit.js';

const q = new URLSearchParams(location.search);
let M = model(), t = 0, playing = false, delay = Number(q.get('delay')) || 60, logAll = false, loop = 0;
const sk = mountSankey($('#flow'), { title: 'Budget to pools', format: (v) => fmt(v), caption: 'Credits flowing from the run budget into each pool', colorOf: (id) => { const i = (M.P?.pools ?? []).findIndex((p) => id === `spent:${p.id}` || id === `room:${p.id}`); return i >= 0 ? poolColor(i) : undefined; } });

function recompute() {
  M = model();
  if (M.ok) t = Math.min(t, M.N);
  render();
}

function render() {
  const bad = !M.ok;
  showVerdict(M);
  $('#seed').disabled = $('#dice').disabled = !!S.imp;
  for (const id of ['play', 'back', 'step', 'reset', 'scrub']) $('#' + id).disabled = bad;
  if (bad) { $('#proof').className = 'proof-badge bad'; $('#proof').textContent = 'The saved policy has errors: ' + M.errors[0].message + ' Fix it in the Policy Studio.'; return; }
  const { P, frames, N } = M, f = frames[t], s = M.sum(t);
  $('#play').setAttribute('aria-pressed', String(playing));
  $('#play-ic').textContent = playing ? '\u275A\u275A' : '\u25B6';
  $('#play-tx').textContent = playing ? 'Pause' : t >= N ? 'Replay' : t > 0 ? 'Resume' : 'Simulate run';
  $('#run-state').textContent = playing ? 'Live' : t >= N ? 'Run complete' : t > 0 ? 'Paused' : 'Ready';
  const sc = $('#scrub'); sc.max = String(N); sc.value = String(t); sc.setAttribute('aria-valuetext', `task ${t} of ${N}`);
  $('#tickout').textContent = `task ${t} / ${N}`;
  const sv = $('#saved'), txt = fmt(s.saved < 0n ? 0n : s.saved);
  if (sv.textContent !== txt) { sv.textContent = txt; if (playing) flash(sv); }
  sv.classList.toggle('long', txt.length > 9);
  $('#saved-sub').textContent = t === 0 ? 'Press play. The same tasks run twice: once with the governor, once without.' : `After ${t} tasks: ${fmt(s.ungovDemand)} demanded without the governor, ${fmt(s.governedSpent)} spent with it.`;
  const pr = f.proof;
  $('#proof').className = 'proof-badge ' + (pr.ok ? '' : 'bad');
  fill($('#proof'), h('span', { class: 'pb' }, pr.ok ? '\u2713 EXACT' : '\u2715 BROKEN'), h('span', { class: 'pf' }, `task ${f.tick}: pools ${fmtMicro(pr.pools)} + unallocated ${fmtMicro(pr.unallocated)} = budget ${fmtMicro(pr.budget)} micro-credits`));
  kpis(s); tanks(P, f); compare(P, s); log();
  sk.render(buildGraph(P, f.spent), f.result);
  $('#chart').innerHTML = renderChart({ budget: P.budget, reserve: M.reserve, frames, ungov: M.ungov, tick: t, fmt });
  const ev = f.events.find((e) => e.level === 'cap');
  if (ev && playing) $('#sr').textContent = ev.text;
}

function kpis(s) {
  const kp = (b, sp, d) => h('div', { class: 'stat' }, h('b', null, b), h('span', null, sp), h('span', { class: 'kd' }, d));
  fill($('#kpis'),
    kp(fmt(s.governedSpent), 'Spent so far', `of ${fmt(M.P.budget)} budget`),
    kp(fmt(s.overspend), 'Overspend avoided', s.overspend > 0n ? 'would have broken the budget' : 'within budget so far'),
    kp(String(s.completed), 'Tasks completed', `${s.ungovCompleted} without${s.ungovStoppedAt ? `, hard stop at ${s.ungovStoppedAt}` : ''}`),
    kp(`${s.pctDowngradedNum.toFixed(1)}%`, 'Downgraded, not stopped', `${s.downgraded} tasks on a cheaper model`));
}

function tanks(P, f) {
  const out = {}, inb = {}, capHit = new Set(), saved = {};
  for (let i = 1; i <= t; i++) {
    const fr = M.frames[i];
    for (const e of fr.events) if (e.level === 'cap') capHit.add(e.pool);
    const d = fr.decision;
    if (d.kind === 'downgrade') { out[d.pool] = (out[d.pool] ?? 0) + 1; inb[d.ranOn] = (inb[d.ranOn] ?? 0) + 1; const k = d.pool + '>' + d.ranOn; saved[k] = (saved[k] ?? { n: 0, v: 0n, from: d.pool, to: d.ranOn }); saved[k].n++; saved[k].v += d.wanted - d.cost; }
  }
  const byId = new Map(P.pools.map((p) => [p.id, p]));
  fill($('#tanks'), P.pools.map((p, i) => {
    const spent = f.spent[p.id], share = M.shares[p.id], cap = p.cap, limit = cap ?? share;
    const max = [share, cap ?? 0n, spent, 1n].reduce((a, b) => (a > b ? a : b));
    const used = limit > 0n ? Number((spent * 1000n) / limit) / 10 : 0;
    const spilling = capHit.has(p.id);
    const to = byId.get(p.spillTo ?? P.slackTo);
    const st = spilling ? `\u21E3 SPILLING to ${P.models[to.model].label}` : used >= 80 ? '\u25B2 NEAR LIMIT' : '\u25CF OK';
    return h('article', { class: `tank ${spilling ? 'spill' : used >= 80 ? 'near' : ''}`, style: `--c:${poolColor(i)}`, 'aria-label': `${p.label}: ${st}` },
      h('div', { class: 'tank-h' }, h('span', { class: 'badge', 'aria-hidden': 'true' }, p.label[0]), h('strong', null, p.label), h('span', { class: 'mdl' }, P.models[p.model].label)),
      h('div', { class: 'vessel', role: 'img', 'aria-label': `${p.label} spent ${fmt(spent)} of ${cap === null ? 'share' : 'cap'} ${fmt(limit)}` },
        h('div', { class: 'water', style: `height:${pctNum(spent, max)}%` }),
        h('div', { class: 'mark', style: `bottom:${pctNum(share, max)}%` }, h('em', null, 'share')),
        cap !== null ? h('div', { class: 'mark cap', style: `bottom:${pctNum(cap, max)}%` }, h('em', null, 'cap')) : null),
      h('div', { class: 'tank-n' }, h('span', null, `${fmt(spent)} spent`), h('span', null, `${pctText(spent, limit > 0n ? limit : 1n)}%`)),
      h('div', { class: 'tank-st' }, st),
      h('div', { class: 'tank-n' }, h('span', null, out[p.id] ? `${out[p.id]} out` : 'no spill out'), h('span', null, inb[p.id] ? `${inb[p.id]} in` : '')));
  }));
  const routes = Object.values(saved);
  const name = (id) => byId.get(id).label;
  fill($('#spillway'), routes.length ? routes.map((r) => h('li', null, `${name(r.from)} \u2192 ${name(r.to)}: `, h('b', null, `${r.n} tasks`), `, ${fmt(r.v)} credits cheaper`)) : h('li', null, 'No pool has hit its cap yet. Press play and watch.'));
}

function compare(P, s) {
  const maxV = [P.budget, s.ungovDemand, s.governedSpent].reduce((a, b) => (a > b ? a : b)) || 1n;
  const bar = (cls, v, label, note) => h('div', { class: 'cbar ' + cls },
    h('div', { class: 'ctop' }, h('span', null, label), h('span', { class: 'num' }, fmt(v))),
    h('div', { class: 'track', role: 'img', 'aria-label': `${label}: ${fmt(v)} of budget ${fmt(P.budget)}` },
      h('i', { class: 'fillb', style: `width:${pctNum(v > P.budget ? P.budget : v, maxV)}%` }),
      v > P.budget ? h('i', { class: 'over', style: `left:${pctNum(P.budget, maxV)}%;width:${pctNum(v - P.budget, maxV)}%` }) : null,
      h('i', { class: 'bmark', style: `left:${pctNum(P.budget, maxV)}%`, title: 'Budget' })),
    h('p', { class: 'cn' }, note));
  fill($('#cmp'),
    bar('bad', s.ungovDemand, 'Without the governor', s.ungovDemand > P.budget ? `Over budget by ${fmt(s.overspend)}. ${s.ungovStoppedAt ? `Hard stop at task ${s.ungovStoppedAt}.` : ''}` : 'Within budget so far.'),
    bar('good', s.governedSpent, 'With Agent Meter', `${pctText(s.governedSpent, P.budget)}% of the budget. Reserve ${fmt(M.reserve)} untouched. ${s.completed} tasks done${s.deferred ? `, ${s.deferred} deferred` : ', none dropped'}.`));
}

function log() {
  const ic = { cap: '\u21E3', down: '\u2193', warn: '\u25B2', err: '\u2715', done: '\u2713', info: '\u00B7' };
  const idx = new Map(M.P.pools.map((p, i) => [p.id, i]));
  const all = M.frames.slice(1, t + 1).flatMap((x) => x.events).filter((e) => logAll || e.level !== 'info').reverse().slice(0, 120);
  fill($('#log'), all.length ? all.map((e) => h('li', { class: `ev ${e.level}`, style: idx.has(e.pool) ? `--c:${poolColor(idx.get(e.pool))}` : null }, h('span', { class: 'tn' }, 'T' + String(e.tick).padStart(3, '0')), h('span', { 'aria-hidden': 'true' }, ic[e.level]), h('span', null, e.text))) : h('li', { class: 'ev empty' }, 'Nothing yet. Events appear as pools fill up.'));
}

// ---- transport ----
function setPlaying(on) {
  playing = on && M.ok; clearTimeout(loop);
  if (playing) { if (t >= M.N) t = 0; step(); } else render();
}
function step() {
  if (!playing) return;
  t++; render();
  if (t >= M.N) { playing = false; render(); return; }
  loop = setTimeout(step, delay);
}
const go = (n) => { t = Math.max(0, Math.min(M.N, n)); render(); };

$('#play').onclick = () => setPlaying(!playing);
$('#step').onclick = () => { setPlaying(false); go(t + 1); };
$('#back').onclick = () => { setPlaying(false); go(t - 1); };
$('#reset').onclick = () => { setPlaying(false); go(0); };
$('#scrub').oninput = (e) => { setPlaying(false); go(Number(e.target.value)); };
$('#speed').onchange = (e) => { delay = Number(e.target.value); };
const seedEl = $('#seed');
seedEl.value = S.seed;
seedEl.onchange = () => { S.seed = seedEl.value.trim() || 'kiroween'; seedEl.value = S.seed; save(); recompute(); };
$('#dice').onclick = () => { seedEl.value = Math.random().toString(36).slice(2, 7); seedEl.onchange(); };
$('#units').setAttribute('aria-pressed', String(S.units === 'micro'));
$('#units').onclick = () => { S.units = S.units === 'micro' ? 'credits' : 'micro'; $('#units').setAttribute('aria-pressed', String(S.units === 'micro')); $('#units').textContent = S.units === 'micro' ? 'Show credits' : 'Show micro-credits'; save(); render(); };
$('#logall').onchange = (e) => { logAll = e.target.checked; log(); };
$('#chart').addEventListener('click', (e) => { const svg = $('#chart svg'); if (svg && M.ok) { setPlaying(false); go(tickFromX(svg, e.clientX, M.N)); } });
$('#save-run').onclick = () => { if (!M.ok) return toast('Fix the policy first', 'bad'); addRun(); toast('Saved to history'); };
document.addEventListener('keydown', (e) => {
  if (/INPUT|TEXTAREA|SELECT|BUTTON|SUMMARY/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === ' ') { e.preventDefault(); setPlaying(!playing); }
  else if (e.key === 'ArrowRight') { setPlaying(false); go(t + 1); } else if (e.key === 'ArrowLeft') { setPlaying(false); go(t - 1); }
});

// An import starts at the end of the run so the before/after is on screen; the play button replays it.
initByo((fresh) => {
  setPlaying(false); recompute(); t = 0;
  if (fresh && M.ok) { if (q.get('tick')) go(M.N); else if (reducedMotion()) go(Math.round(M.N * 0.7)); else setPlaying(true); }
  render();
});
tryThis({ key: 'am', before: '.hero', text: 'Load a sample usage log below and watch the governor replay a real run.', linkText: 'Load Kiro Crew sample', href: '?sample=kiro-crew' });

if (M.ok) {
  if (q.get('tick')) t = Math.min(Number(q.get('tick')) || 0, M.N);
  else if (reducedMotion()) t = Math.round(M.N * 0.7);
}
render();
if (M.ok && !reducedMotion() && !q.get('tick') && q.get('play') !== '0') setPlaying(true);
