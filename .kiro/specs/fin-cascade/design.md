# Fin Cascade: design

## Layers

```
index.html + css/*.css
js/app.js        UI wiring, events, rendering of DOM (no money math)
js/sankey-view.js  animated SVG from core layoutSankey
js/dom.js        h() element builder (textContent only)
js/storage.js    localStorage + file import/export
js/outputs.js    checklist text, CSV
js/engine.js     run(plan, payout) -> view model (buckets, impact, proof, explain)
js/plan.js       draft <-> canonical plan, validation, compile to core graph
js/presets.js    3 presets (canonical plans)
js/money.js      rupee text <-> paise BigInt, display formatting
../../packages/core/src/index.js   allocate, validateGraph, layoutSankey, renderSankeyTable, parseGraph, stringify, formatAmount
```

Only `plan.js`, `engine.js`, `money.js`, `outputs.js` hold logic. They import no DOM, so `node --test` covers them.

## Data model

Canonical plan (what is saved and exported). Every amount is a paise string, percent is integer basis points.

```
Plan = { version: 1, name, gst: { enabled, rateBps }, rules: Rule[] }
Rule = { id, label, kind, mode: 'percent'|'fixed'|'remainder', bps?, amount?, step, target?, saved?, spillTo? }
kind = tax | bills | savings | invest | spend | profit | other
```

Draft plan (what the form edits): same fields but as the user's text (`pct`, rupee strings), so half-typed input never breaks. `draftToPlan(draft)` returns `{plan, issues}`; `planToDraft(plan)` is its inverse. Round trip is tested.

## Compile to core graph

- Source `income` gets `payout - gstPart`. When GST is on, source `gst` gets `gstPart`, with one `percent 10000` edge to sink `gstvault`.
- Each rule becomes a sink (id = rule id) and an edge `e-<id>` from `income`, tier = step - 1.
- `cap = target - saved` (floored at 0) when a target exists; `spillTo` only when a spill target is set and valid.
- Inputs are passed to `allocate(graph, {income, gst})`, so the graph file stays amount-free and the same graph works at any payout.

## Core usage

| Need | Core call |
|---|---|
| route money | `allocate` |
| validate plan | `validateGraph` (messages re-labelled with bucket names) |
| layout | `layoutSankey`; the app draws its own SVG so it can animate and theme it |
| table view | `renderSankeyTable` |
| save/load | `stringify`, `parseGraph` (compiled graph view) |
| format | `formatAmount` with Indian grouping |

## Engine view model

`run(plan, payoutPaise)` returns `{graph, result, buckets[], groups, impact, proof, explain[], checklist[]}`.

- bucket: `{id,label,kind,step,amount,accepted,excess,spilledTo,spillIn,target,saved,fillPct,full}`
- groups: totals by kind (`tax` includes the GST vault)
- proof: `{ok, sinks, unallocated, total, payout}`
- explain: sentences built from `result.trace`, tracking the money left at each step so percent rules can name their base

## Sankey view

Persistent SVG. Each node is a `<g>` moved with a CSS transform and each link a `<path>`, both keyed by id and updated in place, so CSS transitions animate changes. Terminal labels sit in a right margin. Spill links are dashed with an "overflow" pill. Hover and focus on a node dim unrelated links. `prefers-reduced-motion` turns transitions off.

## Visual identity

"Ledger": warm paper background, deep green ink, saffron accent, serif numerals with tabular figures. Kind colours use the Okabe-Ito set; every colour is paired with a text label and the overflow uses a dash pattern. System fonts only.

## Slider

Linear, ₹0 to a max chosen when the plan or amount loads (at least ₹10,00,000), step ₹1,000. Typing a larger amount raises the max. The slider only feeds whole rupees; the input accepts paise.

## Risks

- CSS `d` transitions work in Chromium only. Other browsers snap, which is acceptable.
- Percent bases rely on core trace order (fixed, then percent, then remainder per tier). A core change would break explain text; core is frozen.
