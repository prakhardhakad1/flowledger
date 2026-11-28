import { FlowLedgerError, cmp } from './errors.js';
import { compile, topoFrom } from './graph.js';
import { parseAmount } from './amount.js';
import { largestRemainder } from './lrm.js';

/**
 * @typedef {{n:number,kind:string,node:string,edge?:string,amount:bigint,rule:string,why:string}} TraceStep
 * @typedef {{inputs:Record<string,bigint>,nodes:Record<string,{inflow:bigint,accepted:bigint,excess:bigint,spilled:bigint,retained:bigint,out:bigint}>,edges:Record<string,{from:string,to:string,amount:bigint,status:'moved'|'gated'|'below-min'|'idle'}>,sinks:Record<string,bigint>,unallocated:bigint,total:bigint,trace:TraceStep[]}} Result
 */

const min = (a, b) => (a < b ? a : b);

/**
 * Move money through the graph.
 * @param {import('./graph.js').Graph} graph
 * @param {Record<string, bigint|number|string>} [inputs] source id -> amount (default: node.amount, else 0)
 * @returns {Result}
 */
export function allocate(graph, inputs = {}) {
  const { errors, nodes, edges } = compile(graph);
  if (errors.length) {
    const e = errors[0];
    throw new FlowLedgerError(e.code, e.message, { path: e.path, cycle: e.cycle });
  }
  const byId = new Map(nodes.map((n) => [n.id, n]));
  for (const k of Object.keys(inputs)) {
    if (byId.get(k)?.type !== 'source') throw new FlowLedgerError('BAD_INPUT', `input "${k}" is not a source node`, { path: k });
  }
  const outEdges = new Map(nodes.map((n) => [n.id, []]));
  for (const e of edges) outEdges.get(e.from).push(e);
  for (const list of outEdges.values()) list.sort((a, b) => a.tier - b.tier || cmp(a.id, b.id));

  /** @type {TraceStep[]} */
  const trace = [];
  const step = (kind, node, amount, rule, why, edge) => trace.push({ n: trace.length + 1, kind, node, ...(edge ? { edge } : {}), amount, rule, why });

  const inflow = new Map(nodes.map((n) => [n.id, 0n]));
  const res = { inputs: {}, nodes: {}, edges: {}, sinks: {}, unallocated: 0n, total: 0n, trace };
  for (const n of nodes) {
    if (n.type !== 'source') continue;
    const v = parseAmount(inputs[n.id] ?? n.amount ?? 0n, `input ${n.id}`);
    res.inputs[n.id] = v;
    res.total += v;
    inflow.set(n.id, v);
    step('input', n.id, v, 'input', `${n.label ?? n.id} receives ${v} from outside`);
  }
  for (const e of edges) res.edges[e.id] = { from: e.from, to: e.to, amount: 0n, status: 'idle' };

  for (const id of topoFrom(nodes, edges)) {
    const node = byId.get(id);
    const inn = inflow.get(id);
    let accepted = inn, excess = 0n, spilled = 0n;
    if (node.cap !== undefined && inn > node.cap) {
      accepted = node.cap;
      excess = inn - node.cap;
      if (node.spillTo !== undefined) {
        spilled = excess;
        inflow.set(node.spillTo, inflow.get(node.spillTo) + excess);
        step('spill', id, excess, 'spillway', `${id} is capped at ${node.cap}; ${excess} overflows to ${node.spillTo}`);
      } else {
        step('cap', id, excess, 'node-cap', `${id} is capped at ${node.cap}; ${excess} has nowhere to go and stays unallocated`);
      }
    }
    let remaining = accepted;
    let out = 0n;
    if (node.type !== 'sink') {
      const list = outEdges.get(id);
      const tiers = [...new Set(list.map((e) => e.tier))];
      const settle = (e, want, rule) => {
        let amt = want;
        let why = rule;
        if (e.cap !== undefined && amt > e.cap) { amt = e.cap; why += `, limited by edge cap ${e.cap}`; }
        if (amt > 0n && e.min !== undefined && amt < e.min) {
          res.edges[e.id].status = 'below-min';
          step('min', id, 0n, 'min', `${e.id}: ${amt} is below the minimum ${e.min}, so nothing moves`, e.id);
          return;
        }
        if (amt === 0n) { step('edge', id, 0n, 'idle', `${e.id}: nothing left for this edge at tier ${e.tier}`, e.id); return; }
        remaining -= amt; out += amt;
        inflow.set(e.to, inflow.get(e.to) + amt);
        res.edges[e.id].amount = amt;
        res.edges[e.id].status = 'moved';
        step('edge', id, amt, e.mode, `${e.id}: ${why}, moved ${amt} to ${e.to}`, e.id);
      };
      for (const t of tiers) {
        const open = [];
        for (const e of list.filter((x) => x.tier === t)) {
          if (e.gate && accepted < e.gate.minInflow) {
            res.edges[e.id].status = 'gated';
            step('gate', id, 0n, 'gate', `${e.id}: closed, ${id} got ${accepted} but needs at least ${e.gate.minInflow}`, e.id);
          } else open.push(e);
        }
        for (const e of open.filter((x) => x.mode === 'fixed')) settle(e, min(e.amount, remaining), `fixed ${e.amount} at tier ${t}`);
        const pct = open.filter((x) => x.mode === 'percent');
        if (pct.length) {
          const base = remaining;
          const shares = largestRemainder(base, pct.map((e) => BigInt(e.bps)), 10000n, pct.map((e) => `${e.to}\u0000${e.id}`));
          pct.forEach((e, i) => settle(e, shares[i], `${e.bps / 100}% of ${base} at tier ${t}`));
        }
        const rem = open.filter((x) => x.mode === 'remainder');
        if (rem.length) {
          const pool = remaining;
          const n = BigInt(rem.length);
          const shares = largestRemainder(pool, rem.map(() => 1n), n, rem.map((e) => `${e.to}\u0000${e.id}`), pool);
          rem.forEach((e, i) => settle(e, shares[i], `equal share of the ${pool} left at tier ${t}`));
        }
      }
    }
    res.nodes[id] = { inflow: inn, accepted, excess, spilled, retained: remaining, out };
    if (node.type === 'sink') res.sinks[id] = remaining;
    else res.unallocated += remaining;
    res.unallocated += excess - spilled;
    if (remaining > 0n || node.type === 'sink') step('retain', id, remaining, node.type === 'sink' ? 'sink' : 'leftover', node.type === 'sink' ? `${id} keeps ${remaining}` : `${id} keeps ${remaining} that no rule moved`);
  }
  return res;
}
