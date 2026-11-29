# Site v2: requirements

Source plan: `_reports/v2-design.md`. Scope: shared design system plus 8 root pages.

1. Shared system in `shared/`: tokens.css, components.css, ui.js, nav.js, sitemap.js, motion.js, logo.svg, README.md (frozen class and API list). Zero dependencies, no CDN, no network fonts, relative paths only.
2. Every page loads `shared/nav.js`, which injects the same top bar and footer. It computes its base from `import.meta.url`, so it works from any folder depth. The nav links Home, How it works, Apps (Fin Cascade, Agent Meter, Budget Guard), Proof, Playground, Docs, Built with Kiro, theme toggle, GitHub.
3. Dark and light themes: follows `prefers-color-scheme`, a toggle overrides it, stored in `localStorage` key `fl2:theme`.
4. Accessibility: skip link, visible focus ring, full keyboard use, `prefers-reduced-motion` turns all motion into static output, every Sankey has a table alternative (`renderSankeyTable`), AA contrast.
5. Responsive down to 360px with no horizontal page scroll.
6. Home: live hero Sankey from the real core, draggable income slider, exact-sum badge updated every frame, animated counters, scroll reveals, app cards with real screenshots, Kiro band, CTA.
7. How it works: scroll story of 4 steps with a sticky Sankey that changes per step.
8. Proof: runs thousands of seeded random graphs through the real core in a Web Worker (main-thread fallback), progress ring, violations counter (must show 0), seed input, per-invariant table, fail-injection demo that shows a red catch.
9. Playground: JSON editor, validation errors from core, Sankey, explain trace, share by URL hash, "Break it" button, examples.
10. Docs (API, schema, MCP tools with in-page "Try"), Built with Kiro (timeline), Changelog, 404.
11. `packages/core` untouched (`git diff core-v1 -- packages/core` empty). Existing tests pass.
12. Works at the site root and under the `/flowledger/` subpath.
