---
name: budget-guard
description: Check planned agent work against a FlowLedger credit budget before large jobs. Use when the user mentions a credit budget, pool caps, headroom, or asks whether there is enough budget left.
---

# Budget Guard

Advisory check of agent credit use against a FlowLedger graph. Needs the `flowledger` MCP server (the app brings it).

1. Read the policy graph (default `policy/budget-guard.policy.json` in the app). Amounts are micro-credits, 1 credit = 1,000,000.
2. Call `flowledger_validate`. Stop on any error and report it.
3. Call `flowledger_prove` and quote the equation it returns.
4. Ask the user for spend so far per pool, or read it from a file they name. Call `flowledger_headroom` with `spent` (sink id to decimal string).
5. Report each pool: allocated, spent, remaining (in credits, divide by 1,000,000 only for display), status.
6. If a pool is `over`, stop and ask before more work there. If `warn`, say how much is left.

Rules: do not compute amounts yourself. Keep amounts as strings. This skill cannot change the budget or block spend.
