# Budget Guard (Kiro Crew app): requirements

Goal: let a Kiro Crew user set a credit budget as a FlowLedger graph, see exactly where each credit is allowed to go, and have the Kiro agent check spend against it. Honest scope: it does not meter Kiro Crew credits by itself and does not block a run. The user (or the agent) enters spend; the guard computes headroom with exact integer math.

1. THE app SHALL ship an `app.json` using the fields of the shipped Kiro Crew app manifests: `name`, `version`, `displayName`, `description`, `author`, `tags`, `defaultEnabled:false`, `platform`, `permissions`, `ui.pages`, `skills`, `agents`, `mcpServers`.
2. THE app SHALL bring the FlowLedger MCP server as its own `mcpServers` entry, running from files inside the app directory, so install by directory copy works.
3. THE app SHALL carry a vendored copy of `packages/core/src` and `packages/mcp-server/src`. A test SHALL fail when the vendored files differ from the sources.
4. THE app SHALL ship a default policy file: a FlowLedger graph in micro-credits (1 credit = 1,000,000).
5. THE page `ui/guard.html` SHALL render standalone in a browser over HTTP: edit policy JSON, allocate with the core, show the Sankey and a pool table, show the conservation proof, and take spent amounts per pool to show remaining, percent used and status (ok, warn at 80%, over).
6. THE MCP server SHALL offer `flowledger_headroom(graph, inputs?, spent)` returning per-sink allocated, spent, remaining, usedBps, status. Unknown pool ids in `spent` SHALL be an error.
7. THE app SHALL ship a skill (`skills/budget-guard/SKILL.md`) and an agent (`agents/budget-guard.json`) telling Kiro to call the headroom tool before large work and to stop and report when a pool is over.
8. THE README SHALL state what is tested and what is not: the manifest was checked by reading shipped manifests; the federated page entry and the install were not run in Kiro Crew.
9. THE page SHALL be keyboard usable, readable at 360px, and work without network.
