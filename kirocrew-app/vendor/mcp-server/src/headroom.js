// Pure headroom math (BigInt). No Node APIs, so a browser page can import it too.
/**
 * @param {Record<string,string|bigint>} sinks allocated amount per sink id
 * @param {Record<string,string|bigint>} spent  spent amount per sink id (missing = 0)
 * @returns {{sinks:Array<{sink:string,allocated:bigint,spent:bigint,remaining:bigint,usedBps:number,status:'ok'|'warn'|'over'}>, unknown:string[]}}
 */
export function headroom(sinks, spent) {
  const unknown = Object.keys(spent).filter((id) => !(id in sinks)).sort();
  const rows = Object.keys(sinks).sort().map((id) => {
    const allocated = BigInt(sinks[id]);
    const s = BigInt(spent[id] ?? 0);
    const remaining = allocated - s;
    const usedBps = allocated === 0n ? (s > 0n ? 10001 : 0) : Number((s * 10000n) / allocated);
    const status = s > allocated ? 'over' : usedBps >= 8000 ? 'warn' : 'ok';
    return { sink: id, allocated, spent: s, remaining, usedBps, status };
  });
  return { sinks: rows, unknown };
}
