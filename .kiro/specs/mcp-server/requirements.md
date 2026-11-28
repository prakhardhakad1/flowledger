# MCP server: requirements

Goal: let Kiro (IDE, CLI, Kiro Crew) call the FlowLedger core as tools, so an agent can check and explain money flows without guessing arithmetic.

1. WHEN a client sends `initialize`, THE server SHALL answer with protocol version, `capabilities.tools`, and `serverInfo`. It SHALL accept `notifications/initialized` with no reply.
2. THE server SHALL speak JSON-RPC 2.0 over stdio, one JSON message per line. It SHALL write only protocol messages to stdout and diagnostics to stderr.
3. WHEN `tools/list` arrives, THE server SHALL return six tools with JSON Schema inputs: `flowledger_validate`, `flowledger_allocate`, `flowledger_explain`, `flowledger_diff`, `flowledger_prove`, `flowledger_headroom` (added for the Budget Guard app, see kirocrew-app spec R6).
4. WHEN `tools/call` has bad arguments or a graph the core rejects, THE server SHALL return a normal result with `isError: true` and the core error code and message. It SHALL NOT crash.
5. WHEN a request is unknown, THE server SHALL return JSON-RPC error -32601. Bad JSON gives -32700. A bad request shape gives -32600. `ping` answers `{}`.
6. Amounts SHALL cross the wire as decimal strings. THE server SHALL never emit a JSON number for an amount and never lose BigInt precision.
7. `flowledger_explain` SHALL return plain English, one numbered line per core trace step.
8. `flowledger_diff` SHALL return, per sink, the amount in A, the amount in B and the signed change, plus the unallocated change.
9. `flowledger_prove` SHALL return the sum of sink amounts, unallocated, total, and `holds` for `sum(sinks)+unallocated == total`. It SHALL also recompute per-node conservation (inflow == out + retained + excess handling as the core reports).
10. THE server SHALL have zero dependencies and import the core only by relative path. It SHALL NOT change the core.
11. A line longer than 5 MB SHALL be refused with -32600 (bounded memory).

