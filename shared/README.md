# shared/ — FlowLedger design system (frozen API)

Plain CSS and ES modules. Zero dependencies. Works from any page depth and under the GitHub Pages subpath `/flowledger/`.
After site v2 this surface is **frozen**: apps may use it, not change it. Needs go in a note to the site owner.

## Use it in a page

```html
<link rel="icon" type="image/svg+xml" href="../../shared/logo.svg">
<link rel="stylesheet" href="../../shared/tokens.css">
<link rel="stylesheet" href="../../shared/components.css">
<link rel="stylesheet" href="css/app.css">          <!-- app: accent tokens + layout only -->
<script>try{var m=/[?&]theme=(light|dark)/.exec(location.search),t=m?m[1]:localStorage.getItem('fl2:theme');if(t)document.documentElement.dataset.theme=t}catch(e){}</script>
...
<header id="fl-nav"></header>
<main id="main">...</main>
<footer id="fl-footer"></footer>
<script type="module" src="../../shared/nav.js"></script>
```

`nav.js` finds its own base from `import.meta.url`, injects the top bar, the app sub-nav (when an app has more than one `ready` page in `sitemap.js`), the footer and a skip link, sets `data-app` on `<html>` inside an app, and runs `reveal()`, `counters()` and `codeBlocks()` once.

## Files

| File | Exports / role |
|---|---|
| `tokens.css` | CSS variables (below). Dark default, light via `data-theme="light"` or system. `data-app="fin-cascade"` / `"agent-meter"` swaps accents. |
| `components.css` | Classes (below). Reduced-motion and print rules included. |
| `sitemap.js` | `SITE` = `{ name, repo, links[], apps[{ id, label, blurb, href, pages[{ href, label, ready }] }], footer[] }`. Apps may flip `ready` for pages they add. |
| `nav.js` | Side-effect module. Exports `nav()`, `footer()`. |
| `ui.js` | `$`, `$$`, `esc`, `BASE`, `url(rel)`, `getTheme()`, `setTheme(t)`, `initTheme()`, `toast(msg, kind?, ms?)`, `copyText(text, label?)`, `codeBlocks(root?)`, `tabs(root)`, `rangeFill(input)`, `raf(fn)`, `sortable(table)`. Event `fl:theme` on `document`. |
| `motion.js` | `reducedMotion()`, `reveal(root?)`, `countUp(el, to, {duration, format})`, `counters(root?)`, `tick(el)`. |
| `sankey-frame.js` | `mountSankey(host, { title, format(v, narrow), height?, table?, caption?, colorOf?(nodeId) })` returns `{ render(graph, result), renderNow(graph, result), layout() }`. Wraps the core renderer, colours ribbons by target, adds flowing sparks and a "Show as table" alternative, redraws on resize. Also `fmt.{inr, inrCompact, credits, raw}` and `sumProof(result)` returning `{ ok, lhs, total, sinks, unallocated }` (BigInt). |
| `logo.svg` | 32px mark and favicon. |

## Tokens

`--bg --bg-2 --surface --surface-2 --line --text --muted --faint --accent --accent-2 --accent-ink --hot --bad --good --glow --grad --font --mono --s1..--s7 --r1..--r3 --sh1..--sh3 --ease --t1 --t2 --t3 --focus --maxw --navh --ribbon-op`

## Classes

Layout: `.wrap .section .section.tight .grid .c2 .c3 .c4 .stack .row .row.between .sr-only .skip`
Text: `.eyebrow .lead .muted .faint .grad-text .mono .hint .err`
Buttons: `.btn .btn-primary .btn-ghost .btn-danger .btn-sm .icon-btn`
Surfaces: `.card .card.lift a.card .card .shot .card .go .panel .empty .skeleton`
Data: `.stat` (`b` + `span`), `.pill .pill.ok .pill.bad .pill.hot .pill.live` (+ `.dot`), `.table-wrap` + `table`, `th[aria-sort]`
Controls: `.tabs [role=tab] [role=tabpanel]`, `.seg button[aria-pressed]`, `.field label`, `.input` (input/select/textarea), `.money[data-sym]`, `input[type=range]` (set `--fill` via `rangeFill`)
Feedback: `.toasts .toast .toast.bad`, `dialog.fl-dialog`, `.stepper li.active li.done`, `.check .check.pass .check.fail` (`.mark .name small .n`)
Code: `.code` (`.tag` + `pre`; Copy button added by `codeBlocks`)
Sankey: `.sankey-frame` (set by `mountSankey`)
Motion: `.reveal` (+ `style="--i:N"` for stagger), `.tick`, `.ring .bg .fg`
Chrome: `#fl-nav .fl-nav .fl-brand .fl-links .fl-dd .fl-subnav .fl-footer`

## Rules

- localStorage keys start with `fl2:`. Theme is `fl2:theme`.
- `?theme=light|dark` forces a theme; `?still=1` turns off motion (used for screenshots).
- Every Sankey must keep its table alternative (`table: true`, the default).
mountSankey labels: all labels are drawn on a top layer. A label that hits another node or label drops its amount, then hides if it still collides (the table keeps every number). API unchanged.
