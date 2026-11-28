// Fin Cascade UI. All money math lives in engine.js / plan.js (and the core); this file only draws.
import { layoutSankey, renderSankeyTable, stringify, UNALLOCATED_ID } from '../../../packages/core/src/index.js';
import { h, fill } from './dom.js';
import { fmt, fmtExact, pctOf, parseRupees, paiseToText } from './money.js';
import { analyze, draftToPlan, planToDraft, emptyDraft, newRuleId, KINDS, KIND_LABEL, MODES } from './plan.js';
import { PRESETS, DEFAULT_PRESET } from './presets.js';
import { run } from './engine.js';
import { createSankey } from './sankey-view.js';
import { checklistText, checklistCsv } from './outputs.js';
import { exportText, importText, saveState, loadState, clearState } from './storage.js';

const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
const store = (() => { try { return window.localStorage; } catch { return undefined; } })();
const MODE_LABEL = { percent: '% of what is left', fixed: 'Fixed rupees', remainder: 'Whatever remains' };
const KIND_NAME = { ...KIND_LABEL, income: 'Your payout', unalloc: 'Unallocated' };

const saved = loadState(store);
const state = {
  plan: saved?.plan ?? DEFAULT_PRESET.plan,
  payout: saved?.payout ?? BigInt(DEFAULT_PRESET.payout),
  theme: saved?.theme ?? null,
  draft: emptyDraft(),
  issues: [], warnings: [], valid: true,
  view: 'diagram', tab: 'form', ticks: new Set(),
  /** @type {ReturnType<typeof run>|null} */ out: null,
  sliderMax: 1000000,
};
state.draft = planToDraft(state.plan);

// ---------- helpers ----------
const rupeesNum = (p) => Number(p / 100n);
const grouped = (p) => fmtExact(p).replace('\u20B9', '').replace(/\.00$/, '');
const sameJson = (a, b) => stringify(a) === stringify(b);
const currentPresetId = () => PRESETS.find((p) => sameJson(p.plan, state.plan))?.id ?? null;
const say = (id, msg) => { $(id).textContent = msg; };
const pct = (part, whole) => (whole > 0n ? Math.min(100, Number((part * 1000n) / whole) / 10) : 0);
let raf = 0;
// One render per frame. The timeout covers pages where rAF is paused (hidden tab, headless virtual time).
const schedule = () => {
  if (raf) return;
  raf = 1;
  const go = () => { if (raf) { raf = 0; render(); } };
  requestAnimationFrame(go); setTimeout(go, 80);
};
let saveTimer = 0;
const scheduleSave = () => {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => say('save-state', saveState(store, state.plan, state.payout, state.theme) ? 'Saved in this browser' : 'Not saved: browser storage is blocked'), 350);
};
const kindOf = (id) => {
  if (id === 'income') return 'income';
  if (id === 'gst' || id === 'gstvault') return 'tax';
  if (id === UNALLOCATED_ID) return 'unalloc';
  return state.plan.rules.find((r) => r.id === id)?.kind ?? 'other';
};

function tabs(btns, panels, onChange) {
  const select = (i, focus) => {
    btns.forEach((b, j) => { b.setAttribute('aria-selected', String(i === j)); b.tabIndex = i === j ? 0 : -1; panels[j].hidden = i !== j; });
    if (focus) btns[i].focus();
    onChange(i);
  };
  btns.forEach((b, i) => {
    b.addEventListener('click', () => select(i, false));
    b.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); select((i + (e.key === 'ArrowRight' ? 1 : btns.length - 1)) % btns.length, true); }
    });
  });
}

// ---------- theme ----------
function applyTheme() {
  const dark = state.theme ? state.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  if (state.theme) document.documentElement.dataset.theme = state.theme;
  $('theme').setAttribute('aria-pressed', String(dark));
  $('theme-ico').textContent = dark ? '\u2600' : '\u25D0';
  $('theme-txt').textContent = dark ? 'Light' : 'Dark';
}
$('theme').addEventListener('click', () => {
  const dark = $('theme').getAttribute('aria-pressed') === 'true';
  state.theme = dark ? 'light' : 'dark';
  applyTheme(); scheduleSave();
});

