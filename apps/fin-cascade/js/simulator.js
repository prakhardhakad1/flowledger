// Simulator page: 12 uneven months through one plan. Logic is in sim.js; this file draws and plays it.
import { $, esc, rangeFill } from '../../../shared/ui.js';
import { mountSankey, fmt as sfmt } from '../../../shared/sankey-frame.js';
import { reducedMotion, tick } from '../../../shared/motion.js';
import { h, fill } from './dom.js';
import { fmt, parseRupees, pctOf } from './money.js';
import { KIND_LABEL } from './plan.js';
import { MONTHS, STYLES, simulate, incomesFor } from './sim.js';
import { plan, sim, saveSim, simIncomes } from './common.js';

const KINDS = Object.keys(KIND_LABEL);
const sky = mountSankey($('#sankey'), { title: 'Money flow for the selected month', format: (v, n) => (n ? sfmt.inrCompact(v) : fmt(v)), caption: 'Where this month goes' });
const compact = (p) => sfmt.inrCompact(p);
let S = null, timer = 0;

// ---- setup controls ----
const styleBtns = Object.entries(STYLES).map(([k, s]) => h('button', { type: 'button', 'aria-pressed': 'false', 'data-style': k, onclick: () => { sim.style = k; sim.incomes = incomesFor(k, sim.avg); fillMonths(); recalc(); } }, s.label));
fill($('#styles'), styleBtns);
const monthInputs = MONTHS.map((m, i) => { const input = h('input', { class: 'input', type: 'text', inputmode: 'decimal', autocomplete: 'off', 'aria-label': `${m} income in rupees`, oninput: (e) => { const p = parseRupees(e.target.value); e.target.setAttribute('aria-invalid', String(p === null)); if (p === null) return; sim.incomes[i] = (p / 100n).toString(); sim.style = 'custom'; recalc(); } }); return { input, el: h('div', { class: 'field' }, h('label', null, m), input) }; });
fill($('#months'), monthInputs.map((x) => x.el));
function fillMonths() { monthInputs.forEach((x, i) => { x.input.value = sim.incomes[i]; }); $('#avg').value = String(sim.avg); }
$('#avg').addEventListener('input', (e) => { const p = parseRupees(e.target.value); e.target.setAttribute('aria-invalid', String(p === null || p === 0n)); if (!p) return; sim.avg = Number(p / 100n); if (STYLES[sim.style]) { sim.incomes = incomesFor(sim.style, sim.avg); fillMonths(); recalc(); } });

const gb = $('#goal-bucket');
function fillGoalOptions() {
  const ids = plan.plan.rules.map((r) => [r.id, r.label]);
  if (!ids.some(([id]) => id === sim.goal.bucketId)) sim.goal.bucketId = (plan.plan.rules.find((r) => r.kind === 'spend') ?? plan.plan.rules[0])?.id ?? '';
  fill(gb, ids.map(([id, l]) => h('option', { value: id, selected: id === sim.goal.bucketId }, l)));
  $('#goal-name').value = sim.goal.name; $('#goal-amt').value = String(sim.goal.amount);
}
gb.addEventListener('change', () => { sim.goal.bucketId = gb.value; recalc(); });
$('#goal-name').addEventListener('input', (e) => { sim.goal.name = e.target.value; recalc(); });
$('#goal-amt').addEventListener('input', (e) => { const p = parseRupees(e.target.value); e.target.setAttribute('aria-invalid', String(!p)); if (!p) return; sim.goal.amount = Number(p / 100n); recalc(); });

// ---- run ----
function recalc() {
  const goal = { bucketId: sim.goal.bucketId, label: sim.goal.name, amount: BigInt(sim.goal.amount) * 100n };
  S = simulate(plan.plan, simIncomes(), goal);
  styleBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.style === sim.style)));
  const lean = S.months.filter((m) => m.view.impact.billsShort > 0n).length;
  $('#year-note').textContent = `Year total ${fmt(S.total)}. ${lean ? `${lean} month${lean > 1 ? 's' : ''} could not cover all bills.` : 'Every month covered all bills.'}`;
  const ok = S.ok;
  $('#sim-proof').className = `pill ${ok ? 'ok' : 'bad'}`; $('#sim-proof').textContent = ok ? '\u2713 all 12 months exact' : 'a month failed its proof';
  drawCharts(); drawTimeline(); drawMonth(false); saveSim();
}

