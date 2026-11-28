# @flowledger/core

Exact, explainable money flows. Zero dependencies. Plain ES modules with JSDoc types. Runs in the browser and in Node 20+.

All amounts are `BigInt` **minor units**: paise for INR, micro-credits (1 credit = 1,000,000) for token budgets. Never floats.

```js
import { parseGraph, allocate, formatINR } from './packages/core/src/index.js';

const graph = parseGraph(await (await fetch('./examples/freelancer.json')).text());
const result = allocate(graph);                 // or allocate(graph, { income: 20000000n })
console.log(formatINR(result.sinks.tax));       // "₹22,500.00"
for (const step of result.trace) console.log(step.n, step.why);
```

## Graph

```js
{ nodes: [{ id, label?, type: 'source'|'bucket'|'sink', amount? /*source default*/, cap?, spillTo? }],
  edges: [{ id?, from, to, mode: 'fixed'|'percent'|'remainder',
            amount?, bps?, tier? = 0, cap?, min?, gate?: { minInflow }, label? }] }
```

- `source`: money enters. `bucket`: money passes through, leftovers stay. `sink`: money stops.
- Edges are served by `tier` (low first). In a tier: `fixed`, then `percent` (of what is left after fixed), then `remainder` (equal share of what is left).
- `bps` is basis points (10000 = 100%). Percent edges of one node and tier must sum to at most 10000.
- Edge `cap`: most that moves over it. Edge `min`: if the amount is above 0 but below `min`, nothing moves.
- Edge `gate.minInflow`: edge works only if the node's accepted inflow is `>=` this (exactly equal is open).
- Node `cap`: most it accepts. The excess goes to `spillTo` (needs `cap`), else it is reported as unallocated.
- Rounding: largest remainder. Ties go to the edge whose `to` id sorts first, then edge id. Output never depends on input order.
- Edge id defaults to `from>to`. Give parallel edges explicit ids.
- In JSON, amounts are decimal strings (`"2500000"`). `parseGraph` turns them into BigInt.

## API

| Function | Does |
|---|---|
| `allocate(graph, inputs?)` | Run the graph. `inputs`: `{ sourceId: bigint }`. Returns a `Result`. Throws `FlowLedgerError`. |
| `validateGraph(graph)` | `{ ok, errors: [{ code, message, path?, cycle? }] }` |
| `assertValidGraph(graph)` | Throws the first error. |
| `topoOrder(graph)` | Node ids in processing order. |
| `parseGraph(textOrObject)` | JSON text or object to a graph with BigInt. Does not mutate. |
| `stringify(value, space?)` | `JSON.stringify` that writes BigInt as strings. |
| `serializeResult(result, space?)` | Same, for results. |
| `parseAmount(v)` | bigint, safe integer or digit string to bigint. Throws `BAD_AMOUNT`. |
| `largestRemainder(base, weights, denom, keys, total?)` | The rounding primitive. |
| `formatAmount(minor, { decimals=2, grouping='western'|'indian', symbol, sep, dot })` | Format minor units. |
| `formatINR(paise)` | `₹12,34,567.89` |
| `formatCredits(micro)` | `1,234.500000` |
| `layoutSankey(graph, result, { width, height, nodeWidth, nodePad, margin })` | Layered longest-path layout as data. |
| `renderSankeySvg(layout, { title, desc, format, palette })` | SVG string. Colour-blind-safe palette, `<title>`/`<desc>`, focusable nodes, dashed overflow links. |
| `renderSankeyTable(layout, { caption, format })` | HTML table of the same flows (text alternative). |
| `FlowLedgerError` | `.code`, `.details`, `.cycle` |

Error codes: `BAD_AMOUNT`, `BAD_GRAPH`, `BAD_JSON`, `BAD_INPUT`, `DUPLICATE_NODE`, `DUPLICATE_EDGE`, `UNKNOWN_NODE`, `CYCLE` (message: `cycle: a -> b -> a`, and `error.cycle = ['a','b','a']`).

### Result

```js
{ inputs, total,
  nodes:  { [id]: { inflow, accepted, excess, spilled, retained, out } },
  edges:  { [edgeId]: { from, to, amount, status: 'moved'|'gated'|'below-min'|'idle' } },
  sinks:  { [sinkId]: bigint },
  unallocated,                       // retained at non-sinks + excess with nowhere to go
  trace: [{ n, kind, node, edge?, amount, rule, why }] }
```

Always: `sum(sinks) + unallocated === total`.

### Layout

`layoutSankey` returns `{ width, height, nodeWidth, layers, nodes, links, hidden }`.
`nodes[i] = { id, label, type, layer, x, y, w, h, value }`. `links[i] = { id, from, to, value, kind: 'edge'|'spill'|'unallocated', width, path }` where `path` is an SVG cubic Bézier. Money left over is drawn into a virtual node `__unallocated`. Nodes with no flow are listed in `hidden`. `value` stays BigInt. Only pixels use `Number`.

## Examples

`examples/freelancer.json` (INR, a one-shot waterfall with a spillway and a gate) and `examples/agent-budget.json` (micro-credits, premium model cap spills to a cheap model, gated eval runs).

## Tests

```
npm test                       # one `node --test` process per file
SEED=123 node --test packages/core/test/properties.test.js   # reproduce a failure
```

Property tests use a seeded PRNG. A failure prints its seed.
