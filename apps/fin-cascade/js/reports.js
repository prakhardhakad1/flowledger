// Reports: rupee tracer, tick-off checklist, exports, GST and the explain trace.
import { $, toast, copyText } from '../../../shared/ui.js';
import { h, fill } from './dom.js';
import { fmt, fmtExact } from './money.js';
import { run } from './engine.js';
import { gstPart, KIND_LABEL } from './plan.js';
import { checklistText, checklistCsv, csvCell } from './outputs.js';
import { coinMap } from './trace.js';
import { MONTHS } from './sim.js';
import { plan, simIncomes, ticks, saveTicks, download } from './common.js';

const KIND_NAME = { ...KIND_LABEL, unalloc: 'Unallocated' };
const incomes = simIncomes();
const sourceEl = $('#source');
fill(sourceEl, [h('option', { value: 'now' }, `Current payout`), ...MONTHS.map((m, i) => h('option', { value: `m${i}` }, `Simulator: ${m} (month ${i + 1})`))]);
const q = new URLSearchParams(location.search).get('src');
if (q && [...sourceEl.options].some((o) => o.value === q)) sourceEl.value = q;
let V = null, amount = 0n, srcKey = 'now', sel = null;

const amountFor = (k) => (k === 'now' ? plan.payout : incomes[Number(k.slice(1))]);

function load() {
  srcKey = sourceEl.value; amount = amountFor(srcKey);
  V = run(plan.plan, amount); sel = null;
  $('#src-amount').textContent = fmt(amount);
  drawCoins(); drawCheck(); drawGst(); drawExplain();
  pick(0, false);
}
sourceEl.addEventListener('change', load);

// ---- coins ----
let coins = [], coinEls = [];
function drawCoins() {
  coins = coinMap(V.checklist, amount, 100);
  const kindOf = (id) => V.checklist.find((c) => c.id === id)?.kind ?? 'other';
  coinEls = coins.map((c) => h('button', { type: 'button', class: `coin ${c.id === '__unallocated' ? 'k-unalloc' : `k-${kindOf(c.id)}`}`, 'aria-pressed': 'false', 'aria-label': `Coin ${c.i + 1}: ${c.label}`, title: `${c.label}`, onclick: () => pick(c.i, true) }));
  fill($('#coins'), coinEls);
  const seen = []; for (const c of coins) if (!seen.some((s) => s.id === c.id)) seen.push(c);
  fill($('#coin-key'), seen.map((c) => h('li', { class: c.id === '__unallocated' ? 'k-unalloc' : `k-${kindOf(c.id)}` }, h('span', { class: 'sw' }), `${c.label} ${coins.filter((x) => x.id === c.id).length}`)));
}
function pick(i, focus) {
  const c = coins[i]; if (!c) return;
  sel = c;
  coinEls.forEach((e, k) => { e.setAttribute('aria-pressed', String(k === i)); e.classList.toggle('dim', coins[k].id !== c.id); });
  const lines = V.explain.filter((l) => l.id === c.id || l.to === c.id);
  const det = $('#coin-detail');
  det.className = `coin-detail ${coinEls[i].className.split(' ').find((x) => x.startsWith('k-')) ?? ''}`;
  fill(det,
    h('h3', null, `Coin ${i + 1} of 100 went to ${c.label}`),
    h('div', { class: 'muted' }, `It is the slice of your payout from ${fmt(c.from)} to ${fmt(c.to)}, counting in route order. ${coins.filter((x) => x.id === c.id).length} of the 100 coins end up here.`),
    lines.length ? h('ol', null, lines.map((l) => h('li', null, l.text))) : h('p', { class: 'muted' }, 'No rule claimed this part. It stays in your account.'));
  if (focus) coinEls[i].focus();
}
$('#coins').addEventListener('keydown', (e) => {
  const d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 10, ArrowUp: -10 }[e.key];
  if (!d || !sel) return; e.preventDefault(); pick(Math.max(0, Math.min(99, sel.i + d)), true);
});