// ---------- hero ----------
const payoutEl = /** @type {HTMLInputElement} */ ($('payout'));
const sliderEl = /** @type {HTMLInputElement} */ ($('slider'));

function setSlider() {
  const r = rupeesNum(state.payout);
  state.sliderMax = Math.max(1000000, Math.ceil((r * 1.6) / 100000) * 100000);
  sliderEl.max = String(state.sliderMax);
  sliderEl.value = String(Math.min(r, state.sliderMax));
  $('slider-max').textContent = fmt(BigInt(state.sliderMax) * 100n);
}
function syncPayoutInputs(skipText) {
  if (!skipText) payoutEl.value = grouped(state.payout);
  sliderEl.setAttribute('aria-valuetext', fmt(state.payout));
}
payoutEl.addEventListener('input', () => {
  const p = parseRupees(payoutEl.value);
  const bad = p === null || p > 10n ** 15n;
  payoutEl.setAttribute('aria-invalid', String(bad));
  if (bad) { say('amount-msg', payoutEl.value.trim() === '' ? 'Type an amount, like 150000.' : p !== null ? 'That is above the limit of ₹10,00,00,00,00,000. Showing your last amount.' : 'Use digits only, with up to 2 decimals. Showing your last amount.'); return; }
  state.payout = p;
  if (p > BigInt(state.sliderMax) * 100n) setSlider(); else sliderEl.value = String(rupeesNum(p));
  syncPayoutInputs(true);
  schedule(); scheduleSave();
});
payoutEl.addEventListener('blur', () => { if (payoutEl.getAttribute('aria-invalid') !== 'true') payoutEl.value = grouped(state.payout); });
sliderEl.addEventListener('input', () => {
  state.payout = BigInt(sliderEl.value) * 100n;
  payoutEl.setAttribute('aria-invalid', 'false');
  syncPayoutInputs(false);
  schedule(); scheduleSave();
});

const presetBtns = PRESETS.map((p) => h('button', { type: 'button', 'aria-pressed': 'false', title: p.blurb, onclick: () => loadPreset(p) }, p.title));
fill($('presets'), presetBtns);
function renderPresets() {
  const cur = currentPresetId();
  presetBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(cur === PRESETS[i].id)));
}
function loadPreset(p, force) {
  const cur = currentPresetId();
  if (!force && !cur && !confirm('Replace your current plan with this preset? Export it first if you want to keep it.')) return;
  state.ticks.clear();
  setPlan(structuredClone(p.plan), BigInt(p.payout));
  say('plan-msg', `Loaded the "${p.title}" preset.`);
}

function renderProof(v) {
  const p = v.proof;
  const el = $('proof');
  el.className = `proof${p.ok ? '' : ' bad'}`;
  fill(el,
    h('span', { class: 'seal', 'aria-hidden': 'true' }, p.ok ? '\u2713' : '!'),
    h('span', null,
      h('b', null, p.ok ? 'Every paisa accounted for' : 'Check failed: totals do not match'),
      h('span', { class: 'sum' }, `Buckets ${fmtExact(p.sinks)} + unallocated ${fmtExact(p.unallocated)} = ${fmtExact(p.total)}`)));
  say('amount-msg', `${fmt(state.payout)} routed into ${v.buckets.length} buckets over ${new Set(v.buckets.map((b) => b.step)).size} steps.`);
}

