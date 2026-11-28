# Agent Meter: requirements

Agent Meter is a live budget governor for multi-agent AI systems (a conductor plus worker agents, like Kiro Crew). A run streams task events. Each tick the app asks `packages/core` (tag `core-v1`) to re-allocate the budget. A pool that hits its hard cap spills into a cheaper-model pool (the downgrade spillway) instead of failing. The app never edits the core.

Unit: **micro-credits** (BigInt). 1 credit = 1,000,000 micro-credits. Model prices are per 1M tokens.

## Users and stories
- U1. As an agent-platform owner, I set a run or monthly budget and see where it goes, pool by pool, while a simulated run streams.
- U2. As an operator, I want a pool that is full to downgrade to a cheaper model, not stop the run.
- U3. As a judge or manager, I want a before/after: the same run without the governor (overspend or hard stop) next to the governed run.
- U4. As an engineer, I edit the policy as a form or JSON, get exact errors, and export a routing policy plus a CSV of the run.
- U5. As a keyboard, screen-reader or colour-blind user, I can use every control and read every number as text.

## Requirements (EARS)

### Units and prices
- R1. THE app SHALL hold all money as BigInt micro-credits and SHALL state the unit in the UI.
- R2. THE app SHALL parse credit text exactly (at most 6 decimals, no float) and convert a price per 1M tokens to a task cost with integer math: `ceil(tokens * pricePerM / 1_000_000)` per direction.

### Policy and graph
- R3. A policy SHALL hold a budget, a reserve (basis points), model tiers with prices, and pools. A pool has a model, a share (bps), a priority tier, an optional hard cap and an optional spill pool.
- R4. THE app SHALL compile the policy into a core graph and validate it with the core. Core errors SHALL be shown with pool names.
- R5. Pools SHALL be served by priority tier (lower first). Unspent shares not claimed by any pool SHALL flow to the slack pool.

### Streaming run
- R6. GIVEN a seed, THE simulator SHALL produce the same task list and the same result every time.
- R7. ON every tick THE app SHALL call core `allocate` with the spend so far, and the governor SHALL decide from the core's per-pool headroom whether the task runs on its pool, downgrades to the spill pool, or is deferred.
- R8. THE run SHALL support play, pause, step forward, step back, reset, scrub, speed control and a seed input.
- R9. THE event log SHALL name each cap hit and downgrade ("Coder hit cap at task 37 -> downgraded to mini").

### Proof
- R10. ON every tick THE app SHALL check `sum(pools) + unallocated == budget` in BigInt and show the result. IF it fails, THE badge SHALL say so.

### Before and after
- R11. THE app SHALL replay the same task list without the governor (no caps, no reserve, hard stop at the budget) and show credits saved, overspend avoided, tasks completed and percent downgraded, with credits saved as the largest number.

### Editor, presets, export
- R12. THE editor SHALL offer a form and a JSON tab, validate live, and ship three presets: Solo dev with Kiro, Team of 5 agents, Cost-crunch month.
- R13. THE app SHALL export a JSON routing policy (model per pool, caps, spill order) by download and copy, and a CSV of the run (spreadsheet-formula-safe).
- R14. THE app SHALL store the policy in localStorage without BigInt.

### Look and access
- R15. Dark mission-control look and a light mode. Monospaced numbers. Works from 360px. Visible focus. Colour is never the only signal. `prefers-reduced-motion` removes animation but the stream still runs.
- R16. Zero dependencies, no CDN, relative paths, case-exact file names.
