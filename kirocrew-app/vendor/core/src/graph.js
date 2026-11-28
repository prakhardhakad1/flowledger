import { FlowLedgerError, cmp } from './errors.js';
import { parseAmount } from './amount.js';

/**
 * @typedef {{id:string,label?:string,type:'source'|'bucket'|'sink',amount?:bigint,cap?:bigint,spillTo?:string}} Node
 * @typedef {{id?:string,from:string,to:string,mode:'fixed'|'percent'|'remainder',amount?:bigint,bps?:number,tier?:number,cap?:bigint,min?:bigint,gate?:{minInflow:bigint},label?:string}} Edge
 * @typedef {{nodes:Node[],edges:Edge[]}} Graph
 * @typedef {{code:string,message:string,path?:string,cycle?:string[]}} ValidationError
 */

const TYPES = ['source', 'bucket', 'sink'];
const MODES = ['fixed', 'percent', 'remainder'];

/**
 * Normalize and validate. Returns sorted copies with BigInt amounts and defaults filled.
 * @param {Graph} graph
 * @returns {{errors: ValidationError[], nodes: Node[], edges: Required<Pick<Edge,'id'|'from'|'to'|'mode'|'tier'>> & Edge[]}}
 */
export function compile(graph) {
  /** @type {ValidationError[]} */
  const errors = [];
  const err = (code, message, path, extra) => errors.push({ code, message, path, ...extra });
  const amt = (v, path) => {
    if (v === undefined) return undefined;
    try { return parseAmount(v, path); } catch (e) { err('BAD_AMOUNT', e.message, path); return undefined; }
  };
  const nodes = [];
  const edges = [];
  const ids = new Set();
  if (!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) {
    err('BAD_GRAPH', 'graph must be { nodes: [], edges: [] }', '');
    return { errors, nodes, edges };
  }
  graph.nodes.forEach((n, i) => {
    const p = `nodes[${i}]`;
    if (!n || typeof n.id !== 'string' || n.id === '') { err('BAD_GRAPH', `${p}: id must be a non-empty string`, p); return; }
    if (ids.has(n.id)) { err('DUPLICATE_NODE', `duplicate node id "${n.id}"`, p); return; }
    ids.add(n.id);
    if (!TYPES.includes(n.type)) err('BAD_GRAPH', `${p}: type must be source, bucket or sink`, p);
    nodes.push({ ...n, amount: amt(n.amount, `${p}.amount`), cap: amt(n.cap, `${p}.cap`) });
  });
  const eids = new Set();
  graph.edges.forEach((e, i) => {
    const p = `edges[${i}]`;
    if (!e || typeof e.from !== 'string' || typeof e.to !== 'string') { err('BAD_GRAPH', `${p}: from and to must be node ids`, p); return; }
    const id = e.id ?? `${e.from}>${e.to}`;
    if (eids.has(id)) { err('DUPLICATE_EDGE', `duplicate edge id "${id}" (give parallel edges explicit ids)`, p); return; }
    eids.add(id);
    if (!MODES.includes(e.mode)) err('BAD_GRAPH', `${p}: mode must be fixed, percent or remainder`, p);
    const tier = e.tier ?? 0;
    if (!Number.isSafeInteger(tier)) err('BAD_GRAPH', `${p}: tier must be an integer`, p);
    const out = { ...e, id, tier, amount: amt(e.amount, `${p}.amount`), cap: amt(e.cap, `${p}.cap`), min: amt(e.min, `${p}.min`) };
    if (e.mode === 'fixed' && out.amount === undefined) err('BAD_GRAPH', `${p}: fixed edge needs amount`, p);
    if (e.mode === 'percent' && !(Number.isInteger(e.bps) && e.bps >= 0 && e.bps <= 10000)) err('BAD_GRAPH', `${p}: percent edge needs integer bps 0..10000`, p);
    if (e.gate !== undefined) out.gate = { minInflow: amt(e.gate?.minInflow, `${p}.gate.minInflow`) ?? 0n };
    if (out.cap !== undefined && out.min !== undefined && out.cap < out.min) err('BAD_GRAPH', `${p}: cap is below min`, p);
    edges.push(out);
  });
  const byId = new Map(nodes.map((n) => [n.id, n]));
  for (const n of nodes) {
    if (n.spillTo !== undefined) {
      if (!byId.has(n.spillTo)) err('UNKNOWN_NODE', `node "${n.id}": spillTo "${n.spillTo}" does not exist`, n.id);
      else if (n.spillTo === n.id) err('BAD_GRAPH', `node "${n.id}" spills to itself`, n.id);
      else if (n.cap === undefined) err('BAD_GRAPH', `node "${n.id}": spillTo needs cap`, n.id);
      else if (byId.get(n.spillTo).type === 'source') err('BAD_GRAPH', `node "${n.id}": cannot spill into a source`, n.id);
    }
  }
  const pct = new Map();
  for (const e of edges) {
    const a = byId.get(e.from), b = byId.get(e.to);
    if (!a) err('UNKNOWN_NODE', `edge "${e.id}": from "${e.from}" does not exist`, e.id);
    if (!b) err('UNKNOWN_NODE', `edge "${e.id}": to "${e.to}" does not exist`, e.id);
    if (e.from === e.to) err('BAD_GRAPH', `edge "${e.id}" is a self loop`, e.id);
    if (a && a.type === 'sink') err('BAD_GRAPH', `edge "${e.id}": sink "${a.id}" cannot have outgoing edges`, e.id);
    if (b && b.type === 'source') err('BAD_GRAPH', `edge "${e.id}": source "${b.id}" cannot receive money`, e.id);
    if (e.mode === 'percent' && Number.isInteger(e.bps)) {
      const k = `${e.from}\u0000${e.tier}`;
      pct.set(k, (pct.get(k) ?? 0) + e.bps);
    }
  }
  for (const [k, sum] of pct) if (sum > 10000) {
    const [from, tier] = k.split('\u0000');
    err('BAD_GRAPH', `node "${from}" tier ${tier}: percent edges sum to ${sum} bps (max 10000)`, from);
  }
  nodes.sort((x, y) => cmp(x.id, y.id));
  edges.sort((x, y) => cmp(x.id, y.id));
  if (!errors.length) {
    const cyc = findCycle(nodes, edges);
    if (cyc) err('CYCLE', `cycle: ${cyc.join(' -> ')}`, cyc[0], { cycle: cyc });
  }
  return { errors, nodes, edges };
}

