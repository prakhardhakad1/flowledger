// Plan model: draft (form text) <-> canonical (saved JSON) -> core graph.
import { validateGraph, parseGraph } from '../../../packages/core/src/index.js';
import { parseRupees, parsePercent, bpsToText, paiseToText } from './money.js';

/**
 * @typedef {'tax'|'bills'|'savings'|'invest'|'spend'|'profit'|'other'} Kind
 * @typedef {{id:string,label:string,kind:Kind,mode:'percent'|'fixed'|'remainder',bps?:number,amount?:string,step:number,target?:string,saved?:string,spillTo?:string}} Rule
 * @typedef {{version:1,name:string,gst:{enabled:boolean,rateBps:number},rules:Rule[]}} Plan
 * @typedef {{id:string,label:string,kind:Kind,mode:string,step:string,pct:string,amount:string,target:string,saved:string,spillTo:string}} DraftRule
 * @typedef {{name:string,gst:{enabled:boolean,rate:string},rules:DraftRule[]}} Draft
 * @typedef {{ruleId:string|null,field:string|null,message:string}} Issue
 */

export const KINDS = ['tax', 'bills', 'savings', 'invest', 'spend', 'profit', 'other'];
export const KIND_LABEL = { tax: 'Tax', bills: 'Bills', savings: 'Savings', invest: 'Investing', spend: 'Spending', profit: 'Profit', other: 'Other' };
export const MODES = ['percent', 'fixed', 'remainder'];
export const RESERVED = { income: 'Your payout', gst: 'GST in the payment', gstvault: 'GST to pay' };
export const GST_VAULT = 'gstvault';
const ID_RE = /^[a-z0-9][a-z0-9-]*$/;
const DIGITS = /^\d+$/;

/** @returns {Draft} */
export function emptyDraft() {
  return { name: 'My plan', gst: { enabled: false, rate: '18' }, rules: [] };
}

/** Make a unique rule id from a label. @param {string} label @param {Iterable<string>} taken */
export function newRuleId(label, taken) {
  const used = new Set(taken);
  const slug = String(label).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'bucket';
  let id = `r-${slug}`;
  for (let i = 2; used.has(id); i++) id = `r-${slug}-${i}`;
  return id;
}

/** @param {Plan} plan @returns {Draft} */
export function planToDraft(plan) {
  return {
    name: plan.name,
    gst: { enabled: plan.gst.enabled, rate: bpsToText(plan.gst.rateBps) },
    rules: plan.rules.map((r) => ({
      id: r.id, label: r.label, kind: r.kind, mode: r.mode, step: String(r.step),
      pct: r.bps === undefined ? '' : bpsToText(r.bps),
      amount: r.amount === undefined ? '' : paiseToText(BigInt(r.amount)),
      target: r.target === undefined ? '' : paiseToText(BigInt(r.target)),
      saved: r.saved === undefined ? '' : paiseToText(BigInt(r.saved)),
      spillTo: r.spillTo ?? '',
    })),
  };
}

/**
 * Turn form text into a canonical plan. `plan` is null when any field is unreadable.
 * @param {Draft} d
 * @returns {{plan: Plan|null, issues: Issue[]}}
 */
export function draftToPlan(d) {
  /** @type {Issue[]} */
  const issues = [];
  const bad = (ruleId, field, message) => issues.push({ ruleId, field, message });
  const rate = parsePercent(d.gst.rate);
  if (d.gst.enabled && (rate === null || rate === 0)) bad(null, 'gst', 'GST rate must be a percent like 18.');
  const rules = d.rules.map((r) => {
    const label = r.label.trim();
    if (!label) bad(r.id, 'label', 'Give this bucket a name.');
    const step = /^\d+$/.test(r.step.trim()) ? Number(r.step) : NaN;
    if (!(step >= 1 && step <= 99)) bad(r.id, 'step', 'Step must be a whole number from 1 to 99.');
    /** @type {Rule} */
    const out = { id: r.id, label, kind: r.kind, mode: /** @type {any} */ (r.mode), step };
    if (r.mode === 'percent') {
      const bps = parsePercent(r.pct);
      if (bps === null) bad(r.id, 'pct', 'Percent must be a number from 0 to 100, like 15 or 12.5.');
      else out.bps = bps;
    } else if (r.mode === 'fixed') {
      const a = parseRupees(r.amount);
      if (a === null) bad(r.id, 'amount', 'Enter a rupee amount, like 18000.');
      else out.amount = a.toString();
    }
    for (const f of /** @type {const} */ (['target', 'saved'])) {
      if (r[f].trim() === '') continue;
      const v = parseRupees(r[f]);
      if (v === null) bad(r.id, f, 'Enter a rupee amount, like 300000.');
      else out[f] = v.toString();
    }
    if (out.saved !== undefined && out.target === undefined) bad(r.id, 'saved', 'Saved needs a fill target.');
    if (r.spillTo) out.spillTo = r.spillTo;
    return out;
  });
  if (issues.length) return { plan: null, issues };
  return { plan: { version: 1, name: d.name.trim() || 'My plan', gst: { enabled: d.gst.enabled, rateBps: rate ?? 1800 }, rules }, issues };
}

