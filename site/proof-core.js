// The property checks. Runs in a Web Worker (proof-worker.js) or on the main thread as a fallback.
import { allocate, validateGraph, serializeResult } from '../packages/core/src/index.js';
import { makeRng, randomGraph, shuffledGraph, inputsFor, ringGraph } from './gen.js';

export const INVARIANTS = [
  { id: 'valid', name: 'Generated graphs are valid', note: 'validateGraph finds no errors' },
  { id: 'conserve', name: 'Conservation', note: 'sum(sinks) + unallocated = total, exactly' },
  { id: 'nodes', name: 'Per-node accounting', note: 'inflow = accepted + excess, no negative amounts' },
  { id: 'limits', name: 'Caps, minimums and gates respected', note: 'no edge or node exceeds its limit' },
  { id: 'order', name: 'Order independence', note: 'shuffled nodes and edges give an identical result and trace' },
  { id: 'determ', name: 'Determinism', note: 'running twice gives byte-identical output' },
  { id: 'cycle', name: 'Cycles always rejected', note: 'with a real cycle path in the error' },
];

const sum = (xs) => xs.reduce((a, b) => a + b, 0n);
const ser = (r) => serializeResult(r);

/** Returns the ids of invariants this graph breaks. `tamper` adds 1 to a sink first (fail injection). */
export function checkGraph(rng, tamper = false) {
  const bad = [];
  const g = randomGraph(rng);
  if (!validateGraph(g).ok) bad.push('valid');
  const inp = inputsFor(g, rng);
  const r = allocate(g, inp);
  if (tamper) { const k = Object.keys(r.sinks)[0]; if (k !== undefined) r.sinks[k] += 1n; }
  if (sum(Object.values(r.sinks)) + r.unallocated !== sum(Object.values(inp)) || r.total !== sum(Object.values(inp))) bad.push('conserve');
  // nodes
  const into = new Map(g.nodes.map((n) => [n.id, r.inputs[n.id] ?? 0n]));
  let okNodes = true;
  for (const e of Object.values(r.edges)) { if (e.amount < 0n) okNodes = false; into.set(e.to, into.get(e.to) + e.amount); }
  for (const n of g.nodes) if (n.spillTo) into.set(n.spillTo, into.get(n.spillTo) + r.nodes[n.id].spilled);
  for (const n of g.nodes) {
    const x = r.nodes[n.id];
    if (x.inflow !== into.get(n.id) || x.accepted + x.excess !== x.inflow || x.retained !== x.accepted - x.out) okNodes = false;
    for (const v of Object.values(x)) if (v < 0n) okNodes = false;
  }
  if (!okNodes || r.unallocated < 0n) bad.push('nodes');
  // limits
  let okLim = true;
  for (const n of g.nodes) if (n.cap !== undefined && r.nodes[n.id].accepted > n.cap) okLim = false;
  for (const e of g.edges) {
    const x = r.edges[e.id];
    if (e.cap !== undefined && x.amount > e.cap) okLim = false;
    if (e.min !== undefined && x.amount !== 0n && x.amount < e.min) okLim = false;
    if (e.gate && r.nodes[e.from].accepted < e.gate.minInflow && x.amount !== 0n) okLim = false;
    if (e.mode === 'fixed' && x.amount > e.amount) okLim = false;
  }
  if (!okLim) bad.push('limits');
  // order and determinism
  const base = ser(allocate(g, inp));
  if (ser(allocate(shuffledGraph(rng, g), inp)) !== base || ser(allocate(shuffledGraph(rng, g), inp)) !== base) bad.push('order');
  if (ser(allocate(g, inp)) !== base) bad.push('determ');
  // cycles
  const { graph: rg, edges } = ringGraph(rng);
  const v = validateGraph(rg);
  const c = v.errors.find((x) => x.code === 'CYCLE')?.cycle;
  let okCyc = !v.ok && Array.isArray(c) && c[0] === c.at(-1);
  if (okCyc) for (let i = 0; i + 1 < c.length; i++) if (!edges.some((e) => e.from === c[i] && e.to === c[i + 1])) okCyc = false;
  if (!okCyc) bad.push('cycle');
  return bad;
}

/**
 * @param {{seed:number,total:number,inject:boolean,batch?:number}} o
 * @param {(p:object)=>void} onProgress
 * @param {()=>boolean} stopped
 */
export async function runProof({ seed, total, inject, batch = 400 }, onProgress, stopped = () => false) {
  const counts = Object.fromEntries(INVARIANTS.map((i) => [i.id, { pass: 0, fail: 0 }]));
  const failures = [];
  let injected = 0, caught = 0, escaped = 0, done = 0;
  const t0 = performance.now();
  while (done < total && !stopped()) {
    const end = Math.min(total, done + batch);
    for (; done < end; done++) {
      const s = (seed + done) >>> 0;
      const tamper = inject && done > 0 && done % 250 === 0;
      const bad = checkGraph(makeRng(s), tamper);
      if (tamper) { injected++; if (bad.includes('conserve')) caught++; else escaped++; }
      for (const i of INVARIANTS) {
        if (tamper && i.id === 'conserve') continue; // counted as caught/escaped instead
        if (bad.includes(i.id)) { counts[i.id].fail++; if (failures.length < 5) failures.push({ invariant: i.id, seed: s, index: done }); } else counts[i.id].pass++;
      }
    }
    onProgress({ done, total, counts, failures, injected, caught, escaped, ms: performance.now() - t0, finished: done >= total });
    await new Promise((r) => setTimeout(r, 0));
  }
  return { done, counts, failures, injected, caught, escaped };
}