/** Dependency list: node id -> sorted ids it sends to (edges and spill links). */
function successors(nodes, edges) {
  const m = new Map(nodes.map((n) => [n.id, new Set()]));
  for (const e of edges) m.get(e.from)?.add(e.to);
  for (const n of nodes) if (n.spillTo !== undefined) m.get(n.id)?.add(n.spillTo);
  return m;
}

/** @returns {string[]|null} cycle as [a,b,c,a], rotated so the smallest id is first */
function findCycle(nodes, edges) {
  const succ = successors(nodes, edges);
  const state = new Map(); // 1 = on stack, 2 = done
  const stack = [];
  let found = null;
  const visit = (u) => {
    state.set(u, 1); stack.push(u);
    for (const v of [...succ.get(u)].sort(cmp)) {
      if (found) return;
      if (state.get(v) === 1) {
        const c = stack.slice(stack.indexOf(v));
        const r = c.indexOf([...c].sort(cmp)[0]);
        const rot = [...c.slice(r), ...c.slice(0, r)];
        found = [...rot, rot[0]];
        return;
      }
      if (!state.get(v)) visit(v);
    }
    stack.pop(); state.set(u, 2);
  };
  for (const n of nodes) { if (!state.get(n.id) && !found) visit(n.id); }
  return found;
}

/**
 * @param {Graph} graph
 * @returns {{ok:boolean, errors:ValidationError[]}}
 */
export function validateGraph(graph) {
  const { errors } = compile(graph);
  return { ok: errors.length === 0, errors };
}

/** Throws FlowLedgerError for the first problem. @param {Graph} graph */
export function assertValidGraph(graph) {
  const { errors } = compile(graph);
  if (errors.length) {
    const e = errors[0];
    throw new FlowLedgerError(e.code, e.message, { path: e.path, cycle: e.cycle });
  }
}

/** Topological order, smallest id first among ready nodes. @param {Graph} graph @returns {string[]} */
export function topoOrder(graph) {
  const { errors, nodes, edges } = compile(graph);
  if (errors.length) { const e = errors[0]; throw new FlowLedgerError(e.code, e.message, { path: e.path, cycle: e.cycle }); }
  return topoFrom(nodes, edges);
}

export function topoFrom(nodes, edges) {
  const succ = successors(nodes, edges);
  const indeg = new Map(nodes.map((n) => [n.id, 0]));
  for (const s of succ.values()) for (const v of s) indeg.set(v, indeg.get(v) + 1);
  const ready = nodes.map((n) => n.id).filter((id) => indeg.get(id) === 0).sort(cmp);
  const out = [];
  while (ready.length) {
    const u = ready.shift();
    out.push(u);
    for (const v of succ.get(u)) {
      indeg.set(v, indeg.get(v) - 1);
      if (indeg.get(v) === 0) { ready.push(v); ready.sort(cmp); }
    }
  }
  return out;
}