// ---------- impact ----------
const tileDefs = [
  ['locked', 'k-tax', 'Locked for tax', (v) => (v.impact.gst > 0n ? `Tax and GST set aside before you could spend it. GST: ${fmt(v.impact.gst)}.` : 'Set aside before you could spend it.')],
  ['future', 'k-savings', 'Building your future', () => 'Savings, investing and profit.'],
  ['bills', 'k-bills', 'Bills covered', (v) => (v.impact.billsShort > 0n ? `Short by ${fmt(v.impact.billsShort)}. Raise the payout.` : 'All fixed bills are paid.')],
  ['free', 'k-spend', 'Guilt-free to spend', () => 'Yours, with no strings.'],
];
const tileEls = tileDefs.map(([key, cls, name]) => {
  const num = h('div', { class: 'num' }), sub = h('div', { class: 'sub' }), share = h('div', { class: 'what' });
  const el = h('div', { class: `tile ${cls}` }, num, h('div', { class: 'what' }, name), share, sub);
  return { key, num, sub, share, el };
});
fill($('tiles'), tileEls.map((t) => t.el));
const barSegs = ['k-tax', 'k-bills', 'k-savings', 'k-spend', 'k-other'].map((c) => h('i', { class: c }));
const owedSeg = h('i', { class: 'k-tax stripe' }), restSeg = h('i', { class: 'k-spend' });
const cmpNote = h('p', { class: 'cmp-note' });
fill($('compare'),
  h('div', { class: 'cmp-row' }, h('div', { class: 'who' }, 'Spend it all'), h('div', { class: 'bar', role: 'img', 'aria-label': 'Spend-it-all: the whole payout looks spendable, but the tax part is owed later.' }, owedSeg, restSeg)),
  h('div', { class: 'cmp-row' }, h('div', { class: 'who' }, 'With your plan'), h('div', { class: 'bar', role: 'img', 'aria-label': 'With your plan: tax, bills, future and spending are separated.' }, ...barSegs)),
  cmpNote);

function renderImpact(v) {
  const t = state.payout;
  const i = v.impact;
  tileEls.forEach((x) => {
    const val = i[x.key];
    x.num.textContent = fmt(val);
    x.el.children[2].textContent = `${pctOf(val, t)} of the payout`;
    x.sub.textContent = tileDefs.find((d) => d[0] === x.key)[3](v);
  });
  const w = (x) => `${pct(x, t)}%`;
  owedSeg.style.width = w(i.locked); restSeg.style.width = w(t - i.locked);
  [i.locked, i.bills, i.future, i.free, i.other + i.unallocated].forEach((x, k) => { barSegs[k].style.width = w(x); });
  fill(cmpNote,
    'Spend it all and ', h('b', null, fmt(i.locked)), ' of this payment is already owed to tax. ',
    'With the plan, ', h('b', null, fmt(i.locked)), ' is locked away first, ', h('b', null, fmt(i.future)), ' builds your future',
    i.overflow > 0n ? [' (', h('b', null, fmt(i.overflow)), ' of it overflowed from a full bucket)'] : '', ', and ', h('b', null, fmt(i.free)), ' is yours to enjoy.');
}

// ---------- flow ----------
const sankey = createSankey($('sankey-host'));
function renderLegend(v) {
  const kinds = [...new Set(['income', ...v.buckets.map((b) => b.kind)])];
  const items = kinds.map((k) => h('li', { class: `k-${k}` }, h('span', { class: 'sw' }), KIND_NAME[k]));
  if (v.impact.overflow > 0n) items.push(h('li', null, h('span', { class: 'sw dash' }), 'Overflow from a full bucket'));
  if (v.impact.unallocated > 0n) items.push(h('li', { class: 'k-unalloc' }, h('span', { class: 'sw' }), 'Unallocated'));
  fill($('legend'), items);
}
function renderFlow(v) {
  const drawn = sankey.update(v.graph, v.result, { format: fmt, kindOf, title: `Money flow for a payout of ${fmt(state.payout)}` });
  $('flow-empty').hidden = drawn;
  if (state.view === 'table') {
    const layout = layoutSankey(v.graph, v.result);
    $('view-table').innerHTML = renderSankeyTable(layout, { caption: `Where ${fmt(state.payout)} goes`, format: fmt }); // core escapes every label
  }
}

