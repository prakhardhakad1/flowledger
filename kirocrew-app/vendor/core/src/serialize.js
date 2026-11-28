import { FlowLedgerError } from './errors.js';
import { parseAmount } from './amount.js';

/** JSON.stringify that writes BigInt as decimal strings. */
export function stringify(value, space) {
  return JSON.stringify(value, (_k, v) => (typeof v === 'bigint' ? v.toString() : v), space);
}

/** Same as stringify, named for results. */
export const serializeResult = stringify;

/**
 * Read a graph from JSON text or an object. Amount fields (node amount/cap,
 * edge amount/cap/min, gate.minInflow) become BigInt. Does not mutate the input.
 * @param {string|object} src
 * @returns {import('./graph.js').Graph}
 */
export function parseGraph(src) {
  let g;
  try { g = typeof src === 'string' ? JSON.parse(src) : structuredClone(src); } catch (e) {
    throw new FlowLedgerError('BAD_JSON', `cannot read graph: ${e.message}`);
  }
  if (!g || !Array.isArray(g.nodes) || !Array.isArray(g.edges)) throw new FlowLedgerError('BAD_GRAPH', 'graph must be { nodes: [], edges: [] }');
  const conv = (o, key, where) => { if (o[key] !== undefined) o[key] = parseAmount(o[key], `${where}.${key}`); };
  g.nodes.forEach((n, i) => { conv(n, 'amount', `nodes[${i}]`); conv(n, 'cap', `nodes[${i}]`); });
  g.edges.forEach((e, i) => {
    conv(e, 'amount', `edges[${i}]`); conv(e, 'cap', `edges[${i}]`); conv(e, 'min', `edges[${i}]`);
    if (e.gate) conv(e.gate, 'minInflow', `edges[${i}].gate`);
  });
  return g;
}
