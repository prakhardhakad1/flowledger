# Agent Meter: design

## Modules (`apps/agent-meter/js`)
| file | job |
|---|---|
| `units.js` | exact credit parse/format, price to cost |
| `policy.js` | policy shape, validation, compile to core graph, routing export |
| `presets.js` | three presets |
| `sim.js` | seeded PRNG, task generator, governed and ungoverned runs, CSV |
| `ui/*.js` | DOM helpers, Sankey view, spend chart, pool meters, editor |
| `app.js` | state, transport, rendering |

## Core graph per tick
Source `budget` = B.
- `reserve` sink: percent edge, tier 0, `reserveBps`.
- `spent:<pool>` sink: fixed edge, tier 1, amount = credits already burned by that pool.
- `room:<pool>` sink: fixed edge, tier `2 + priority`, amount = `max(0, share_p - spent_p)` where `share_p = floor-by-largest-remainder(bps_p * (B - reserve))`. Node `cap = max(0, cap_p - spent_p)`, `spillTo = room:<spillTo>`. Excess above the cap spills into the cheaper pool's headroom (dashed link).
- A `remainder` edge, tier 99, sends unclaimed slack to `room:<slackTo>`.
`sum(sinks) + unallocated == B` is the core invariant and the proof badge.

## Governor (per task)
1. `allocate` with spend so far gives `room[p]` for each pool.
2. Task cost on the task's pool model `c`. IF `c <= room[p]` run there.
3. ELSE walk the spill chain; cost is re-priced with that pool's cheaper model; run on the first pool whose `room` fits (a downgrade).
4. ELSE defer the task (not completed).
5. Apply spend, `allocate` again, store the frame.

## Ungoverned replay
Same tasks on their own pools, own models, no caps and no reserve. Spend accumulates past the budget (overspend demand). The run hard-stops at the first task that no longer fits in the budget. Credits saved = ungoverned demand minus governed spend.

## Frames
The run is a list of frames (tick 0..N). Each holds the task, decision, spent per pool, core result, events. Frames are computed once per (policy, seed) and revealed by the transport. This shortcut: the whole run is precomputed (N <= 400), not computed lazily.

## Policy JSON
Amounts are decimal strings of micro-credits. `parse` goes through own checks, then the core validates the compiled graph.

## Look
CSS custom properties for two themes. Okabe-Ito pool colours plus a letter badge and hatch pattern for headroom. Sankey is drawn from core `layoutSankey` by an own SVG renderer so labels and dark mode work.
