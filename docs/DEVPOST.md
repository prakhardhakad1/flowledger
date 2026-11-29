# Devpost fields (copy and paste)

Category: **Skeleton Crew**. Bonus: **Best Kiro Crew App** (`kirocrew-app/`), **Best Demo**.
Repo: https://github.com/prakhardhakad1/flowledger
Live: https://prakhardhakad1.github.io/flowledger/

## Tagline
Exact money flows with a proof: one frozen core, two apps, a Kiro MCP server.

## Inspiration
Splitting money goes wrong in quiet ways: a paisa lost to rounding, a full bucket that swallows the rest, a rule order nobody can explain. Freelancers hit this with taxes and rent. Teams running AI agents hit it with credit budgets. The maths is the same, so we wanted to write it once and prove it.

## What it does
FlowLedger models a split as a graph of sources, buckets and sinks with fixed, percent and remainder rules, caps, gates and overflow. Every run returns exact BigInt amounts, a step-by-step trace, and a proof: `sum(sinks) + unallocated = total`.

- **Fin Cascade**: drag a payout slider and watch tax, rent, EMI and savings buckets fill and spill. Rupees to the paisa, GST-aware, with a checklist export.
- **Agent Meter**: stream AI tasks through a credit budget. When a model pool hits its cap, work downgrades to a cheaper model. A replay shows the governed run beating the ungoverned one.
- **MCP server**: six tools (validate, allocate, explain, diff, prove, headroom) so Kiro can audit any graph.
- **Budget Guard**: a Kiro Crew app with its own agent, skill and MCP server.

## How we built it
Kiro built it spec-first. Each unit has requirements, design and tasks in `.kiro/specs/` committed before code. Steering files (`.kiro/steering/`) fix the rules: BigInt money, zero dependencies, core never imports apps. Four hooks run tests and a boundary check on save. A read-only custom agent, `flow-auditor`, audits graphs through our MCP server (`.kiro/settings/mcp.json`).

The core came first and was tagged `core-v1`. Both apps were built on top without changing it: `git diff core-v1 -- packages/core` prints nothing. The core is 543 lines. The apps are 2722.

Plain ES modules, no bundler, no runtime dependencies. 100 unit tests, property tests on 400 random graphs per invariant, a headless-browser end-to-end check.

## v2: what changed and the impact
v2 turns the demo into a site you can test. The core stayed frozen (`core-v1`, `git diff` empty). New: a multipage site, Fin Cascade with 5 pages, Agent Meter with 4, a live proof runner, and **Bring your own run**: paste a CSV or JSON usage log and watch it replay with and without the governor. Bad rows are reported by line and skipped, not hidden.

Impact, on the sample logs (default "Solo dev with Kiro" policy, budget at 75% of what the log costs):

| Log | Rows | Without governor | With governor |
|---|---|---|---|
| Kiro Crew build session | 94 read, 1 bad line skipped | hits the budget at task 46 of 94 | all 94 finish, 30 downgraded, 14.78 credits saved |
| Coding agent day | 82 read | hits the budget at task 46 of 82 | all 82 finish, 19 downgraded, 9.00 credits saved |

The samples are synthetic, shaped like real sessions. The sum proof holds on every tick. Tests: 124 unit, 11 of 11 browser end-to-end.
## Challenges we ran into
- Rounding: shares of 1, 2 or 3 paise across 2 to 8 buckets must still sum exactly. Largest remainder with a stable tie-break solved it. Mutation checks proved the tests catch a broken tie-break.
- Order independence: results must not change when nodes are listed in another order. We sort by id with plain `<`.
- Mobile Sankey diagrams: labels collided at 360px. We moved names to a legend list.
- Build tools are blocked on our dev machine, so everything runs from static files.

## Accomplishments that we're proud of
- A core frozen at a git tag that two unrelated apps use unchanged.
- A proof badge on every run, backed by property tests.
- Kiro features used together: specs, steering, hooks, MCP, a custom agent, and a Kiro Crew app.

## What we learned
Writing the invariants as specs first made the property tests almost mechanical. A hard boundary rule (core imports nothing) kept the apps honest. Screenshots caught bugs that unit tests did not.

## What's next
Run Budget Guard against the real Kiro credit meter. Add more presets (household, nonprofit grants). Add a screen reader pass and Firefox and Safari checks.

## Built with
JavaScript (ES modules), BigInt, SVG, HTML, CSS, Node.js, Model Context Protocol, Kiro (specs, steering, hooks, agents, MCP), Kiro Crew, GitHub Pages.

## Note on AI
Kiro was used to build this project, from specs to code, tests and docs.
