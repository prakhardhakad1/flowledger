# FlowLedger Core: Design

Plain browser ES modules, JSDoc types, no bundler. Folder: `packages/core/src`.

## Data model
```js
Graph = { nodes: Node[], edges: Edge[] }
Node  = { id, label?, type: 'source'|'bucket'|'sink', amount?: Amount /* source default input */,
          cap?: Amount, spillTo?: nodeId }
Edge  = { id?, from, to, mode: 'fixed'|'percent'|'remainder',
          amount?: Amount /* fixed */, bps?: int /* percent */,
          tier?: int /* default 0 */, cap?: Amount, min?: Amount,
          gate?: { minInflow: Amount }, label? }
```
Edge id default is `from>to`. Two edges with the same default id need explicit ids.
In JSON, amounts are decimal strings. `parseGraph` turns them into BigInt.

## Public API (exact signatures)
```
allocate(graph, inputs?: Record<sourceId, bigint>) -> Result
validateGraph(graph) -> { ok: boolean, errors: ValidationError[] }
assertValidGraph(graph) -> void            // throws FlowLedgerError
parseGraph(jsonStringOrObject) -> Graph    // strings -> BigInt, validates amounts
stringify(value, space?) -> string         // BigInt -> string
serializeResult(result, space?) -> string
parseAmount(value) -> bigint               // throws BAD_AMOUNT
largestRemainder(base, weights, denom, keys, total?) -> bigint[]
formatAmount(minor, opts?) -> string       // { decimals=2, grouping='indian'|'western', symbol='', sep=',', dot='.' }
formatINR(paise) -> string                 // "₹12,34,567.89"
formatCredits(micro) -> string             // "1,234.500000"
topoOrder(graph) -> string[]
layoutSankey(graph, result, opts?) -> Layout
renderSankeySvg(layout, opts?) -> string   // ui/sankey-svg.js
renderSankeyTable(layout, opts?) -> string // HTML table, text alternative
class FlowLedgerError extends Error { code, details, cycle? }
```

### Result
```js
Result = {
  inputs: Record<id, bigint>,
  nodes:  Record<id, { inflow, accepted, excess, spilled, retained, out }>,
  edges:  Record<edgeId, { from, to, amount, status: 'moved'|'gated'|'below-min'|'idle' }>,
  sinks:  Record<id, bigint>,       // retained at sink nodes
  unallocated: bigint,              // retained at non-sinks + unspilled excess
  total: bigint,                    // sum of inputs
  trace: TraceStep[]
}
TraceStep = { n, kind, node, edge?, amount, rule, why }
// kind: 'input'|'spill-in'|'cap'|'spill'|'gate'|'min'|'edge'|'retain'
```

## Allocation algorithm
1. Validate. Compute `topoOrder` (Kahn, smallest id first). Edges and `spillTo` are dependencies.
2. Inflow of each node = source input + edge amounts into it + spill into it.
3. At each node in order: apply the node cap (excess goes to `spillTo` or is unallocated).
4. A sink keeps everything accepted. Gates compare against the accepted inflow (after the node cap).. Other nodes serve tiers:
   - fixed: `min(amount, cap, remaining)`.
   - percent: `base` = remaining after fixed. Exact share = `base*bps/10000`. Target total = `floor(base*sumBps/10000)`. Floors are given first, then the rest by largest remainder.
   - remainder: split `remaining` with weights all 1.
   - Each edge: clamp to `cap`, apply `min`, apply gate first.
5. `retained = accepted - sum(out)`.

### Largest-remainder tie-break
`largestRemainder(total, weights, denom, keys)`: floor_i = `total_i_base*w_i/denom`. Leftover units = `total - sum(floor)`. Sort edges by remainder desc, then key asc (key = `toNodeId + "\u0000" + edgeId`). The first `leftover` edges get +1. Plain `<` string comparison.

## Sankey layout
Layers by longest path from nodes with no flowing in-links. Node value = max(inflow, outflow). Vertical scale = smallest ratio over layers of `(H - pad*(n-1)) / sum(values)`. Ordering inside a layer: initial id order, then two barycenter sweeps. Links are cubic Béziers. Link width = value * scale. Unallocated amounts become a virtual node `__unallocated`. Numbers are used for pixels only, never for money.

## Files
`errors.js`, `amount.js` (parse, format), `graph.js` (validate, topo), `lrm.js`, `allocate.js`, `serialize.js`, `sankey.js`, `ui/sankey-svg.js`, `index.js`.

## Testing
Unit tests per file. Property tests with a seeded PRNG (mulberry32). The seed is printed on failure. See `.kiro/steering/testing.md`.
