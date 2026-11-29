// 12-month simulator. Pure logic, no DOM. Each month is one core run; capped buckets carry their fill into the next month.
import { run } from './engine.js';
import { fmt } from './money.js';

export const MONTHS = ['Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar'];

/** Income shapes as whole rupees per month, scaled to an average. Integer math only. */
export const STYLES = {
  steady: { label: 'Steady', w: [100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100] },
  feast: { label: 'Feast and famine', w: [140, 45, 170, 30, 150, 100, 25, 180, 70, 130, 50, 110] },
  growing: { label: 'Growing', w: [55, 62, 70, 80, 88, 97, 105, 115, 125, 135, 145, 123] },
  seasonal: { label: 'Seasonal', w: [70, 60, 55, 65, 90, 110, 150, 160, 140, 100, 85, 115] },
};

/** @param {keyof typeof STYLES} style @param {number} avgRupees @returns {string[]} rupee digit strings */
export function incomesFor(style, avgRupees) {
  const w = (STYLES[style] ?? STYLES.steady).w;
  return w.map((x) => String(Math.round((avgRupees * x) / 100 / 100) * 100)); // round to nearest 100 rupees
}

/**
 * @typedef {{bucketId:string, label:string, amount:bigint}} Goal  bucketId '' means no goal
 * @typedef {{month:number, kind:'full'|'filled'|'goal'|'short', id:string, text:string}} SimEvent
 */

/**
 * Run the year.
 * @param {import('./plan.js').Plan} plan
 * @param {bigint[]} incomes paise, one per month (any length 1..12)
 * @param {Goal|null} goal
 */
export function simulate(plan, incomes, goal = null) {
  let rules = plan.rules.map((r) => ({ ...r }));
  const balance = Object.fromEntries(rules.map((r) => [r.id, BigInt(r.saved ?? '0')]));
  if (plan.gst.enabled) balance.gstvault = 0n;
  const wasFull = new Set(rules.filter((r) => r.target !== undefined && BigInt(r.saved ?? '0') >= BigInt(r.target)).map((r) => r.id));
  let goalMonth = null;
  /** @type {SimEvent[]} */ const events = [];
  const months = incomes.map((income, i) => {
    const v = run({ ...plan, rules }, income);
    const amounts = Object.fromEntries(v.buckets.map((b) => [b.id, b.amount]));
    for (const b of v.buckets) {
      balance[b.id] = (balance[b.id] ?? 0n) + b.amount;
      const r = rules.find((x) => x.id === b.id);
      if (r?.target !== undefined && !wasFull.has(r.id) && BigInt(r.saved ?? '0') + b.accepted >= BigInt(r.target)) {
        wasFull.add(r.id);
        events.push({ month: i, kind: 'filled', id: b.id, text: `${b.label} reached its ${fmt(BigInt(r.target))} target. It started the year at ${fmt(BigInt(r.saved ?? '0'))}, so ${fmt(b.accepted)} filled it${b.excess > 0n ? ` and ${fmt(b.excess)} ${b.spillTo ? 'overflowed onward' : 'stayed unallocated'}` : ''}.` });
      }
    }
    if (v.impact.billsShort > 0n) events.push({ month: i, kind: 'short', id: '', text: `Bills were short by ${fmt(v.impact.billsShort)}.` });
    if (goal?.bucketId && goalMonth === null && (balance[goal.bucketId] ?? 0n) >= goal.amount) {
      goalMonth = i;
      events.push({ month: i, kind: 'goal', id: goal.bucketId, text: `${goal.label || 'Goal'} unlocked: ${fmt(goal.amount)} saved.` });
    }
    const snapshot = { ...balance };
    // carry fill into next month
    rules = rules.map((r) => (r.target !== undefined ? { ...r, saved: (BigInt(r.saved ?? '0') + (v.buckets.find((b) => b.id === r.id)?.accepted ?? 0n)).toString() } : r));
    return { month: i, income, view: v, amounts, byKind: v.byKind, balances: snapshot, unallocated: v.impact.unallocated, proof: v.proof };
  });
  const total = incomes.reduce((a, b) => a + b, 0n);
  return { months, events, goalMonth, total, balances: { ...balance }, ok: months.every((m) => m.proof.ok) };
}