/**
 * Check an untrusted object (JSON, import, storage) and return a clean Plan.
 * @param {unknown} src
 * @returns {{plan: Plan|null, issues: Issue[]}}
 */
export function checkPlan(src) {
  /** @type {Issue[]} */
  const issues = [];
  const bad = (message, ruleId = null) => issues.push({ ruleId, field: null, message });
  const o = /** @type {any} */ (src);
  if (!o || typeof o !== 'object' || Array.isArray(o)) return { plan: null, issues: [{ ruleId: null, field: null, message: 'The plan must be a JSON object.' }] };
  if (o.version !== 1) bad('"version" must be 1.');
  if (typeof o.name !== 'string') bad('"name" must be text.');
  const g = o.gst;
  if (!g || typeof g.enabled !== 'boolean' || !Number.isInteger(g.rateBps) || g.rateBps < 0 || g.rateBps > 10000) bad('"gst" must be {"enabled": true|false, "rateBps": 0..10000}.');
  if (!Array.isArray(o.rules)) { bad('"rules" must be a list.'); return { plan: null, issues }; }
  if (o.rules.length > 40) bad('A plan can have at most 40 rules.');
  const seen = new Set();
  const rules = [];
  o.rules.forEach((r, i) => {
    const at = `rules[${i}]`;
    if (!r || typeof r !== 'object') return bad(`${at} must be an object.`);
    const rid = typeof r.id === 'string' ? r.id : null;
    if (!rid || !ID_RE.test(rid) || rid.length > 40) return bad(`${at}.id must be lowercase letters, digits and dashes.`);
    if (rid in RESERVED) bad(`${at}.id "${rid}" is reserved.`, rid);
    if (seen.has(rid)) bad(`${at}.id "${rid}" is used twice.`, rid);
    seen.add(rid);
    if (typeof r.label !== 'string' || !r.label.trim() || r.label.length > 60) bad(`${at}.label must be 1 to 60 characters.`, rid);
    if (!KINDS.includes(r.kind)) bad(`${at}.kind must be one of ${KINDS.join(', ')}.`, rid);
    if (!MODES.includes(r.mode)) bad(`${at}.mode must be percent, fixed or remainder.`, rid);
    if (!Number.isInteger(r.step) || r.step < 1 || r.step > 99) bad(`${at}.step must be a whole number 1 to 99.`, rid);
    if (r.mode === 'percent' && !(Number.isInteger(r.bps) && r.bps >= 0 && r.bps <= 10000)) bad(`${at}.bps must be a whole number 0 to 10000.`, rid);
    if (r.mode === 'fixed' && !(typeof r.amount === 'string' && DIGITS.test(r.amount))) bad(`${at}.amount must be paise as a digit string.`, rid);
    for (const f of ['target', 'saved']) if (r[f] !== undefined && !(typeof r[f] === 'string' && DIGITS.test(r[f]))) bad(`${at}.${f} must be paise as a digit string.`, rid);
    if (r.spillTo !== undefined && typeof r.spillTo !== 'string') bad(`${at}.spillTo must be a rule id.`, rid);
    /** @type {any} */
    const c = { id: rid, label: String(r.label ?? '').trim(), kind: r.kind, mode: r.mode, step: r.step };
    if (r.mode === 'percent') c.bps = r.bps;
    if (r.mode === 'fixed') c.amount = r.amount;
    if (r.target !== undefined) c.target = r.target;
    if (r.saved !== undefined) c.saved = r.saved;
    if (r.spillTo) c.spillTo = r.spillTo;
    rules.push(c);
  });
  if (issues.length) return { plan: null, issues };
  return { plan: { version: 1, name: o.name.trim() || 'My plan', gst: { enabled: g.enabled, rateBps: g.rateBps }, rules }, issues };
}

