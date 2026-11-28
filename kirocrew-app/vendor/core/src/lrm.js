import { cmp } from './errors.js';

/**
 * Largest-remainder split.
 * Share i has exact value  base*weights[i]/denom  where base is implied by `total`:
 * callers pass `base` via `weights` scaled so floor_i = floor(base*w_i/denom).
 *
 * @param {bigint} base    amount the shares are taken from
 * @param {bigint[]} weights
 * @param {bigint} denom   weights are out of this (10000n for bps, n for equal split)
 * @param {string[]} keys  tie-break keys; smaller key wins an extra unit
 * @param {bigint} [total] amount to hand out; default floor(base*sum(weights)/denom)
 * @returns {bigint[]} amounts; they sum to `total`
 */
export function largestRemainder(base, weights, denom, keys, total) {
  const W = weights.map((w) => BigInt(w));
  const sumW = W.reduce((a, b) => a + b, 0n);
  const target = total ?? (base * sumW) / denom;
  const floors = W.map((w) => (base * w) / denom);
  const rems = W.map((w) => (base * w) % denom);
  let left = target - floors.reduce((a, b) => a + b, 0n);
  const order = W.map((_, i) => i).sort((i, j) => (rems[i] === rems[j] ? cmp(keys[i], keys[j]) : rems[i] > rems[j] ? -1 : 1));
  const out = floors.slice();
  for (let k = 0; left > 0n && k < order.length; k++, left--) out[order[k]] += 1n;
  return out;
}
