# MCP server: design

- `packages/mcp-server/src/rpc.js`: line reader + JSON-RPC dispatch (`createServer(handlers) -> handleLine(line) -> response|null`). Pure, testable without a process.
- `packages/mcp-server/src/tools.js`: the five tool definitions (`name`, `description`, `inputSchema`, `run(args)`), using only `packages/core/src/index.js`.
- `packages/mcp-server/src/server.js`: wires stdin lines to rpc, writes responses to stdout. Stdin end exits 0.
- Protocol version: reply with the client's requested version if it is one of `2024-11-05`, `2025-03-26`, `2025-06-18`; otherwise `2025-06-18`.
- Tool result: `content: [{type:'text', text}]` where text is JSON from core `stringify` (or prose for explain). Also `structuredContent` is NOT used, so BigInt never meets plain JSON.
- Inputs: `graph` is an object or a JSON string; `inputs` maps source id to decimal string. Both go through core `parseGraph` and `allocate`.
- Explain wording: one line per trace entry: `N. <node>: <why> (amount, rule)`, then totals. Amounts formatted with core `formatAmount` with 2 decimals unless `decimals` is given.
- Diff: allocate both, union of sink ids, sorted by id.
- Prove: recompute from result.sinks and result.unallocated with BigInt, compare with result.total.
- Errors: `FlowLedgerError` becomes `isError` text `CODE: message`.

Tests (`node --test`, spawn the real server): initialize, list, each tool, error cases, notifications, bad JSON, unknown method, BigInt above 2^53, split read of one message across chunks.