/** GST inside a GST-inclusive payment, exact. @param {bigint} payout @param {number} rateBps */
export function gstPart(payout, rateBps) {
  return (payout * BigInt(rateBps)) / (10000n + BigInt(rateBps));
}

/** Room left in a bucket. @param {Rule} r @returns {bigint|undefined} */
export function capOf(r) {
  if (r.target === undefined) return undefined;
  const room = BigInt(r.target) - BigInt(r.saved ?? '0');
  return room > 0n ? room : 0n;
}

/**
 * Build the core graph and the inputs for a payout. Node and edge order is stable
 * (GST first, then rules in plan order), which `issueRuleIndex` relies on.
 * @param {Plan} plan @param {bigint} payout
 */
export function compilePlan(plan, payout) {
  const gst = plan.gst.enabled ? gstPart(payout, plan.gst.rateBps) : 0n;
  const nodes = [{ id: 'income', label: RESERVED.income, type: 'source' }];
  const edges = [];
  const inputs = { income: payout - gst };
  if (plan.gst.enabled) {
    nodes.push({ id: 'gst', label: RESERVED.gst, type: 'source' }, { id: GST_VAULT, label: RESERVED.gstvault, type: 'sink' });
    edges.push({ id: `e-${GST_VAULT}`, from: 'gst', to: GST_VAULT, mode: 'percent', bps: 10000, tier: 0 });
    inputs.gst = gst;
  }
  for (const r of plan.rules) {
    const n = { id: r.id, label: r.label, type: 'sink' };
    const cap = capOf(r);
    if (cap !== undefined) n.cap = cap.toString();
    if (r.spillTo) n.spillTo = r.spillTo; // unknown id or missing cap: the core reports it
    nodes.push(n);
    const e = { id: `e-${r.id}`, from: 'income', to: r.id, mode: r.mode, tier: r.step - 1 };
    if (r.mode === 'percent') e.bps = r.bps;
    if (r.mode === 'fixed') e.amount = r.amount;
    edges.push(e);
  }
  return { graph: parseGraph({ nodes, edges }), inputs };
}

/**
 * Validate a plan with the core. Messages use bucket names instead of ids.
 * @param {Plan} plan
 * @returns {Issue[]}
 */
export function validatePlan(plan) {
  const { graph } = compilePlan(plan, 0n);
  const { errors } = validateGraph(graph);
  const label = new Map(plan.rules.map((r) => [r.id, r.label]));
  const ruleAt = (list, i) => plan.rules.find((r) => r.id === list[i]?.id.replace(/^e-/, ''));
  return errors.map((e) => {
    let rule = null;
    const m = /^(nodes|edges)\[(\d+)\]/.exec(e.path ?? '');
    if (m) rule = ruleAt(graph[m[1]], Number(m[2]))?.id ?? null;
    else if (e.path && label.has(e.path)) rule = e.path;
    else if (e.path?.startsWith('e-') && label.has(e.path.slice(2))) rule = e.path.slice(2);
    let msg = e.message;
    for (const [id, l] of label) msg = msg.replaceAll(`"e-${id}"`, `"${l}"`).replaceAll(`"${id}"`, `"${l}"`).replace(new RegExp(`(?<![\\w-])${id}(?![\\w-])`, 'g'), l);
    for (const [id, l] of Object.entries(RESERVED)) msg = msg.replaceAll(`"${id}"`, `"${l}"`);
    return { ruleId: rule, field: null, message: msg.replace(/^(nodes|edges)\[\d+\]: /, '') };
  });
}

/**
 * One call for the UI: check shape, then core rules. Warnings are not errors.
 * @param {unknown} src
 * @returns {{plan: Plan|null, issues: Issue[], warnings: Issue[]}}
 */
export function analyze(src) {
  const { plan, issues } = checkPlan(src);
  if (!plan) return { plan: null, issues, warnings: [] };
  const core = validatePlan(plan);
  const warnings = plan.rules
    .filter((r) => r.target !== undefined && !r.spillTo)
    .map((r) => ({ ruleId: r.id, field: 'spillTo', message: `${r.label} has a fill target but no overflow destination. Extra money will show as unallocated.` }));
  return { plan: core.length ? null : plan, issues: core, warnings };
}
