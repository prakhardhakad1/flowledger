# FlowLedger

**Exact, explainable money flows.** Split any amount through rules, caps and overflow, and get a proof that `sum(sinks) + unallocated = total`. One zero-dependency core, frozen at tag `core-v1`, powers two different apps, an MCP server for Kiro, and a Kiro Crew app.

Kiroween 2026 · Skeleton Crew · MIT

![FlowLedger home: live Sankey with the exact-sum proof](docs/screenshots/hero-v2.png)

## Live demo

| | |
|---|---|
| Home (live Sankey) | https://prakhardhakad1.github.io/flowledger/ |
| Proof (in-browser property tests) | https://prakhardhakad1.github.io/flowledger/proof.html |
| Playground (edit a graph) | https://prakhardhakad1.github.io/flowledger/playground.html |
| How it works · Docs · Built with Kiro | [how-it-works.html](how-it-works.html) · [docs.html](docs.html) · [built-with-kiro.html](built-with-kiro.html) |
| Fin Cascade (freelancer payout splitter) | https://prakhardhakad1.github.io/flowledger/apps/fin-cascade/ |
| Agent Meter (AI credit governor) | https://prakhardhakad1.github.io/flowledger/apps/agent-meter/ |
| Budget Guard (Kiro Crew app page) | https://prakhardhakad1.github.io/flowledger/kirocrew-app/ui/guard.html |

Static files only. No build step, no network calls.

| Home | Proof |
|---|---|
| ![Home](docs/screenshots/site/index-desktop-dark.png) | ![Proof](docs/screenshots/site/proof-desktop-dark.png) |

| Fin Cascade | Agent Meter |
|---|---|
| ![Fin Cascade](apps/fin-cascade/docs/screenshots/desktop-light.png) | ![Agent Meter](apps/agent-meter/docs/screenshots/desktop-dark-midrun.png) |
| ![Fin Cascade dark](apps/fin-cascade/docs/screenshots/desktop-dark.png) | ![Agent Meter light](apps/agent-meter/docs/screenshots/desktop-light.png) |

Budget Guard (Kiro Crew app): ![Budget Guard](kirocrew-app/docs/guard-light.png)

## What is new in v2