// ---- checklist ----
function drawCheck() {
  const done = new Set(ticks[srcKey] ?? []);
  fill($('#checklist'), V.checklist.map((c) => {
    const id = `chk-${c.id}`;
    const li = h('li', { class: `k-${c.kind}${done.has(c.id) ? ' done' : ''}` });
    const box = h('input', { type: 'checkbox', id, checked: done.has(c.id), onchange: () => { const s = new Set(ticks[srcKey] ?? []); box.checked ? s.add(c.id) : s.delete(c.id); ticks[srcKey] = [...s]; saveTicks(); li.classList.toggle('done', box.checked); prog(); } });
    li.append(box, h('label', { for: id }, c.label, h('span', { class: 'kd' }, KIND_NAME[c.kind] ?? '')), h('span', { class: 'val' }, fmt(c.amount)));
    return li;
  }));
  $('#print-head').textContent = `${plan.plan.name}: ${fmt(amount)} (${srcKey === 'now' ? 'current payout' : MONTHS[Number(srcKey.slice(1))]}), ${new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}`;
  prog();
}
function prog() {
  const n = V.checklist.length, d = new Set(ticks[srcKey] ?? []).size, C = 2 * Math.PI * 26;
  $('#ring').setAttribute('stroke-dasharray', C.toFixed(1)); $('#ring').setAttribute('stroke-dashoffset', (C * (1 - (n ? d / n : 0))).toFixed(1));
  $('#prog-txt').textContent = `${Math.min(d, n)} of ${n} sent`;
}
$('#copy').addEventListener('click', () => copyText(checklistText(V.checklist, amount), 'Checklist copied'));
$('#csv').addEventListener('click', () => { download('fin-cascade-transfers.csv', 'text/csv;charset=utf-8', checklistCsv(V.checklist, amount)); toast('CSV downloaded'); });
$('#csv-year').addEventListener('click', () => {
  const rows = [['Month', 'Income (INR)', ...V.buckets.map((b) => b.label), 'Unallocated']];
  incomes.forEach((inc, i) => { const v = run(plan.plan, inc); rows.push([MONTHS[i], plain(inc), ...V.buckets.map((b) => plain(v.buckets.find((x) => x.id === b.id)?.amount ?? 0n)), plain(v.impact.unallocated)]); });
  download('fin-cascade-year.csv', 'text/csv;charset=utf-8', rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n'); toast('12-month CSV downloaded');
});
const plain = (p) => fmtExact(p).replace('\u20B9', '').replaceAll(',', '');
$('#print').addEventListener('click', () => window.print());

// ---- GST ----
function drawGst() {
  const g = plan.plan.gst;
  if (!g.enabled) return fill($('#gst'), h('div', { class: 'empty' }, 'GST is off in this plan.', h('br'), h('a', { href: 'planner.html' }, 'Turn it on in the Planner')));
  const part = gstPart(amount, g.rateBps), yearGst = incomes.reduce((a, x) => a + gstPart(x, g.rateBps), 0n);
  fill($('#gst'), h('div', { class: 'gst-grid' },
    mini(fmt(amount), 'Payment received'), mini(fmt(part), `GST inside it (${g.rateBps / 100}%)`), mini(fmt(amount - part), 'Your income before routing'), mini(fmt(yearGst), 'GST over the 12 simulated months')));
}
const mini = (b, s) => h('div', { class: 'mini' }, h('b', null, b), h('span', null, s));

// ---- explain ----
function drawExplain() {
  fill($('#explain'), V.explain.map((l) => h('li', { class: `k-${l.tone}` }, h('span', { class: 'tag' }, l.tag), h('span', null, l.text))));
  $('#raw').textContent = V.result.trace.map((t) => `${t.n}. [${t.kind}] ${t.node}${t.edge ? ` / ${t.edge}` : ''}  ${t.amount}  ${t.why}`).join('\n');
}
load();