// ---------- buckets ----------
let tileKey = '';
/** @type {Map<string, any>} */ let tiles = new Map();
function renderBuckets(v) {
  const key = v.buckets.map((b) => `${b.id}${b.target !== null}`).join('|');
  if (key !== tileKey) {
    tileKey = key; tiles = new Map();
    for (const b of v.buckets) {
      const r = { el: h('div', { class: 'bucket' }), name: h('span', { class: 'name' }), step: h('span', { class: 'step' }), amt: h('div', { class: 'amt' }), share: h('div', { class: 'share' }), badges: h('div', { class: 'badges' }) };
      if (b.target !== null) { r.saved = h('i', { class: 'saved' }); r.added = h('i', { class: 'added' }); r.meter = h('div', { class: 'meter', role: 'img' }, r.saved, r.added); r.mt = h('div', { class: 'meter-txt' }); }
      r.el.append(...[h('div', { class: 'top-row' }, r.name, r.step), r.amt, r.share, r.meter, r.mt, r.badges].filter(Boolean));
      tiles.set(b.id, r);
    }
    fill($('bucket-grid'), [...tiles.values()].map((t) => t.el));
  }
  const nameOf = new Map(v.buckets.map((b) => [b.id, b.label]));
  for (const b of v.buckets) {
    const r = tiles.get(b.id);
    const rule = state.plan.rules.find((x) => x.id === b.id);
    r.el.className = `bucket k-${b.kind}${b.full ? ' full' : ''}`;
    r.name.textContent = b.label; r.step.textContent = b.step === 0 ? 'GST' : `Step ${b.step}`;
    r.amt.textContent = fmt(b.amount);
    r.share.textContent = `${pctOf(b.amount, state.payout)} of the payout \u00B7 ${KIND_NAME[b.kind]}`;
    const badges = [];
    if (b.target !== null) {
      const room = b.target;
      r.saved.style.width = `${pct(b.saved, room)}%`;
      r.added.style.width = `${Math.min(pct(b.accepted, room), 100 - pct(b.saved, room))}%`;
      r.meter.setAttribute('aria-label', `${b.label} is ${b.fillPct}% full`);
      r.mt.textContent = `${fmt(b.saved + b.accepted)} of ${fmt(room)} (${b.fillPct}%)`;
      if (b.full) badges.push(h('span', { class: 'badge' }, h('span', { class: 'drip', 'aria-hidden': 'true' }, '\u2193'), b.spillTo ? `Full: ${fmt(b.excess)} overflowed to ${nameOf.get(b.spillTo) ?? 'another bucket'}` : `Full: ${fmt(b.excess)} is unallocated`));
    }
    if (b.spillIn > 0n) {
      const from = v.buckets.filter((x) => x.spillTo === b.id && x.spilled > 0n).map((x) => x.label).join(', ');
      badges.push(h('span', { class: 'badge in' }, `+${fmt(b.spillIn)} overflow from ${from}`));
    }
    if (rule?.mode === 'fixed' && b.amount < BigInt(rule.amount)) badges.push(h('span', { class: 'badge' }, `Short by ${fmt(BigInt(rule.amount) - b.amount)}`));
    fill(r.badges, badges);
  }
  $('buckets-hint').textContent = v.impact.overflow > 0n ? `${fmt(v.impact.overflow)} overflowed from full buckets.` : 'Capped buckets fill up, then overflow.';
}