// ---- one month ----
function drawMonth(animate) {
  const m = S.months[sim.month], v = m.view;
  $('#month').value = String(sim.month); $('#month').style.setProperty('--fill', `${(sim.month / 11) * 100}%`);
  $('#month-label').textContent = `${MONTHS[sim.month]} \u00B7 month ${sim.month + 1}`;
  $('#sk-income').textContent = fmt(m.income);
  sky.render(v.graph, v.result);
  const gid = sim.goal.bucketId, gAmt = BigInt(sim.goal.amount) * 100n;
  const bal = (id) => m.balances[id] ?? 0n;
  const rows = v.buckets.filter((b) => b.id !== 'gstvault' || bal(b.id) > 0n);
  const scale = rows.reduce((a, b) => { const r = plan.plan.rules.find((x) => x.id === b.id); const cap = r?.target ? BigInt(r.target) : S.balances[b.id] ?? 0n; return cap > a ? cap : a; }, 1n);
  fill($('#balances'), rows.map((b) => {
    const r = plan.plan.rules.find((x) => x.id === b.id), cap = r?.target ? BigInt(r.target) : S.balances[b.id] || 1n;
    const w = Number((bal(b.id) * 1000n) / (cap > 0n ? cap : 1n)) / 10;
    const bar = h('i', { style: `width:${Math.min(100, w)}%` });
    return h('div', { class: `bal k-${b.kind}` }, h('span', null, b.label, r?.target ? h('span', { class: 'faint' }, ` / ${compact(BigInt(r.target))}${r.saved ? ` (started ${compact(BigInt(r.saved))})` : ''}`) : ''), h('div', { class: 'bar', role: 'img', 'aria-label': `${b.label} balance ${fmt(bal(b.id))}` }, bar), h('span', { class: 'v' }, fmt(bal(b.id))));
  }));
  void scale;
  // goal ring
  const done = gid && bal(gid) >= gAmt, frac = gid && gAmt > 0n ? Math.min(1, Number((bal(gid) * 1000n) / gAmt) / 1000) : 0, C = 2 * Math.PI * 45;
  const label = plan.plan.rules.find((r) => r.id === gid)?.label ?? 'a bucket';
  fill($('#goal-ring'),
    h('div', { 'aria-hidden': 'true' }, svg(`<svg viewBox="0 0 110 110"><circle class="bg" cx="55" cy="55" r="45"/><circle class="fg" cx="55" cy="55" r="45" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - frac)).toFixed(1)}"/></svg>`)),
    h('div', null, h('b', null, `${sim.goal.name || 'Goal'}: ${Math.round(frac * 100)}%`), h('div', { class: 'muted' }, `${fmt(bal(gid))} of ${fmt(gAmt)} in ${label}`), h('div', { class: done ? 'up' : 'faint' }, done ? (S.goalMonth !== null ? `Unlocked in ${MONTHS[S.goalMonth]}` : 'Unlocked') : S.goalMonth === null ? 'Not reached this year' : `Unlocks in ${MONTHS[S.goalMonth]}`)));
  // unlock banner
  const ev = S.events.filter((e) => e.month === sim.month);
  const un = $('#unlock');
  if (ev.length) { fill(un, ev.map((e) => h('div', { class: `unlock-banner${e.kind === 'short' ? ' quiet' : ''}` }, h('span', { class: 'star', 'aria-hidden': 'true' }, e.kind === 'short' ? '!' : '\u2726'), h('span', null, e.text)))); if (animate) tick(un); }
  else fill(un, h('div', { class: 'unlock-banner quiet' }, `${MONTHS[sim.month]}: nothing special. Money flowed as planned.`));
  document.querySelectorAll('#timeline li').forEach((li) => { li.dataset.on = li.dataset.m === String(sim.month) ? '1' : '0'; });
  document.querySelectorAll('#chart1 .col').forEach((c) => c.classList.toggle('dim', c.dataset.m !== String(sim.month)));
  const band = document.querySelector('#chart1 .sel-band'); if (band) band.setAttribute('x', band.dataset.x0 ? String(Number(band.dataset.x0) + sim.month * Number(band.dataset.step)) : '0');
  const mk = document.querySelector('#chart2 .cursor'); if (mk) mk.setAttribute('x1', String(Number(mk.dataset.x0) + sim.month * Number(mk.dataset.step))), mk.setAttribute('x2', mk.getAttribute('x1'));
}
function svg(s) { const t = document.createElement('div'); t.innerHTML = s; return t.firstElementChild; }

