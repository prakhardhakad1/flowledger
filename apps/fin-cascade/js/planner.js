// Planner: edit rules with live validation, and see the effect of every edit against the plan you opened.
import { $, tabs, toast } from '../../../shared/ui.js';
import { stringify } from '../../../packages/core/src/index.js';
import { h, fill } from './dom.js';
import { fmt, pctOf, parseRupees } from './money.js';
import { analyze, draftToPlan, planToDraft, newRuleId, KINDS, KIND_LABEL, MODES } from './plan.js';
import { PRESETS } from './presets.js';
import { run } from './engine.js';
import { exportText, importText } from './storage.js';
import { plan, setPlan, savePlan, presetIdOf, sameJson, download } from './common.js';

const MODE_LABEL = { percent: '% of what is left', fixed: 'Fixed rupees', remainder: 'Whatever remains' };
const state = { draft: planToDraft(plan.plan), issues: [], warnings: [], valid: true, tab: 'form' };
const baseline = structuredClone(plan.plan);
let preview = plan.payout;
const say = (id, msg) => { $(id).textContent = msg; };
let saveTimer = 0;
const scheduleSave = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => say('#save-state', savePlan() ? 'Saved in this browser' : 'Not saved: browser storage is blocked'), 300); };

// ---- presets ----
const cards = PRESETS.map((p) => h('button', { type: 'button', class: 'preset-card', 'aria-pressed': 'false', onclick: () => {
  if (!presetIdOf(plan.plan) && !sameJson(plan.plan, baseline) && !confirm('Replace your edited plan? Export it first to keep it.')) return;
  loadPlan(structuredClone(p.plan), BigInt(p.payout)); say('#plan-msg', `Loaded "${p.title}".`);
} }, h('b', null, p.title), h('span', null, p.blurb)));
fill($('#presets'), cards);

// ---- editor ----
let uid = 0;
const field = (label, input) => { const id = `f${++uid}`; input.id = id; return h('div', { class: 'field' }, h('label', { for: id }, label), input); };
const sortedRules = () => state.draft.rules.sort((a, b) => (Number(a.step) || 99) - (Number(b.step) || 99));

function ruleCard(r) {
  const key = (f) => `${r.id}:${f}`;
  const txt = (f, extra = {}) => h('input', { type: 'text', class: 'input', value: r[f], 'data-key': key(f), 'data-rule': r.id, 'data-field': f, autocomplete: 'off', ...extra, oninput: (e) => { r[f] = e.target.value; if (f === 'label') syncOptions(r); recompute(); } });
  const sel = (f, opts, structural) => h('select', { class: 'input', 'data-key': key(f), 'data-rule': r.id, 'data-field': f, onchange: (e) => { r[f] = e.target.value; if (structural) renderEditor(key(f)); recompute(); } }, opts.map(([v, l]) => h('option', { value: v, selected: v === r[f] }, l)));
  const step = txt('step', { inputmode: 'numeric', onchange: () => renderEditor(key('step')) });
  const spill = h('select', { class: 'input', 'data-key': key('spillTo'), 'data-rule': r.id, 'data-field': 'spillTo', onchange: (e) => { r.spillTo = e.target.value; recompute(); } },
    h('option', { value: '' }, 'Nowhere (stays unallocated)'),
    state.draft.rules.filter((x) => x.id !== r.id).map((x) => h('option', { value: x.id, selected: x.id === r.spillTo }, x.label || '(unnamed)')));
  const move = (d, txtLabel, k) => h('button', { type: 'button', class: 'btn btn-sm', 'data-key': key(k), 'aria-label': `Move ${r.label || 'this bucket'} to ${d > 0 ? 'a later' : 'an earlier'} step`, onclick: () => { r.step = String(Math.max(1, Math.min(99, (Number(r.step) || 1) + d))); renderEditor(key(k)); recompute(); } }, txtLabel);
  const remove = h('button', { type: 'button', class: 'btn btn-sm btn-danger', 'aria-label': `Remove ${r.label || 'this bucket'}`, onclick: () => {
    state.draft.rules = state.draft.rules.filter((x) => x !== r);
    for (const x of state.draft.rules) if (x.spillTo === r.id) x.spillTo = '';
    renderEditor('add-rule'); recompute(); say('#plan-msg', `Removed ${r.label || 'a bucket'}.`);
  } }, 'Remove');
  const valueField = r.mode === 'percent' ? field('Percent of what is left', txt('pct', { inputmode: 'decimal' }))
    : r.mode === 'fixed' ? field('Rupees', txt('amount', { inputmode: 'decimal' })) : h('p', { class: 'remainder-note' }, 'Gets what is left');
  return h('div', { class: `rule k-${r.kind}` },
    h('div', { class: 'row2' }, field('Name', txt('label', { maxlength: '60' })), field('Type', sel('kind', KINDS.map((k) => [k, KIND_LABEL[k]]), true))),
    h('div', { class: 'row3' }, field('How much', sel('mode', MODES.map((m) => [m, MODE_LABEL[m]]), true)), valueField, field('Step', step)),
    h('details', { open: !!(r.target || r.spillTo) }, h('summary', null, 'Fill limit and overflow'),
      h('div', { class: 'row-x' }, field('Fill target \u20B9', txt('target', { inputmode: 'decimal', placeholder: 'no limit' })), field('Already saved \u20B9', txt('saved', { inputmode: 'decimal' })), field('When full, send extra to', spill))),
    h('div', { class: 'rule-err', 'data-err': r.id }), h('div', { class: 'rule-warn', 'data-warn': r.id }),
    h('div', { class: 'acts' }, move(-1, 'Earlier step', 'earlier'), move(1, 'Later step', 'later'), remove));
}
const syncOptions = (r) => { for (const o of document.querySelectorAll(`#rules option[value="${CSS.escape(r.id)}"]`)) o.textContent = r.label || '(unnamed)'; };
function renderEditor(focusKey) {
  fill($('#rules'), sortedRules().map(ruleCard));
  if (focusKey) (document.querySelector(`[data-key="${CSS.escape(focusKey)}"]`) ?? document.getElementById(focusKey))?.focus();
}
$('#add-rule').addEventListener('click', () => {
  const r = { id: newRuleId('new bucket', state.draft.rules.map((x) => x.id)), label: 'New bucket', kind: 'other', mode: 'percent', step: '1', pct: '5', amount: '', target: '', saved: '', spillTo: '' };
  state.draft.rules.push(r); renderEditor(`${r.id}:label`); recompute();
  document.querySelector(`[data-key="${CSS.escape(`${r.id}:label`)}"]`)?.select();
});
function syncMeta() {
  $('#plan-name').value = state.draft.name; $('#gst-on').checked = state.draft.gst.enabled;
  $('#gst-rate').value = state.draft.gst.rate; $('#gst-rate').disabled = !state.draft.gst.enabled;
}
$('#plan-name').addEventListener('input', (e) => { state.draft.name = e.target.value; recompute(); });
$('#gst-on').addEventListener('change', (e) => { state.draft.gst.enabled = e.target.checked; $('#gst-rate').disabled = !e.target.checked; recompute(); });
$('#gst-rate').addEventListener('input', (e) => { state.draft.gst.rate = e.target.value; recompute(); });

