// Tool definitions. Only the frozen core is imported, by relative path.
import { headroom } from './headroom.js';
import { parseAmount, parseGraph, allocate, validateGraph, stringify, formatAmount, FlowLedgerError } from '../../core/src/index.js';

const graphProp = { description: 'FlowLedger graph as an object (or a JSON string). Amounts are decimal strings.', oneOf: [{ type: 'object' }, { type: 'string' }] };
const inputsProp = { type: 'object', description: 'Map of source node id to amount (decimal string). Omit to use each source node amount.', additionalProperties: { type: ['string', 'integer'] } };
const decProp = { type: 'integer', minimum: 0, maximum: 12, description: 'Decimals for display in plain text (default 2).' };

function need(args, key) {
  if (args[key] === undefined || args[key] === null) throw new FlowLedgerError('BAD_INPUT', `Missing argument: ${key}`);
  return args[key];
}
function run(graphArg, inputs) {
  const graph = parseGraph(graphArg);
  if (inputs !== undefined && (inputs === null || typeof inputs !== 'object' || Array.isArray(inputs))) {
    throw new FlowLedgerError('BAD_INPUT', 'inputs must be an object of source id to amount');
  }
  return { graph, result: allocate(graph, inputs ?? undefined) };
}
function dec(args) {
  const d = args.decimals === undefined ? 2 : args.decimals;
  if (!Number.isInteger(d) || d < 0 || d > 12) throw new FlowLedgerError('BAD_INPUT', 'decimals must be an integer from 0 to 12');
  return d;
}
const label = (graph, id) => (graph.nodes.find((n) => n.id === id)?.label ?? id);

function validate(args) {
  let graph;
  try { graph = parseGraph(need(args, 'graph')); } catch (e) {
    if (e instanceof FlowLedgerError) return stringify({ ok: false, errors: [{ code: e.code, message: e.message }] }, 2);
    throw e;
  }
  return stringify(validateGraph(graph), 2);
}

function allocateTool(args) {
  const { result } = run(need(args, 'graph'), args.inputs);
  return stringify(result, 2);
}

function explain(args) {
  const d = dec(args);
  const { graph, result } = run(need(args, 'graph'), args.inputs);
  const f = (v) => formatAmount(BigInt(v), { decimals: d });
  const lines = result.trace.map((t) => `${t.n}. ${label(graph, t.node)}: ${t.why} [${t.kind}, ${t.rule}, ${f(t.amount)}]`);
  lines.push('', `Total: ${f(result.total)}`);
  for (const [id, v] of Object.entries(result.sinks).sort(([a], [b]) => (a < b ? -1 : 1))) lines.push(`- ${label(graph, id)} receives ${f(v)}`);
  lines.push(`- Unallocated: ${f(result.unallocated)}`);
  return lines.join('\n');
}

function diff(args) {
  const a = run(need(args, 'graphA'), args.inputs).result;
  const b = run(need(args, 'graphB'), args.inputs).result;
  const ids = [...new Set([...Object.keys(a.sinks), ...Object.keys(b.sinks)])].sort();
  const sinks = ids.map((id) => {
    const x = BigInt(a.sinks[id] ?? 0), y = BigInt(b.sinks[id] ?? 0);
    return { sink: id, a: x, b: y, change: y - x, presentIn: `${id in a.sinks ? 'A' : ''}${id in b.sinks ? 'B' : ''}` };
  });
  return stringify({
    totalA: a.total, totalB: b.total,
    sinks,
    unallocated: { a: a.unallocated, b: b.unallocated, change: BigInt(b.unallocated) - BigInt(a.unallocated) },
    changedSinks: sinks.filter((s) => s.change !== 0n).map((s) => s.sink),
  }, 2);
}