// ---------- explain + outputs ----------
function renderExplain(v) {
  fill($('explain-list'), v.explain.map((l) => h('li', null, h('span', { class: `tag k-${l.tone}` }, l.tag), h('span', { class: 'text' }, l.text))));
  $('raw-trace').textContent = v.result.trace.map((t) => `${t.n}. [${t.kind}] ${t.node}${t.edge ? ` / ${t.edge}` : ''}  ${t.amount}  ${t.why}`).join('\n');
}
function renderChecklist(v) {
  fill($('checklist'), v.checklist.map((c) => {
    const id = `chk-${c.id}`;
    const box = h('input', { type: 'checkbox', id, checked: state.ticks.has(c.id), onchange: () => (box.checked ? state.ticks.add(c.id) : state.ticks.delete(c.id)) });
    return h('li', null, box, h('label', { for: id }, c.label, h('span', { class: 'kd' }, KIND_NAME[c.kind] ?? '')), h('span', { class: 'val' }, fmt(c.amount)));
  }));
  $('print-head').textContent = `${state.plan.name}: ${fmt(state.payout)} on ${new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}`;
}
const flash = (id, msg) => { say(id, msg); setTimeout(() => { if ($(id).textContent === msg) say(id, ''); }, 3500); };
$('copy').addEventListener('click', async () => {
  const text = checklistText(state.out.checklist, state.payout);
  try { await navigator.clipboard.writeText(text); } catch {
    const ta = h('textarea', { 'aria-hidden': 'true', style: 'position:fixed;left:-999px' }, text); document.body.append(ta); ta.select();
    try { document.execCommand('copy'); } catch { /* ignore */ } ta.remove();
  }
  flash('out-msg', 'Copied. Paste it into your notes or a message.');
});
function download(name, mime, text) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = h('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
$('csv').addEventListener('click', () => { download('fin-cascade-transfers.csv', 'text/csv;charset=utf-8', checklistCsv(state.out.checklist, state.payout)); flash('out-msg', 'CSV downloaded.'); });
$('print').addEventListener('click', () => window.print());

// ---------- plan editor ----------
let uid = 0;
const field = (label, input, cls) => { const id = `f${++uid}`; input.id = id; return h('div', { class: `field ${cls ?? ''}` }, h('label', { for: id }, label), input); };
const sortedRules = () => state.draft.rules.sort((a, b) => (Number(a.step) || 99) - (Number(b.step) || 99));

function ruleCard(r) {
  const key = (f) => `${r.id}:${f}`;
  const txt = (f, extra = {}) => h('input', { type: 'text', value: r[f], 'data-key': key(f), 'data-rule': r.id, 'data-field': f, autocomplete: 'off', ...extra, oninput: (e) => { r[f] = e.target.value; if (f === 'label') syncOptions(r); recompute(); } });
  const sel = (f, opts, structural) => {
    const s = h('select', { 'data-key': key(f), 'data-rule': r.id, 'data-field': f, onchange: (e) => { r[f] = e.target.value; if (structural) renderEditor(key(f)); recompute(); } },
      opts.map(([v, l]) => h('option', { value: v, selected: v === r[f] }, l)));
    return s;
  };
  const step = txt('step', { inputmode: 'numeric', oninput: (e) => { r.step = e.target.value; recompute(); }, onchange: () => renderEditor(key('step')) });
  const others = state.draft.rules.filter((x) => x.id !== r.id);
  const spill = h('select', { 'data-key': key('spillTo'), 'data-rule': r.id, 'data-field': 'spillTo', onchange: (e) => { r.spillTo = e.target.value; recompute(); } },
    h('option', { value: '' }, 'Nowhere (extra stays unallocated)'),
    others.map((x) => h('option', { value: x.id, selected: x.id === r.spillTo }, x.label || '(unnamed)')));
  const later = h('button', { type: 'button', class: 'btn small', 'data-key': key('later'), 'aria-label': `Move ${r.label || 'this bucket'} to a later step`, onclick: () => { r.step = String(Math.min(99, (Number(r.step) || 1) + 1)); renderEditor(key('later')); recompute(); } }, 'Later step');
  const earlier = h('button', { type: 'button', class: 'btn small', 'data-key': key('earlier'), 'aria-label': `Move ${r.label || 'this bucket'} to an earlier step`, onclick: () => { r.step = String(Math.max(1, (Number(r.step) || 2) - 1)); renderEditor(key('earlier')); recompute(); } }, 'Earlier step');
  const remove = h('button', { type: 'button', class: 'btn small', 'aria-label': `Remove ${r.label || 'this bucket'}`, onclick: () => {
    state.draft.rules = state.draft.rules.filter((x) => x !== r);
    for (const x of state.draft.rules) if (x.spillTo === r.id) x.spillTo = '';
    renderEditor('add-rule'); recompute(); say('plan-msg', `Removed ${r.label || 'a bucket'}.`);
  } }, 'Remove');
  const valueField = r.mode === 'percent' ? field('Percent of what is left', txt('pct', { inputmode: 'decimal' }))
    : r.mode === 'fixed' ? field('Rupees', txt('amount', { inputmode: 'decimal' }))
      : h('p', { class: 'remainder-note' }, 'Gets what is left');
  return h('div', { class: `rule k-${r.kind}`, 'data-card': r.id },
    h('div', { class: 'row two' }, field('Name', txt('label', { maxlength: '60' })), field('Type', sel('kind', KINDS.map((k) => [k, KIND_LABEL[k]]), true))),
    h('div', { class: 'row value' }, field('How much', sel('mode', MODES.map((m) => [m, MODE_LABEL[m]]), true)), valueField, field('Step', step)),
    h('details', { open: !!(r.target || r.spillTo) }, h('summary', null, 'Fill limit and overflow'),
      h('div', { class: 'row' }, field('Fill target \u20B9', txt('target', { inputmode: 'decimal', placeholder: 'no limit' })), field('Already saved \u20B9', txt('saved', { inputmode: 'decimal' })), field('When full, send extra to', spill))),
    h('div', { class: 'rule-err', 'data-err': r.id }), h('div', { class: 'rule-warn', 'data-warn': r.id }),
    h('div', { class: 'acts' }, earlier, later, remove));
}
function syncOptions(r) {
  for (const o of document.querySelectorAll(`#rules option[value="${CSS.escape(r.id)}"]`)) o.textContent = r.label || '(unnamed)';
}
function renderEditor(focusKey) {
  fill($('rules'), sortedRules().map(ruleCard));
  if (focusKey) {
    const el = document.querySelector(`[data-key="${CSS.escape(focusKey)}"]`) ?? $(focusKey);
    el?.focus();
  }
}
$('add-rule').id = 'add-rule';
$('add-rule').addEventListener('click', () => {
  const r = { id: newRuleId('new bucket', state.draft.rules.map((x) => x.id)), label: 'New bucket', kind: 'other', mode: 'percent', step: '1', pct: '5', amount: '', target: '', saved: '', spillTo: '' };
  state.draft.rules.push(r);
  renderEditor(`${r.id}:label`); recompute();
  /** @type {HTMLInputElement} */ (document.querySelector(`[data-key="${CSS.escape(`${r.id}:label`)}"]`))?.select();
});

function syncMeta() {
  /** @type {HTMLInputElement} */ ($('plan-name')).value = state.draft.name;
  /** @type {HTMLInputElement} */ ($('gst-on')).checked = state.draft.gst.enabled;
  /** @type {HTMLInputElement} */ ($('gst-rate')).value = state.draft.gst.rate;
  /** @type {HTMLInputElement} */ ($('gst-rate')).disabled = !state.draft.gst.enabled;
}
$('plan-name').addEventListener('input', (e) => { state.draft.name = e.target.value; recompute(); });
$('gst-on').addEventListener('change', (e) => { state.draft.gst.enabled = e.target.checked; /** @type {HTMLInputElement} */ ($('gst-rate')).disabled = !e.target.checked; recompute(); });
$('gst-rate').addEventListener('input', (e) => { state.draft.gst.rate = e.target.value; recompute(); });

/** Check the draft, keep the last valid plan, show messages. */
function recompute() {
  const { plan, issues } = draftToPlan(state.draft);
  let list = issues, warn = [];
  if (plan) {
    const a = analyze(plan);
    list = a.issues; warn = a.warnings;
    if (a.plan) state.plan = a.plan;
  }
  state.valid = list.length === 0;
  state.issues = list; state.warnings = warn;
  showIssues();
  schedule(); scheduleSave();
}
function showIssues() {
  const name = (id) => state.draft.rules.find((r) => r.id === id)?.label || 'A bucket';
  const lines = state.issues.map((i) => (i.ruleId && !i.message.includes(name(i.ruleId)) ? `${name(i.ruleId)}: ${i.message}` : i.message));
  fill($('issues'), state.valid ? null : [h('strong', null, 'This plan cannot run yet. Showing your last valid plan.'), h('ul', null, [...new Set(lines)].slice(0, 6).map((l) => h('li', null, l)))]);
  for (const el of document.querySelectorAll('[aria-invalid][data-rule]')) el.removeAttribute('aria-invalid');
  for (const el of document.querySelectorAll('[data-err]')) el.textContent = '';
  for (const el of document.querySelectorAll('[data-warn]')) el.textContent = '';
  for (const i of state.issues) {
    if (!i.ruleId) continue;
    const box = document.querySelector(`[data-err="${CSS.escape(i.ruleId)}"]`);
    if (box) box.textContent = box.textContent ? `${box.textContent} ${i.message}` : i.message;
    if (i.field) document.querySelector(`[data-rule="${CSS.escape(i.ruleId)}"][data-field="${i.field}"]`)?.setAttribute('aria-invalid', 'true');
  }
  for (const w of state.warnings) { const box = document.querySelector(`[data-warn="${CSS.escape(w.ruleId)}"]`); if (box) box.textContent = w.message; }
  const gstBad = state.issues.some((i) => i.field === 'gst');
  $('gst-rate').setAttribute('aria-invalid', String(gstBad));
}

// JSON tab
const jsonEl = /** @type {HTMLTextAreaElement} */ ($('json'));
function fillJson() { jsonEl.value = stringify(state.plan, 2); setJsonStatus(true, 'Valid. Edits apply live.'); }
function setJsonStatus(ok, msg) { const s = $('json-status'); s.className = `json-status ${ok ? 'ok' : 'bad'}`; s.textContent = msg; }
jsonEl.addEventListener('input', () => {
  let obj;
  try { obj = JSON.parse(jsonEl.value); } catch (e) { return setJsonStatus(false, `Not valid JSON yet: ${e.message}`); }
  const a = analyze(obj);
  if (!a.plan) return setJsonStatus(false, a.issues.slice(0, 3).map((i) => i.message).join(' '));
  state.draft = planToDraft(a.plan); state.plan = a.plan;
  setJsonStatus(true, 'Valid. Applied.');
  syncMeta(); renderEditor(); recompute();
});

// whole-plan actions
function setPlan(plan, payout) {
  state.plan = plan; state.draft = planToDraft(plan);
  if (payout !== undefined && payout !== null) state.payout = payout;
  setSlider(); syncPayoutInputs(false); payoutEl.setAttribute('aria-invalid', 'false');
  syncMeta(); renderEditor(); if (state.tab === 'json') fillJson();
  recompute();
}
$('export').addEventListener('click', () => { download('fin-cascade-plan.json', 'application/json', exportText(state.plan, state.payout)); say('plan-msg', 'Plan exported.'); });
$('import').addEventListener('click', () => $('import-file').click());
$('import-file').addEventListener('change', async (e) => {
  const input = /** @type {HTMLInputElement} */ (e.target);
  const file = input.files?.[0]; input.value = '';
  if (!file) return;
  if (file.size > 200000) return say('plan-msg', 'That file is too big to be a plan.');
  const r = importText(await file.text());
  if (!r.ok) return say('plan-msg', `Import failed, your plan is unchanged. ${r.message}`);
  state.ticks.clear(); setPlan(r.plan, r.payout); say('plan-msg', `Imported "${r.plan.name}".`);
});
$('reset').addEventListener('click', () => {
  const p = PRESETS.find((x) => x.id === currentPresetId()) ?? DEFAULT_PRESET;
  if (!currentPresetId() && !confirm('Discard your plan and go back to the first preset?')) return;
  clearState(store); loadPreset(p, true);
});

// ---------- main render ----------
function render() {
  let v;
  try { v = run(state.plan, state.payout); } catch (e) { say('amount-msg', `Could not route this plan: ${e.message}`); return; }
  state.out = v;
  renderPresets(); renderProof(v); renderImpact(v); renderLegend(v); renderFlow(v); renderBuckets(v); renderExplain(v); renderChecklist(v);
  if (state.tab === 'json') $('graph-json').textContent = stringify(v.graph, 2);
  else $('graph-json').textContent = '';
}

// ---------- boot ----------
tabs([$('tab-diagram'), $('tab-table')], [$('view-diagram'), $('view-table')], (i) => { state.view = i ? 'table' : 'diagram'; if (state.out) renderFlow(state.out); });
tabs([$('tab-form'), $('tab-json')], [$('pane-form'), $('pane-json')], (i) => { state.tab = i ? 'json' : 'form'; if (i) { fillJson(); if (state.out) $('graph-json').textContent = stringify(state.out.graph, 2); } else renderEditor(); });
if ('ResizeObserver' in window) new ResizeObserver(() => { if (state.out) renderFlow(state.out); }).observe($('sankey-host'));
{ const q = new URLSearchParams(location.search).get('theme'); if (q === 'light' || q === 'dark') state.theme = q; } // ?theme=dark, handy for screenshots
applyTheme(); setSlider(); syncPayoutInputs(false); syncMeta(); renderEditor(); recompute();
