// Run a plan through the core and build everything the UI shows. No DOM here.
import { allocate } from '../../../packages/core/src/index.js';
import { compilePlan, capOf, GST_VAULT, KIND_LABEL } from './plan.js';
import { fmt, pctOf } from './money.js';

/**
 * @typedef {{id:string,label:string,kind:string,step:number,amount:bigint,accepted:bigint,excess:bigint,spilled:bigint,spillTo:string|null,spillIn:bigint,target:bigint|null,saved:bigint,fillPct:number,full:boolean}} Bucket
 * @typedef {{n:number,tag:string,tone:string,text:string,id:string,to?:string}} ExplainLine
 */

const sum = (xs) => xs.reduce((a, b) => a + b, 0n);

/**
 * @param {import('./plan.js').Plan} plan
 * @param {bigint} payout paise
 */
export function run(plan, payout) {
  const { graph, inputs } = compilePlan(plan, payout);
  const result = allocate(graph, inputs);
  const rules = new Map(plan.rules.map((r) => [r.id, r]));
  const label = (id) => rules.get(id)?.label ?? graph.nodes.find((n) => n.id === id)?.label ?? id;
  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));

  /** @type {Bucket[]} */
  const buckets = [];
  if (plan.gst.enabled) buckets.push(bucketOf(GST_VAULT, 'GST to pay', 'tax', 0, null, 0n));
  for (const r of plan.rules) buckets.push(bucketOf(r.id, r.label, r.kind, r.step, capOf(r), BigInt(r.saved ?? '0'), r));
  buckets.sort((a, b) => a.step - b.step);

  function bucketOf(id, lab, kind, step, cap, saved, rule) {
    const nr = result.nodes[id];
    const target = rule?.target !== undefined ? BigInt(rule.target) : null;
    const spillIn = sum(graph.nodes.filter((n) => n.spillTo === id).map((n) => result.nodes[n.id].spilled));
    const filled = saved + nr.accepted;
    const full = cap !== undefined && nr.excess > 0n;
    const fillPct = target && target > 0n ? Math.min(100, Number((filled * 100n) / target)) : 0;
    return { id, label: lab, kind, step, amount: result.sinks[id] ?? 0n, accepted: nr.accepted, excess: nr.excess, spilled: nr.spilled, spillTo: nodeById.get(id)?.spillTo ?? null, spillIn, target, saved, fillPct, full };
  }

  const byKind = Object.fromEntries(Object.keys(KIND_LABEL).map((k) => [k, 0n]));
  for (const b of buckets) byKind[b.kind] += b.amount;
  const wantedFixed = sum(plan.rules.filter((r) => r.mode === 'fixed' && r.kind === 'bills').map((r) => BigInt(r.amount)));
  const impact = {
    locked: byKind.tax,
    bills: byKind.bills,
    billsShort: wantedFixed - byKind.bills,
    future: byKind.savings + byKind.invest + byKind.profit,
    free: byKind.spend,
    other: byKind.other,
    overflow: sum(buckets.map((b) => b.spilled)),
    gst: result.nodes[GST_VAULT]?.accepted ?? 0n,
    unallocated: result.unallocated,
  };

  const sinks = sum(Object.values(result.sinks));
  const proof = { ok: sinks + result.unallocated === result.total && result.total === payout, sinks, unallocated: result.unallocated, total: result.total, payout };

  const checklist = buckets.filter((b) => b.amount > 0n).map((b) => ({ id: b.id, label: b.label, kind: b.kind, step: b.step, amount: b.amount }));
  if (result.unallocated > 0n) checklist.push({ id: '__unallocated', label: 'Unallocated (keep in your account)', kind: 'other', step: 99, amount: result.unallocated });

  return { graph, inputs, result, buckets, byKind, impact, proof, checklist, explain: explain(plan, graph, result, label) };
}

/** Plain-English lines from the core trace. */
function explain(plan, graph, result, label) {
  const rules = new Map(plan.rules.map((r) => [r.id, r]));
  const remCount = new Map();
  for (const r of plan.rules) if (r.mode === 'remainder') remCount.set(r.step, (remCount.get(r.step) ?? 0) + 1);
  const left = new Map();
  const tierBase = new Map();
  /** @type {ExplainLine[]} */
  const out = [];
  for (const t of result.trace) {
    const rule = t.edge ? rules.get(t.edge.replace(/^e-/, '')) : undefined;
    const L = (tag, tone, text) => out.push({ n: t.n, tag, tone, text, id: (rule?.id ?? (t.kind === 'edge' ? GST_VAULT : t.node)), to: t.kind === 'spill' ? graph.nodes.find((x) => x.id === t.node)?.spillTo : undefined });
    if (t.kind === 'input') {
      left.set(t.node, t.amount);
      L('Start', 'start', t.node === 'gst' ? `${fmt(t.amount)} of the payment is GST you collected for the government.` : t.node === 'income' && plan.gst.enabled ? `${fmt(t.amount)} is left to route after taking out GST.` : `${fmt(t.amount)} arrives and is ready to route.`);
    } else if (t.kind === 'edge') {
      if (!rule) { // the GST vault edge
        left.set(t.node, left.get(t.node) - t.amount);
        L('GST', 'tax', `${fmt(t.amount)} goes straight to ${label(GST_VAULT)}. It is not yours to spend.`);
        continue;
      }
      const tag = `Step ${rule.step}`, kind = rule.kind;
      const before = left.get(t.node);
      if (t.amount === 0n) { L(tag, kind, `${rule.label} got nothing. No money was left when its turn came.`); continue; }
      left.set(t.node, before - t.amount);
      if (rule.mode === 'fixed') {
        const want = BigInt(rule.amount);
        L(tag, kind, t.amount < want ? `${rule.label} wanted ${fmt(want)} fixed but only ${fmt(t.amount)} was left.` : `${rule.label} took ${fmt(t.amount)} fixed.`);
      } else if (rule.mode === 'percent') {
        const k = `${t.node}|${rule.step}`;
        if (!tierBase.has(k)) tierBase.set(k, before);
        const base = tierBase.get(k);
        L(tag, kind, `${rule.label} took ${rule.bps / 100}% of the ${fmt(base)} left at this step: ${fmt(t.amount)}.`);
      } else {
        const n = remCount.get(rule.step) ?? 1;
        L(tag, kind, n > 1 ? `${rule.label} got ${fmt(t.amount)}, an equal share of what was left (${n} ways).` : `${rule.label} got everything that was left: ${fmt(t.amount)}.`);
      }
    } else if (t.kind === 'spill') {
      const n = graph.nodes.find((x) => x.id === t.node);
      L('Overflow', 'spill', `${label(t.node)} is full (room was ${fmt(n.cap)}). ${fmt(t.amount)} overflowed to ${label(n.spillTo)}.`);
    } else if (t.kind === 'cap') {
      L('Overflow', 'warn', `${label(t.node)} is full. ${fmt(t.amount)} had nowhere to go, so it is unallocated.`);
    } else if (t.kind === 'retain' && t.rule === 'leftover') {
      L('Left over', 'warn', `${fmt(t.amount)} was not given to any rule. It is unallocated.`);
    }
  }
  return out;
}

export { pctOf };
