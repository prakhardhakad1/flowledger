// Dashboard: payout in, every paisa out. All money math is in engine.js and the core; this file draws.
import { $, rangeFill, toast } from '../../../shared/ui.js';
import { mountSankey, fmt as sfmt } from '../../../shared/sankey-frame.js';
import { countUp, tick } from '../../../shared/motion.js';
import { h, fill } from './dom.js';
import { fmt, fmtExact, pctOf, parseRupees } from './money.js';
import { run } from './engine.js';
import { KIND_LABEL } from './plan.js';
import { PRESETS } from './presets.js';
import { plan, setPlan, savePlan, presetIdOf } from './common.js';

const KIND_NAME = { ...KIND_LABEL, income: 'Your payout', unalloc: 'Unallocated' };
const payoutEl = $('#payout'), sliderEl = $('#slider');
const pct = (part, whole) => (whole > 0n ? Math.min(100, Number((part * 1000n) / whole) / 10) : 0);
const grouped = (p) => fmtExact(p).replace('\u20B9', '').replace(/\.00$/, '');
let sliderMax = 1000000, syncing = false;

// ---- input ----
function setSlider() {
  const r = Number(plan.payout / 100n);
  sliderMax = Math.max(1000000, Math.ceil((r * 1.6) / 100000) * 100000);
  sliderEl.max = String(sliderMax); sliderEl.value = String(Math.min(r, sliderMax));
  $('#slider-max').textContent = fmt(BigInt(sliderMax) * 100n);
  syncing = true; sliderEl.dispatchEvent(new Event('input')); syncing = false; // refresh the filled track only
}
payoutEl.addEventListener('input', () => {
  const p = parseRupees(payoutEl.value);
  const bad = p === null || p > 10n ** 15n;
  payoutEl.setAttribute('aria-invalid', String(bad));
  if (bad) { $('#amount-msg').textContent = payoutEl.value.trim() === '' ? 'Type an amount, like 150000.' : 'Use digits only, up to 2 decimals and under \u20B910,00,00,00,00,000. Showing your last amount.'; return; }
  plan.payout = p;
  if (p > BigInt(sliderMax) * 100n) setSlider(); else { sliderEl.value = String(Number(p / 100n)); syncing = true; sliderEl.dispatchEvent(new Event('input')); syncing = false; }
  render(false); savePlan();
});
payoutEl.addEventListener('blur', () => { if (payoutEl.getAttribute('aria-invalid') !== 'true') payoutEl.value = grouped(plan.payout); });
sliderEl.addEventListener('input', () => {
  if (syncing) return;
  plan.payout = BigInt(sliderEl.value) * 100n;
  payoutEl.value = grouped(plan.payout); payoutEl.setAttribute('aria-invalid', 'false');
  render(false); savePlan();
});
rangeFill(sliderEl);

const quick = [50000, 150000, 500000, 1200000];
fill($('#quick'), quick.map((r) => h('button', { type: 'button', class: 'chip', 'aria-pressed': 'false', 'data-r': r, onclick: () => { plan.payout = BigInt(r) * 100n; payoutEl.value = grouped(plan.payout); payoutEl.setAttribute('aria-invalid', 'false'); setSlider(); render(true); savePlan(); } }, fmt(BigInt(r) * 100n))));

const presetBtns = PRESETS.map((p) => h('button', { type: 'button', class: 'chip', 'aria-pressed': 'false', title: p.blurb, onclick: () => {
  if (!presetIdOf(plan.plan) && !confirm('Replace your custom plan with this preset? Export it from the Planner first if you want to keep it.')) return;
  setPlan(structuredClone(p.plan), BigInt(p.payout)); payoutEl.value = grouped(plan.payout); setSlider(); render(true); toast(`Loaded "${p.title}"`);
} }, p.title));
fill($('#presets'), presetBtns);

