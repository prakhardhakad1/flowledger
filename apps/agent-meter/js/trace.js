// Credit trace: split the budget into 100 slices (1% each) and say what paid for each one.
// Spend is laid end to end in task order, so slice k covers one exact range of micro-credits.
import { reserveOf } from './policy.js';

/**
 * @param {import('./policy.js').Policy} policy
 * @param {ReturnType<import('./sim.js').runGoverned>} frames
 * @param {number} [slices]
 * @returns {{k:number,lo:bigint,hi:bigint,status:'spent'|'partial'|'unspent'|'reserve',parts:{n:number,label:string,pool:string,ranOn:string,kind:string,amount:bigint}[],spent:bigint}[]}
 */
export function sliceTrace(policy, frames, slices = 100) {
  const B = policy.budget, S = BigInt(slices), reserveFrom = B - reserveOf(policy);
  const spans = [];
  let cum = 0n;
  for (const f of frames) {
    const d = f.decision;
    if (!d || d.cost <= 0n || d.ranOn === null) continue;
    spans.push({ n: f.tick, label: f.task.label, pool: d.pool, ranOn: d.ranOn, kind: d.kind, lo: cum, hi: cum + d.cost });
    cum += d.cost;
  }
  const out = [];
  for (let k = 1; k <= slices; k++) {
    const lo = (B * BigInt(k - 1)) / S, hi = (B * BigInt(k)) / S;
    const parts = [];
    let spent = 0n;
    for (const s of spans) {
      const a = s.lo > lo ? s.lo : lo, b = s.hi < hi ? s.hi : hi;
      if (b > a) { parts.push({ n: s.n, label: s.label, pool: s.pool, ranOn: s.ranOn, kind: s.kind, amount: b - a }); spent += b - a; }
    }
    const status = lo >= reserveFrom && reserveFrom < B ? 'reserve' : spent === 0n ? 'unspent' : spent < hi - lo ? 'partial' : 'spent';
    out.push({ k, lo, hi, status, parts, spent });
  }
  return out;
}

/** One plain sentence for a slice. @param {ReturnType<typeof sliceTrace>[number]} s @param {import('./policy.js').Policy} policy @param {(v:bigint)=>string} fmt */
export function sliceText(s, policy, fmt) {
  const name = (id) => policy.pools.find((p) => p.id === id)?.label ?? id;
  const head = `Slice ${s.k} of 100 (${fmt(s.lo)} to ${fmt(s.hi)} credits)`;
  if (s.status === 'reserve') return `${head} sits in the reserve. The governor never spends it.`;
  if (s.status === 'unspent') return `${head} was not spent in this run. It stays as headroom.`;
  const main = s.parts.reduce((a, b) => (b.amount > a.amount ? b : a));
  const how = main.kind === 'downgrade' ? `${name(main.pool)} downgraded to the ${name(main.ranOn)} pool` : `${name(main.pool)}`;
  const more = s.parts.length > 1 ? ` and ${s.parts.length - 1} more task${s.parts.length > 2 ? 's' : ''}` : '';
  return `${head} paid for task ${main.n} "${main.label}" (${how})${more}${s.status === 'partial' ? '. Only part of this slice was spent.' : '.'}`;
}