// ---- charts ----
const L = 62, R = 12, T = 12, B = 30, W = 960, HH = 300;
function axes(max, step0) {
  let out = '';
  for (let i = 0; i <= 4; i++) { const y = T + ((HH - T - B) * (4 - i)) / 4; out += `<line class="grid-l" x1="${L}" x2="${W - R}" y1="${y}" y2="${y}"/><text x="${L - 8}" y="${y + 4}" text-anchor="end">${esc(compact((max * BigInt(i)) / 4n))}</text>`; }
  MONTHS.forEach((m, i) => { out += `<text x="${L + step0 * (i + 0.5)}" y="${HH - 8}" text-anchor="middle">${m}</text>`; });
  return out;
}
function drawCharts() {
  const step = (W - L - R) / 12;
  // stacked columns by kind
  let max = 1n;
  for (const m of S.months) { const t = m.income > 0n ? m.income : 1n; if (t > max) max = t; }
  const y = (v) => T + (HH - T - B) * (1 - Number((v * 1000n) / max) / 1000);
  let cols = '';
  S.months.forEach((m, i) => {
    let acc = 0n, rects = '';
    for (const k of KINDS) { const a = m.byKind[k]; if (!a) continue; const y1 = y(acc + a), y0 = y(acc); rects += `<rect x="${L + step * i + 6}" y="${y1.toFixed(1)}" width="${(step - 12).toFixed(1)}" height="${Math.max(0.5, y0 - y1).toFixed(1)}" fill="var(--k-${k})"><title>${MONTHS[i]} ${esc(KIND_LABEL[k])}: ${esc(fmt(a))}</title></rect>`; acc += a; }
    if (m.unallocated > 0n) { const y1 = y(acc + m.unallocated); rects += `<rect x="${L + step * i + 6}" y="${y1.toFixed(1)}" width="${(step - 12).toFixed(1)}" height="${Math.max(0.5, y(acc) - y1).toFixed(1)}" fill="var(--k-unalloc)"/>`; }
    cols += `<g class="col" data-m="${i}" tabindex="0" role="button" aria-label="${MONTHS[i]}: income ${esc(fmt(m.income))}. Select month"><rect x="${L + step * i}" y="${T}" width="${step}" height="${HH - T - B}" fill="transparent"/>${rects}</g>`;
  });
  $('#chart1').innerHTML = `<rect class="sel-band" data-x0="${L}" data-step="${step}" x="${L}" y="${T}" width="${step}" height="${HH - T - B}"/>${axes(max, step)}${cols}`;
  fill($('#legend1'), KINDS.filter((k) => S.months.some((m) => m.byKind[k] > 0n)).map((k) => h('li', { class: `k-${k}` }, h('span', { class: 'sw' }), KIND_LABEL[k])));
  // balance lines
  let bmax = 1n;
  const ids = Object.keys(S.balances).sort((a, b) => (S.balances[b] > S.balances[a] ? 1 : -1)).slice(0, 6);
  for (const m of S.months) for (const id of ids) if ((m.balances[id] ?? 0n) > bmax) bmax = m.balances[id];
  const goalAmt = BigInt(sim.goal.amount) * 100n;
  if (ids.includes(sim.goal.bucketId) && goalAmt > bmax && goalAmt < bmax * 3n) bmax = goalAmt;
  const y2 = (v) => T + (HH - T - B) * (1 - Number((v * 1000n) / bmax) / 1000);
  const kindOf = (id) => plan.plan.rules.find((r) => r.id === id)?.kind ?? 'tax';
  let lines = '';
  for (const id of ids) {
    const pts = S.months.map((m, i) => `${(L + step * (i + 0.5)).toFixed(1)},${y2(m.balances[id] ?? 0n).toFixed(1)}`).join(' ');
    lines += `<polyline class="line k-${kindOf(id)}" points="${pts}"/>`;
  }
  if (ids.includes(sim.goal.bucketId)) {
    lines += `<line class="goal-l" x1="${L}" x2="${W - R}" y1="${y2(goalAmt).toFixed(1)}" y2="${y2(goalAmt).toFixed(1)}"/><text x="${W - R}" y="${(y2(goalAmt) - 5).toFixed(1)}" text-anchor="end">${esc(sim.goal.name)} ${esc(compact(goalAmt))}</text>`;
    if (S.goalMonth !== null) lines += `<circle class="marker" r="7" cx="${(L + step * (S.goalMonth + 0.5)).toFixed(1)}" cy="${y2(S.months[S.goalMonth].balances[sim.goal.bucketId]).toFixed(1)}"/>`;
  }
  $('#chart2').innerHTML = `${axes(bmax, step)}${lines}<line class="cursor" data-x0="${L + step / 2}" data-step="${step}" x1="${L + step / 2}" x2="${L + step / 2}" y1="${T}" y2="${HH - B}" stroke="var(--accent)" stroke-width="1.5" stroke-dasharray="3 3"/>`;
  fill($('#legend2'), ids.map((id) => h('li', { class: `k-${kindOf(id)}` }, h('span', { class: 'sw' }), plan.plan.rules.find((r) => r.id === id)?.label ?? 'GST to pay')));
}
$('#chart1').addEventListener('click', (e) => { const c = e.target.closest('.col'); if (c) go(Number(c.dataset.m)); });
$('#chart1').addEventListener('keydown', (e) => { const c = e.target.closest?.('.col'); if (c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); go(Number(c.dataset.m)); } });