// ---- pieces ----
const tileDefs = [
  ['locked', 'k-tax', 'Locked for tax', (v) => (v.impact.gst > 0n ? `Tax and GST, set aside first. GST: ${fmt(v.impact.gst)}.` : 'Set aside before you can spend it.')],
  ['future', 'k-savings', 'Building your future', () => 'Savings, investing and profit.'],
  ['bills', 'k-bills', 'Bills covered', (v) => (v.impact.billsShort > 0n ? `Short by ${fmt(v.impact.billsShort)}. Raise the payout.` : 'All fixed bills are paid.')],
  ['free', 'k-spend', 'Guilt-free to spend', () => 'Yours, with no strings.'],
];
const tileEls = tileDefs.map(([key, cls, name]) => {
  const n = h('div', { class: 'n' }), p = h('div', { class: 'p' }), s = h('div', { class: 's' });
  return { key, n, p, s, shown: null, el: h('div', { class: `tile ${cls} reveal` }, n, h('div', { class: 'w' }, name), p, s) };
});
fill($('#tiles'), tileEls.map((t) => t.el));

const pourSegs = new Map();
const cmpOwed = h('i', { class: 'stripe' }), cmpRest = h('i', { class: 'k-spend' });
const cmpBars = ['k-tax', 'k-bills', 'k-savings', 'k-spend', 'k-other'].map((c) => h('i', { class: c }));
const cmpNote = h('p', { class: 'cmp-note' });
fill($('#cmp'),
  h('div', { class: 'cmp-row' }, h('div', null, 'Spend it all'), h('div', { class: 'bar', role: 'img', 'aria-label': 'Without a plan the whole payout looks spendable, but tax is still owed.' }, cmpOwed, cmpRest)),
  h('div', { class: 'cmp-row' }, h('div', null, 'With your plan'), h('div', { class: 'bar', role: 'img', 'aria-label': 'With your plan tax, bills, future and spending are separated.' }, ...cmpBars)),
  cmpNote);

const sky = mountSankey($('#sankey'), { title: 'Money flow for this payout', format: (v, narrow) => (narrow ? sfmt.inrCompact(v) : fmt(v)), caption: 'Where this payout goes' });

function animate(t, val, now) {
  const text = fmt(val);
  if (t.shown === text) return;
  const first = t.shown === null;
  t.shown = text;
  if (first && !now) { countUp(t.n, Number(val / 100n), { duration: 900, format: (n) => fmt(BigInt(Math.round(n)) * 100n) }); setTimeout(() => { t.n.textContent = text; }, 1000); } else { t.n.textContent = text; tick(t.n); }
}

let tileKey = '', tiles = new Map();
function renderBuckets(v) {
  const key = v.buckets.map((b) => `${b.id}${b.target !== null}`).join('|');
  if (key !== tileKey) {
    tileKey = key; tiles = new Map();
    for (const b of v.buckets) {
      const r = { el: h('div', { class: 'bucket' }), name: h('span', { class: 'name' }), step: h('span', { class: 'step' }), amt: h('div', { class: 'amt' }), share: h('div', { class: 'share' }), badges: h('div') };
      if (b.target !== null) { r.saved = h('i', { class: 'saved' }); r.added = h('i', { class: 'added' }); r.meter = h('div', { class: 'meter', role: 'img' }, r.saved, r.added); r.mt = h('div', { class: 'meter-txt' }); }
      r.el.append(...[h('div', { class: 'top-row' }, r.name, r.step), r.amt, r.share, r.meter, r.mt, r.badges].filter(Boolean));
      tiles.set(b.id, r);
    }
    fill($('#bucket-grid'), [...tiles.values()].map((t) => t.el));
  }
  const nameOf = new Map(v.buckets.map((b) => [b.id, b.label]));
  for (const b of v.buckets) {
    const r = tiles.get(b.id), rule = plan.plan.rules.find((x) => x.id === b.id);
    r.el.className = `bucket k-${b.kind}`;
    r.name.textContent = b.label; r.step.textContent = b.step === 0 ? 'GST' : `Step ${b.step}`;
    r.amt.textContent = fmt(b.amount);
    r.share.textContent = `${pctOf(b.amount, plan.payout)} of the payout \u00B7 ${KIND_NAME[b.kind]}`;
    const badges = [];
    if (b.target !== null) {
      r.saved.style.width = `${pct(b.saved, b.target)}%`;
      r.added.style.width = `${Math.min(pct(b.accepted, b.target), 100 - pct(b.saved, b.target))}%`;
      r.meter.setAttribute('aria-label', `${b.label} is ${b.fillPct}% full`);
      r.mt.textContent = `${fmt(b.saved + b.accepted)} of ${fmt(b.target)} (${b.fillPct}%)`;
      if (b.full) badges.push(h('span', { class: 'badge' }, b.spillTo ? `Full: ${fmt(b.excess)} overflowed to ${nameOf.get(b.spillTo) ?? 'another bucket'}` : `Full: ${fmt(b.excess)} is unallocated`));
    }
    if (b.spillIn > 0n) badges.push(h('span', { class: 'badge in' }, `+${fmt(b.spillIn)} overflow in`));
    if (rule?.mode === 'fixed' && b.amount < BigInt(rule.amount)) badges.push(h('span', { class: 'badge' }, `Short by ${fmt(BigInt(rule.amount) - b.amount)}`));
    fill(r.badges, badges);
  }
  $('#buckets-hint').textContent = v.impact.overflow > 0n ? `${fmt(v.impact.overflow)} overflowed from full buckets.` : 'Capped buckets fill up, then overflow.';
}