function recompute() {
  const { plan: p, issues } = draftToPlan(state.draft);
  let list = issues, warn = [];
  if (p) { const a = analyze(p); list = a.issues; warn = a.warnings; if (a.plan) plan.plan = a.plan; }
  state.valid = list.length === 0; state.issues = list; state.warnings = warn;
  showIssues(); draw(); scheduleSave();
}
function showIssues() {
  const name = (id) => state.draft.rules.find((r) => r.id === id)?.label || 'A bucket';
  const lines = state.issues.map((i) => (i.ruleId && !i.message.includes(name(i.ruleId)) ? `${name(i.ruleId)}: ${i.message}` : i.message));
  fill($('#issues'), state.valid ? null : [h('strong', null, 'This plan cannot run yet. Showing your last valid plan.'), h('ul', null, [...new Set(lines)].slice(0, 6).map((l) => h('li', null, l)))]);
  for (const el of document.querySelectorAll('[aria-invalid][data-rule]')) el.removeAttribute('aria-invalid');
  for (const el of document.querySelectorAll('[data-err],[data-warn]')) el.textContent = '';
  for (const i of state.issues) {
    if (!i.ruleId) continue;
    const box = document.querySelector(`[data-err="${CSS.escape(i.ruleId)}"]`);
    if (box) box.textContent = box.textContent ? `${box.textContent} ${i.message}` : i.message;
    if (i.field) document.querySelector(`[data-rule="${CSS.escape(i.ruleId)}"][data-field="${i.field}"]`)?.setAttribute('aria-invalid', 'true');
  }
  for (const w of state.warnings) { const box = document.querySelector(`[data-warn="${CSS.escape(w.ruleId)}"]`); if (box) box.textContent = w.message; }
  $('#gst-rate').setAttribute('aria-invalid', String(state.issues.some((i) => i.field === 'gst')));
}

