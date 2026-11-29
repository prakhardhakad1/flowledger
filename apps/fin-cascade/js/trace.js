// "Follow your rupees": split a payout into n equal coins and say which bucket each coin ends in.
// Buckets are taken in route order (GST, then step 1, 2, ...), so a coin's place is its place in the waterfall. Integer math only.

/**
 * @param {{id:string,label:string,kind:string,amount:bigint}[]} items checklist items in route order
 * @param {bigint} payout paise
 * @param {number} [n]
 * @returns {{i:number, from:bigint, to:bigint, id:string, label:string, kind:string}[]}
 */
export function coinMap(items, payout, n = 100) {
  const out = [];
  let k = 0, upto = items.length ? items[0].amount : 0n; // upto: cumulative end of item k
  for (let i = 0; i < n; i++) {
    const from = (BigInt(i) * payout) / BigInt(n), to = (BigInt(i + 1) * payout) / BigInt(n);
    const mid2 = BigInt(2 * i + 1) * payout; // compare 2*n*cum with mid2 to avoid fractions
    while (k < items.length - 1 && BigInt(2 * n) * upto <= mid2) { k++; upto += items[k].amount; }
    const it = items[k];
    out.push({ i, from, to, id: it?.id ?? '', label: it?.label ?? 'Nothing', kind: it?.kind ?? 'other' });
  }
  return out;
}