function render(now) {
  let v;
  try { v = run(plan.plan, plan.payout); } catch (e) { $('#amount-msg').textContent = `Could not route this plan: ${e.message}`; return; }
  const t = plan.payout, i = v.impact, p = v.proof;
  const el = $('#proof'); el.className = `proof${p.ok ? '' : ' bad'}`;
  fill(el, h('span', { class: 'seal', 'aria-hidden': 'true' }, p.ok ? '\u2713' : '!'), h('span', null, h('b', null, p.ok ? 'Every paisa accounted for' : 'Check failed: totals do not match'), h('span', { class: 'sum' }, `Buckets ${fmtExact(p.sinks)} + unallocated ${fmtExact(p.unallocated)} = ${fmtExact(p.total)}`)));
  $('#amount-msg').textContent = `${fmt(t)} routed into ${v.buckets.length} buckets over ${new Set(v.buckets.map((b) => b.step)).size} steps.`;
  document.querySelectorAll('#quick .chip').forEach((b) => b.setAttribute('aria-pressed', String(BigInt(b.dataset.r) * 100n === t)));
  presetBtns.forEach((b, k) => b.setAttribute('aria-pressed', String(presetIdOf(plan.plan) === PRESETS[k].id)));
  // pour bar: one segment per kind, in payout order
  const shares = [['tax', i.locked], ['bills', i.bills], ['savings', v.byKind.savings], ['invest', v.byKind.invest], ['profit', v.byKind.profit], ['spend', i.free], ['other', i.other + i.unallocated]].filter(([, x]) => x > 0n);
  const present = new Set(shares.map(([k]) => k));
  for (const [k, seg] of pourSegs) if (!present.has(k)) seg.style.flexBasis = '0%';
  for (const [k, x] of shares) {
    let seg = pourSegs.get(k);
    if (!seg) { seg = h('i', { class: `k-${k}`, title: KIND_NAME[k] }); pourSegs.set(k, seg); $('#pour').append(seg); seg.style.flexBasis = '0%'; }
    requestAnimationFrame(() => { seg.style.flexBasis = `${pct(x, t)}%`; }); seg.dataset.v = String(x);
    setTimeout(() => { seg.style.flexBasis = `${pct(x, t)}%`; }, 30);
  }
  $('#pour').setAttribute('aria-label', shares.map(([k, x]) => `${KIND_NAME[k]} ${pctOf(x, t)}`).join(', '));
  fill($('#pour-key'), shares.map(([k, x]) => h('li', { class: `k-${k}` }, h('span', { class: 'dot-k' }), `${KIND_NAME[k]} ${fmt(x)} (${pctOf(x, t)})`)));
  tileEls.forEach((x, k) => { const val = i[x.key]; animate(x, val, now); x.p.textContent = `${pctOf(val, t)} of the payout`; x.s.textContent = tileDefs[k][3](v); });
  const w = (x) => `${pct(x, t)}%`;
  cmpOwed.style.width = w(i.locked); cmpRest.style.width = w(t - i.locked);
  [i.locked, i.bills, i.future, i.free, i.other + i.unallocated].forEach((x, k) => { cmpBars[k].style.width = w(x); });
  fill(cmpNote, 'Spend it all and ', h('b', null, fmt(i.locked)), ' of this payment is already owed to tax. With your plan it is locked away first, ', h('b', null, fmt(i.future)), ' builds your future and ', h('b', null, fmt(i.free)), ' is yours to enjoy.');
  sky.render(v.graph, v.result);
  renderBuckets(v);
}
payoutEl.value = grouped(plan.payout);
setSlider(); render(false);