function prove(args) {
  const { graph, result } = run(need(args, 'graph'), args.inputs);
  const sinkSum = Object.values(result.sinks).reduce((s, v) => s + BigInt(v), 0n);
  const total = BigInt(result.total);
  const unalloc = BigInt(result.unallocated);
  const problems = [];
  for (const n of graph.nodes) {
    const r = result.nodes[n.id];
    if (!r) continue;
    const inflow = BigInt(r.inflow), acc = BigInt(r.accepted), exc = BigInt(r.excess), out = BigInt(r.out), ret = BigInt(r.retained);
    if (inflow !== acc + exc) problems.push(`${n.id}: inflow ${inflow} != accepted ${acc} + excess ${exc}`);
    if (acc !== out + ret) problems.push(`${n.id}: accepted ${acc} != out ${out} + retained ${ret}`);
  }
  return stringify({
    holds: sinkSum + unalloc === total && problems.length === 0,
    equation: `${sinkSum} (sinks) + ${unalloc} (unallocated) = ${sinkSum + unalloc}; total = ${total}`,
    sinkSum, unallocated: unalloc, total,
    nodeChecks: graph.nodes.length, nodeProblems: problems,
  }, 2);
}

function headroomTool(args) {
  const { result } = run(need(args, 'graph'), args.inputs);
  const spentArg = need(args, 'spent');
  if (typeof spentArg !== 'object' || Array.isArray(spentArg)) throw new FlowLedgerError('BAD_INPUT', 'spent must be an object of sink id to amount');
  const spent = {};
  for (const [k, v] of Object.entries(spentArg)) spent[k] = parseAmount(v, `spent.${k}`);
  const h = headroom(result.sinks, spent);
  if (h.unknown.length) throw new FlowLedgerError('BAD_INPUT', `spent names unknown sinks: ${h.unknown.join(', ')}`);
  return stringify({ total: result.total, unallocated: result.unallocated, sinks: h.sinks, overSinks: h.sinks.filter((s) => s.status === 'over').map((s) => s.sink) }, 2);
}

export const tools = [
  { name: 'flowledger_validate', description: 'Check a FlowLedger graph. Returns {ok, errors:[{code,message}]}. Does not allocate.',
    inputSchema: { type: 'object', properties: { graph: graphProp }, required: ['graph'] }, run: validate },
  { name: 'flowledger_allocate', description: 'Allocate source amounts through the graph with exact integer math. Returns the full result (nodes, edges, sinks, unallocated, trace). Amounts are decimal strings.',
    inputSchema: { type: 'object', properties: { graph: graphProp, inputs: inputsProp }, required: ['graph'] }, run: allocateTool },
  { name: 'flowledger_explain', description: 'Explain an allocation in plain English: one numbered line per step, then each sink total.',
    inputSchema: { type: 'object', properties: { graph: graphProp, inputs: inputsProp, decimals: decProp }, required: ['graph'] }, run: explain },
  { name: 'flowledger_diff', description: 'Allocate graph A and graph B with the same inputs and report the change per sink.',
    inputSchema: { type: 'object', properties: { graphA: graphProp, graphB: graphProp, inputs: inputsProp }, required: ['graphA', 'graphB'] }, run: diff },
  { name: 'flowledger_prove', description: 'Prove conservation: sum(sinks) + unallocated == total, plus a per-node check (inflow = accepted + excess, accepted = out + retained).',
    inputSchema: { type: 'object', properties: { graph: graphProp, inputs: inputsProp }, required: ['graph'] }, run: prove },
  { name: 'flowledger_headroom', description: 'Budget guard: allocate the graph, then compare spent per sink with what the graph allows. Returns allocated, spent, remaining, usedBps and status (ok, warn at 80%, over) per sink. Errors on unknown sink ids.',
    inputSchema: { type: 'object', properties: { graph: graphProp, inputs: inputsProp, spent: { type: 'object', description: 'Map of sink id to amount spent so far (decimal string).', additionalProperties: { type: ['string', 'integer'] } } }, required: ['graph', 'spent'] }, run: headroomTool },
];

