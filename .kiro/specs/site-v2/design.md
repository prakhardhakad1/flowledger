# Site v2: design

- Plain HTML pages, one `<script type="module">` each. Page logic in `site/*.js`. No router.
- `shared/tokens.css` holds CSS variables. `data-theme="dark|light"` on `<html>` wins over the media query. Apps set `--accent` etc. via `data-app`.
- `shared/components.css` holds all classes (listed in `shared/README.md`, frozen after this item).
- `shared/ui.js` exports: `sankey(el, graph, opts)` (core layout, own themed SVG, flowing ribbons), `counter(el, n, fmt)`, `reveal(root)`, `toast(msg)`, `copyButtons(root)`, `sankeyTable`, `base`.
- `shared/nav.js` builds header/footer from `shared/sitemap.js`, sets the theme, wires menus. Side effects on import.
- Proof: `site/proof-worker.js` (module worker) imports core, generates random graphs from a seeded PRNG, runs `allocate`, checks invariants (conservation, node balance, non-negative, order independence, determinism, edge caps). Fail injection corrupts one result and the same checker must catch it.
- Share links: graph JSON in `#g=` as base64url.
- Tests: `tests/site/check.mjs` (headless Chrome dump-dom of every page, assert no console errors via remote logging is not available, so use `--enable-logging=stderr` and scan).
