# FlowLedger MCP server

A zero-dependency Model Context Protocol server for FlowLedger. It speaks JSON-RPC 2.0 over stdio (one JSON message per line) and imports the frozen core by relative path. Plain Node 20+, no npm install.

## Run

```
node packages/mcp-server/src/server.js
```

Kiro picks it up from `.kiro/settings/mcp.json`. The read-only `flow-auditor` agent (`.kiro/agents/flow-auditor.json`) uses it.

## Tools

| Tool | Arguments | Returns |
|---|---|---|
| `flowledger_validate` | `graph` | `{ok, errors:[{code,message}]}` |
| `flowledger_allocate` | `graph`, `inputs?` | full core result (nodes, edges, sinks, unallocated, trace) |
| `flowledger_explain` | `graph`, `inputs?`, `decimals?` | numbered plain-English trace + sink totals |
| `flowledger_diff` | `graphA`, `graphB`, `inputs?` | per-sink `a`, `b`, `change`, plus unallocated change |
| `flowledger_prove` | `graph`, `inputs?` | `holds`, the equation `sum(sinks)+unallocated=total`, per-node checks |
| `flowledger_headroom` | `graph`, `inputs?`, `spent` | per sink allocated, spent, remaining, usedBps, status (ok, warn at 80%, over) |

`graph` is an object or a JSON string. Amounts are decimal strings (BigInt never becomes a JSON number). `inputs` maps a source id to an amount and overrides the node amount.

Errors from the core (`BAD_AMOUNT`, `CYCLE`, ...) come back as a normal tool result with `isError: true` and text `CODE: message`. Protocol errors use JSON-RPC codes -32700, -32600, -32601, -32602.

## Test

```
node --test packages/mcp-server/test/mcp.test.js
```

The tests spawn the real server and talk over stdio (10 tests).

## Limits

- Tools only. No resources, prompts or sampling.
- Lines over 5 MB are refused.
- Display amounts in `flowledger_explain` use western grouping and 2 decimals by default.

