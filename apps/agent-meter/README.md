# Agent Meter

A live credit governor for multi-agent AI runs (a conductor plus workers, like Kiro Crew). Press **Simulate run**: a seeded stream of agent tasks plays out, every tick calls the FlowLedger core to re-allocate the budget, and a pool that hits its hard cap **downgrades into a cheaper-model pool** instead of failing.

Unit: **micro-credits** (BigInt). 1 credit = 1,000,000. Prices are per 1M tokens, converted exactly (`ceil(tokens * price / 1e6)`). The Unit chip switches the display between credits and exact micro-credits.

## Run it
```
python -m http.server 8080 --bind 127.0.0.1     # from the repo root
# open http://127.0.0.1:8080/apps/agent-meter/index.html
```
No build, no dependencies, no network. Test: `node --test apps/agent-meter/test/*.test.js`.
URL options for demos: `?preset=solo|team|crunch&seed=abc&tick=60&theme=light&units=micro&view=table&play=1&delay=20`.

## How it works
Per tick the policy and the spend so far become one core graph: `budget` -> `reserve`, `spent:<pool>` (fixed, what was burned), `room:<pool>` (fixed, share minus spent, node cap = hard cap minus spent, `spillTo` = cheaper pool), and a remainder edge to the slack pool. The governor reads each pool's headroom from the core result: run on the pool's model if the task fits, else walk the spill chain (re-priced on the cheaper model), else the slack pool, else defer. Proof badge: `sum(pools) + unallocated == budget` in BigInt, every tick.

Before/after replays the same tasks with no caps and no reserve: it overspends, and hard-stops at the first task that no longer fits. The big number is credits saved = ungoverned demand - governed spend.

## Features
Play, pause, step, back, reset, scrub, speed, seed (+ dice). Live pool meters, animated-free Sankey (diagram or table), event log ("Coder hit cap at task 37 -> downgraded to Standard (Verifier pool)"), spend chart (click to scrub), policy form + JSON tab with live core validation, 3 presets, export routing policy (download / copy), run CSV (formula-safe), editable policy download. Dark console and light theme, keyboard (Space, arrows), visible focus, colour-blind-safe palette plus letters and patterns, reduced motion, 360px.

## Files
`js/units.js` money math, `policy.js` parse/validate/compile/export, `presets.js`, `sim.js` seeded run, `outputs.js` CSV, `ui/*` views, `app.js` state. Spec: `.kiro/specs/agent-meter/`. Screenshots: `docs/screenshots/` (`scripts/shoot.ps1`).

## Limits
The whole run is precomputed per (policy, seed), up to 400 tasks, and revealed by the transport. Task data is simulated. Tested in Chromium only.

