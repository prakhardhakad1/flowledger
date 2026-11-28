# Fin Cascade

A one-shot income waterfall for Indian freelancers and small startups. Enter a payout (for example ₹1,50,000) or drag the slider. The app routes every paisa: GST set-aside, tax reserve, fixed bills, a capped emergency fund that overflows into investments, SIP, guilt-free spending and a profit split. A proof badge shows that nothing was lost, and an Explain panel gives the reason for each step in plain English.

![desktop](docs/screenshots/desktop-light.png)

| Dark | Mobile 390px |
|---|---|
| ![dark](docs/screenshots/desktop-dark.png) | ![mobile](docs/screenshots/mobile-390.png) |

## Run it

No install, no build. ES modules need HTTP, so serve the repo root:

```
python -m http.server 8000 --bind 127.0.0.1
```

Open `http://127.0.0.1:8000/apps/fin-cascade/index.html`. It works offline and on GitHub Pages (relative paths, no CDN, no dependencies). `?theme=dark` forces a theme.

## Features

- Hero amount input and slider. Dragging re-routes live and the Sankey animates. Capped buckets show a fill meter and an overflow pill.
- Plan editor: add, remove, change step, mode (percent, fixed, remainder), fill target, saved amount, overflow destination. Messages come from the core and name your buckets.
- Advanced JSON tab with live validation, and a read-only view of the compiled core graph.
- Presets: Solo designer, GST-registered dev, Early-stage startup. Autosave to `localStorage`. Import and export plan JSON.
- Diagram or table view of the same flows.
- Impact strip and a "spend it all" versus "with your plan" comparison.
- Transfer checklist: copy, CSV (formula-injection safe), print (only the checklist prints).
- Light and dark themes, 360px and up, keyboard operable, visible focus, Okabe-Ito colours with text labels, `prefers-reduced-motion` respected.

## How it uses the core

Import path: `../../../packages/core/src/index.js` (tag `core-v1`, never edited).

| App step | Core call |
|---|---|
| plan to graph (`js/plan.js`, `compilePlan`) | `parseGraph` |
| plan checks | `validateGraph` |
| routing (`js/engine.js`) | `allocate` |
| Sankey layout | `layoutSankey` (the app draws its own animated SVG) |
| table view | `renderSankeyTable` |
| rupee display | `formatAmount` (Indian grouping) |
| saving | `stringify` (BigInt becomes a string) |

How a plan becomes a graph: a source `income`; with GST on, a second source `gst` holding `floor(payout × rate ÷ (100% + rate))` that goes straight to a GST vault, so the split is exact. Each rule is a sink with one edge from `income`, tier = step − 1. A fill target becomes `cap = target − saved`, and the overflow destination becomes `spillTo`.

The proof badge checks `sum(sinks) + unallocated === payout` in BigInt.

## Files

| Path | Role |
|---|---|
| `js/money.js`, `js/plan.js`, `js/presets.js`, `js/engine.js`, `js/outputs.js`, `js/storage.js` | Logic. No DOM. Tested. |
| `js/app.js`, `js/sankey-view.js`, `js/dom.js` | UI |
| `css/styles.css`, `css/print.css` | Look and print |
| `test/*.test.js` | `node --test` |
| `scripts/shoot.ps1`, `scripts/smoke.ps1` | Headless screenshots and browser smoke test |

## Tests

```
node --test apps/fin-cascade/test/money.test.js
node --test apps/fin-cascade/test/plan.test.js
node --test apps/fin-cascade/test/engine.test.js
powershell -File apps/fin-cascade/scripts/smoke.ps1    # 22 browser checks, writes docs/smoke.png
```

## Limits

- Not tax advice. Preset rates are examples. No slab tax, no input tax credit, one payout at a time.
- The Sankey path animation uses the CSS `d` property (Chromium). Other browsers snap to the new shape.
- Remainder rules in one step share equally (core rule). Use percent rules for unequal splits.