function drawTimeline() {
  const items = S.events.length ? S.events : [];
  fill($('#timeline'), items.length ? items.map((e) => h('li', { 'data-m': e.month, class: e.kind === 'short' ? 'k-warn' : e.kind === 'goal' ? 'k-start' : 'k-savings' }, h('span', { class: 'm' }, MONTHS[e.month]), h('span', null, e.text))) : h('li', { class: 'k-other' }, h('span', { class: 'm' }, '\u2013'), h('span', null, 'No milestones this year. Try a bigger average or a smaller goal.')));
}

// ---- play ----
function go(i, animate = true) { sim.month = Math.max(0, Math.min(11, i)); drawMonth(animate); saveSim(); }
$('#month').addEventListener('input', (e) => { stop(); go(Number(e.target.value)); });
const playBtn = $('#play');
function stop() { clearInterval(timer); timer = 0; playBtn.setAttribute('aria-pressed', 'false'); playBtn.innerHTML = '&#9654; Play'; }
playBtn.addEventListener('click', () => {
  if (timer) return stop();
  if (sim.month >= 11) go(0);
  playBtn.setAttribute('aria-pressed', 'true'); playBtn.innerHTML = '&#10074;&#10074; Pause';
  timer = setInterval(() => { if (sim.month >= 11) return stop(); go(sim.month + 1); }, reducedMotion() ? 500 : 1100);
});

rangeFill($('#month'));
fillMonths(); fillGoalOptions(); recalc();
if (new URLSearchParams(location.search).has('end')) go(Number(new URLSearchParams(location.search).get('end')), false);
