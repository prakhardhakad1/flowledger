# FlowLedger Core: Requirements

The core is a lean, zero-dependency library that moves an amount of money (or budget) through a directed acyclic graph of rules and explains every step. Two apps use it.

## Glossary
- **Amount**: a non-negative `BigInt` in minor units. INR uses paise (1 rupee = 100). Token budgets use micro-credits (1 credit = 1,000,000). The core never uses floats for money.
- **Node**: a point in the graph. Type `source` (money enters), `bucket` (money passes through) or `sink` (money stops).
- **Edge**: a rule that moves money from one node to another.
- **Tier**: an integer priority on an edge. Lower tiers are filled first.
- **bps**: basis points, an integer 0..10000 (10000 = 100%).

## Requirements (EARS)

### R1 Units
1. The system shall represent every amount as a `BigInt` of minor units.
2. If an amount is a float, negative or not an integer string, then the system shall reject it with code `BAD_AMOUNT`.

### R2 Graph validation
1. The system shall reject a graph with duplicate node ids (`DUPLICATE_NODE`) or duplicate edge ids (`DUPLICATE_EDGE`).
2. If an edge or spill target names a missing node, then the system shall report `UNKNOWN_NODE`.
3. If the graph has a cycle (edges and spill links count), then the system shall report `CYCLE` and the error shall carry the cycle path, for example `a -> b -> c -> a`.
4. If a sink has an outgoing edge, a self loop exists, or percent edges of one node and tier sum above 10000 bps, then the system shall report `BAD_GRAPH`.
5. The system shall return all validation errors from `validateGraph` and shall throw the first one as a `FlowLedgerError` from `allocate`.

### R3 Allocation rules
1. When a node has inflow, the system shall serve its outgoing edges tier by tier, lowest tier first.
2. Within one tier, the system shall serve `fixed` edges first (in edge id order), then `percent` edges, then `remainder` edges.
3. A `fixed` edge shall move `min(amount, remaining)`.
4. A `percent` edge shall move its share of the amount remaining after the fixed edges of the same tier.
5. A `remainder` edge shall share what is left in its tier equally with the other remainder edges of that tier.
6. Where an edge has `cap`, the system shall never move more than `cap` over that edge. Unused amount stays in the node for later tiers.
7. Where an edge has `min`, if the computed amount is above zero but below `min`, then the system shall move zero over that edge.
8. Where an edge has `gate.minInflow`, the system shall use that edge only if the node inflow is greater than or equal to `minInflow`. At exactly `minInflow` the gate is open.
9. Where a node has `cap`, the system shall accept at most `cap`. The excess shall go to `spillTo` if set, otherwise it shall be reported as unallocated excess.
10. Spill chains (a spill target that is also capped) shall work to any depth.
11. A node keeps what its edges did not move (`retained`).

### R4 Rounding and determinism
1. The system shall split percent and remainder shares with the largest-remainder method.
2. If two shares have equal remainders, then the system shall give the extra minor unit to the edge whose `to` node id sorts first, then to the lowest edge id (plain string comparison, not locale).
3. The result, including the trace, shall not depend on the order of nodes or edges in the input.

### R5 Conservation
1. For any valid graph and any inputs, `sum(sink totals) + unallocated` shall equal the sum of source inputs exactly.
2. No amount shall be negative. No cap shall be exceeded.
3. With zero inflow, every amount shall be zero.

### R6 Explain trace
1. The system shall return an ordered trace. Each step names the node, the edge (if any), the rule, the amount and a plain-language reason.

### R7 Serialization and formatting
1. The system shall write BigInt as decimal strings in JSON and shall read them back with `parseGraph`.
2. The system shall format minor units with Indian lakh grouping (`12,34,567.89`) or western grouping, with any number of decimals.

### R8 Sankey layout
1. The system shall compute a layered longest-path layout as data: node rectangles and link paths.
2. The layout shall not need a DOM.
3. The SVG renderer shall give text alternatives (title, description, a table) and a colour-blind-safe palette.

### R9 Boundaries
1. The core shall have zero runtime dependencies and shall not import from `apps/*`.