- **Multipage site**: [Home](https://prakhardhakad1.github.io/flowledger/), [How it works](https://prakhardhakad1.github.io/flowledger/how-it-works.html), [Proof](https://prakhardhakad1.github.io/flowledger/proof.html), [Playground](https://prakhardhakad1.github.io/flowledger/playground.html), [Docs](https://prakhardhakad1.github.io/flowledger/docs.html), [Built with Kiro](https://prakhardhakad1.github.io/flowledger/built-with-kiro.html), [Changelog](https://prakhardhakad1.github.io/flowledger/changelog.html), and a custom 404.
- **Fin Cascade** (5 pages): [Home](https://prakhardhakad1.github.io/flowledger/apps/fin-cascade/), [Simulator](https://prakhardhakad1.github.io/flowledger/apps/fin-cascade/simulator.html), [Planner](https://prakhardhakad1.github.io/flowledger/apps/fin-cascade/planner.html), [Reports](https://prakhardhakad1.github.io/flowledger/apps/fin-cascade/reports.html), [Settings](https://prakhardhakad1.github.io/flowledger/apps/fin-cascade/settings.html).
- **Agent Meter** (4 pages): [Mission Control](https://prakhardhakad1.github.io/flowledger/apps/agent-meter/), [Policy Studio](https://prakhardhakad1.github.io/flowledger/apps/agent-meter/policy.html), [History](https://prakhardhakad1.github.io/flowledger/apps/agent-meter/history.html), [Reports](https://prakhardhakad1.github.io/flowledger/apps/agent-meter/reports.html).
- **Bring your own run**: paste or drop a CSV or JSON usage log on Mission Control (or press Load sample). Bad rows are reported by line and skipped. The log replays with and without the governor. Sample: 94 tasks, the ungoverned run hits the budget at task 46, the governed run finishes all 94 and saves 14.78 credits.
- **Live proof runner**: thousands of random graphs through the real core in a Web Worker, with fail injection.
- **Shared design system**, dark and light, 390px layouts, first-load "Try this" hints.
- **Sankey labels fixed**: labels sit on a top layer. A label that collides drops its amount, then hides. The table keeps every number.
- The core is unchanged: `git diff core-v1 -- packages/core` prints nothing.

## Built with Kiro (v2)

Each v2 piece got a spec under `.kiro/specs/` before code. Steering and hooks ran the core tests and the boundary check on save. Work ran as one reviewed step at a time (plan review, build, QA, polish, publish), and every step ended with a written report and screenshots that were looked at, not only test output.
## Why

Money splits go wrong in small ways: a lost paisa from rounding, a capped bucket that silently swallows the rest, a rule order nobody can explain. FlowLedger treats a split as a graph of sources, buckets and sinks. It uses integers only (BigInt), a largest-remainder rule for rounding, and a trace that says why every unit moved. Every run ends with a check you can read: what went out plus what is left equals what came in.

Two real uses prove the core is general:

- **Fin Cascade**: a freelancer gets paid. Tax, rent, EMI, savings and spending buckets fill in order and spill over when full.
- **Agent Meter**: an AI credit budget streams through model pools. A pool at its cap spills work to a cheaper model instead of stopping.

## Architecture

```mermaid
flowchart TD
  core["packages/core (frozen, core-v1)\nallocate, graph, lrm, sankey, serialize"]
  fc["apps/fin-cascade"]
  am["apps/agent-meter"]
  mcp["packages/mcp-server\n6 MCP tools over stdio"]
  kc["kirocrew-app (Budget Guard)\nvendored core + server"]
  kiro[".kiro: specs, steering, hooks,\nagents/flow-auditor, settings/mcp.json"]
  core --> fc
  core --> am
  core --> mcp
  mcp --> kc
  core --> kc
  mcp --> kiro
```

## Frozen-core proof

The core was written and tagged first. The apps came after, and neither needed a change to it.

- Tag `core-v1` = commit `8c7a70693043324bd29fb8c93fd9c1ac66684696`
- Check it yourself:

```bash
git diff core-v1 -- packages/core    # prints nothing
node packages/core/scripts/check-boundary.mjs   # prints "boundary ok"
```

The boundary check also fails if core imports from `apps/*` or from any bare package name.

Shared vs app-specific code (non-blank lines, computed by `node docs/loc.mjs`):

| Area | Lines |
|---|---:|
| Shared core (`packages/core/src`) | 543 |
| Shared core tests (`packages/core/test`) | 584 |
| MCP server (`packages/mcp-server/src`) | 197 |
| Fin Cascade app (js, css, html) | 1457 |
| Agent Meter app (js, css, html) | 1265 |
| Budget Guard page (`kirocrew-app/ui`) | 141 |

The core is 543 lines. The two apps hold 2722 lines of UI and domain rules around it.

## Invariants and the tests that guard them

Property tests live in `packages/core/test/properties.test.js` (400 random graphs per property) plus `sankey.test.js` and `serialize.test.js` (150 graphs each).

- Conservation: `sum(sinks) + unallocated === total` for every graph.
- Determinism: shuffling node and edge order gives the same result and trace.
- Caps are never exceeded; excess spills or becomes unallocated.
- Gates open exactly at `minInflow` (tested at T-1, T, T+1).
- Largest remainder: shares differ by at most one unit and sum exactly.
- No mutation of the input graph; JSON round trip is lossless.
- Cycles are rejected, including through spill links.
- Amounts: floats, negatives, `1e3`, NaN and junk are refused.

A mutation check (breaking the tie-break, breaking the unallocated line) made the property tests fail with a printed seed.

## How we used Kiro

Kiro built this project spec-first. Every unit has a spec written and committed before its code.

| What | Path |
|---|---|
| Specs (requirements, design, tasks) | `.kiro/specs/core/`, `.kiro/specs/fin-cascade/`, `.kiro/specs/agent-meter/`, `.kiro/specs/mcp-server/`, `.kiro/specs/kirocrew-app/` |
| Steering | `.kiro/steering/product.md`, `tech.md`, `architecture.md`, `testing.md` |
| Hooks | `.kiro/hooks/test-core-on-save.kiro.hook`, `core-boundary-check.kiro.hook`, `test-mcp-on-save.kiro.hook`, `audit-graph-on-save.kiro.hook` |
| MCP config | `.kiro/settings/mcp.json` |
| Custom agent | `.kiro/agents/flow-auditor.json` (read-only; only `fs_read` and the flowledger tools) |

The `architecture.md` steering file states the boundary rules (core never imports apps, zero dependencies, BigInt only). The boundary hook checks them on every save.

### MCP server

`packages/mcp-server/src/server.js`: JSON-RPC 2.0 over stdio, zero dependencies. Tools:

| Tool | Does |
|---|---|
| `flowledger_validate` | Checks a graph, returns error codes |
| `flowledger_allocate` | Runs the core allocation |
| `flowledger_explain` | Numbered plain-English account of every step |
| `flowledger_diff` | Per-sink change between two graphs |
| `flowledger_prove` | Checks `sum(sinks) + unallocated = total` and every node |
| `flowledger_headroom` | Spent, remaining and ok/warn/over per pool |

Amounts travel as decimal strings, so 27-digit values stay exact. See `packages/mcp-server/README.md`.

### Companion Kiro Crew app

`kirocrew-app/` is **FlowLedger Budget Guard**. It ships its own agent (`kirocrew-app/agents/budget-guard.json`), skill (`kirocrew-app/skills/budget-guard/SKILL.md`), policy (`kirocrew-app/policy/budget-guard.policy.json`), MCP server (vendored under `kirocrew-app/vendor/`) and UI page (`kirocrew-app/ui/guard.html`). Manifest: `kirocrew-app/app.json`. Install with `kirocrew app install ./kirocrew-app`.

## Run locally

Needs Node 20 or newer. Nothing to install.

```bash
# serve the repo, then open http://localhost:8080/
python -m http.server 8080

# tests (one file per process, low memory)
node packages/core/scripts/run-tests.mjs
node --test apps/fin-cascade/test/engine.test.js apps/fin-cascade/test/money.test.js apps/fin-cascade/test/plan.test.js
node --test apps/agent-meter/test/agent-meter.test.js apps/agent-meter/test/units.test.js
node --test packages/mcp-server/test/mcp.test.js
node --test kirocrew-app/test/app.test.js

# browser end-to-end (headless Chrome or Edge, checks the proof text in all 3 pages)
node tests/e2e/run.mjs

# try the MCP server by hand
node packages/mcp-server/scripts/transcript.mjs
```

Test counts (re-run for v2): core 54, Fin Cascade 26, Agent Meter 30, MCP server 10, Budget Guard 4 = 124 unit tests, plus 11 of 11 browser end-to-end checks.

## Honest limits

- Both apps are demos. Task data in Agent Meter is simulated and prices are examples. Tax rates in Fin Cascade are examples, not tax advice.
- Budget Guard is advisory. It does not read the Kiro Crew credit meter or block runs.
- The hooks, the `flow-auditor` agent and the Kiro Crew app install were written to the documented formats but not run inside Kiro IDE or Kiro Crew.
- Tested in Chromium only. No screen reader pass. Print preview and clipboard paths not exercised.
- On 360px phones the Fin Cascade Sankey drops labels into a legend list, and the Budget Guard Sankey scrolls sideways.
- Agent Meter precomputes the run per policy and seed, up to 400 tasks.

## License

MIT, see [LICENSE](LICENSE). Copyright (c) 2026 Prakhar Dhakad.