// ---- JSON tab ----
const jsonEl = $('#json');
const jsonStatus = (ok, msg) => { const s = $('#json-status'); s.className = `json-status hint ${ok ? 'ok' : 'bad'}`; s.textContent = msg; };
jsonEl.addEventListener('input', () => {
  let obj;
  try { obj = JSON.parse(jsonEl.value); } catch (e) { return jsonStatus(false, `Not valid JSON yet: ${e.message}`); }
  const a = analyze(obj);
  if (!a.plan) return jsonStatus(false, a.issues.slice(0, 3).map((i) => i.message).join(' '));
  state.draft = planToDraft(a.plan); plan.plan = a.plan; jsonStatus(true, 'Valid. Applied.');
  syncMeta(); renderEditor(); recompute();
});
document.addEventListener('fl:tab', (e) => { state.tab = e.target.id === 'tab-json' ? 'json' : 'form'; if (state.tab === 'json') { jsonEl.value = stringify(plan.plan, 2); jsonStatus(true, 'Valid. Edits apply live.'); } else renderEditor(); });

// ---- whole-plan actions ----
function loadPlan(p, payout) {
  plan.plan = p; state.draft = planToDraft(p);
  if (payout != null) { plan.payout = payout; preview = payout; $('#preview').value = rupeeText(preview); }
  syncMeta(); renderEditor(); if (state.tab === 'json') jsonEl.value = stringify(p, 2);
  recompute();
}
$('#export').addEventListener('click', () => { download('fin-cascade-plan.json', 'application/json', exportText(plan.plan, plan.payout)); say('#plan-msg', 'Plan exported.'); });
$('#import').addEventListener('click', () => $('#import-file').click());
$('#import-file').addEventListener('change', async (e) => {
  const file = e.target.files?.[0]; e.target.value = '';
  if (!file) return;
  if (file.size > 200000) return say('#plan-msg', 'That file is too big to be a plan.');
  const r = importText(await file.text());
  if (!r.ok) return say('#plan-msg', `Import failed, your plan is unchanged. ${r.message}`);
  loadPlan(r.plan, r.payout); say('#plan-msg', `Imported "${r.plan.name}".`); toast('Plan imported');
});
$('#revert').addEventListener('click', () => { loadPlan(structuredClone(baseline)); say('#plan-msg', 'Back to the plan you opened.'); });

// ---- live effect panel ----
const rupeeText = (p) => (p / 100n).toString();
$('#preview').value = rupeeText(preview);
$('#preview').addEventListener('input', (e) => { const p = parseRupees(e.target.value); e.target.setAttribute('aria-invalid', String(p === null || p > 10n ** 15n)); if (p !== null && p <= 10n ** 15n) { preview = p; draw(); } });
const KIND_NAME = KIND_LABEL;
function draw() {
  let now, before;
  try { now = run(plan.plan, preview); before = run(baseline, preview); } catch { return; }
  const sh = Object.entries(now.byKind).filter(([, x]) => x > 0n);
  fill($('#pour'), sh.map(([k, x]) => h('i', { class: `k-${k}`, style: `flex-basis:${preview > 0n ? Number((x * 1000n) / preview) / 10 : 0}%`, title: KIND_NAME[k] })));
  fill($('#pour-key'), sh.map(([k, x]) => h('li', { class: `k-${k}` }, h('span', { class: 'dot-k' }), `${KIND_NAME[k]} ${pctOf(x, preview)}`)));
  const b0 = new Map(before.buckets.map((b) => [b.id, b])), b1 = new Map(now.buckets.map((b) => [b.id, b]));
  const ids = [...new Set([...before.buckets.map((b) => b.id), ...now.buckets.map((b) => b.id)])];
  let changed = 0;
  const rows = ids.map((id) => {
    const a = b0.get(id)?.amount ?? 0n, b = b1.get(id)?.amount ?? 0n, d = b - a;
    if (d !== 0n || !b0.has(id) || !b1.has(id)) changed++;
    return h('tr', null, h('td', null, (b1.get(id) ?? b0.get(id)).label, !b0.has(id) ? ' (new)' : !b1.has(id) ? ' (removed)' : ''), h('td', { class: 'n' }, fmt(a)), h('td', { class: 'n' }, fmt(b)), h('td', { class: `n ${d > 0n ? 'up' : d < 0n ? 'down' : ''}` }, d === 0n ? '\u2013' : `${d > 0n ? '+' : '\u2212'}${fmt(d < 0n ? -d : d)}`));
  });
  fill($('#delta tbody'), rows);
  $('#diff-pill').textContent = changed ? `${changed} bucket${changed > 1 ? 's' : ''} changed` : 'no changes';
  $('#diff-pill').className = `pill ${changed ? 'hot' : ''}`;
  $('#delta-note').textContent = now.proof.ok ? `Exact: buckets + unallocated = ${fmt(preview)}.${now.impact.unallocated > 0n ? ` ${fmt(now.impact.unallocated)} is unallocated.` : ''}` : 'Check failed: totals do not match.';
  cards.forEach((c, i) => c.setAttribute('aria-pressed', String(presetIdOf(plan.plan) === PRESETS[i].id)));
}

tabs($('[role=tablist]'));
syncMeta(); renderEditor(); recompute();
