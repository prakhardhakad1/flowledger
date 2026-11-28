# Budget Guard: design

Layout (`kirocrew-app/`):
- `app.json`, `README.md`, `icon.svg`
- `policy/budget-guard.policy.json`: default graph.
- `ui/guard.html`, `ui/guard.js`, `ui/guard.css`: standalone page, imports `../vendor/core/src/index.js`.
- `ui/index.mjs`: Kiro Crew federated entry. It follows the shipped demo app pattern (host modules from `window.__kirocrew_modules`) and embeds `guard.html` in an iframe. Untested inside Kiro Crew.
- `skills/budget-guard/SKILL.md`, `agents/budget-guard.json`.
- `vendor/core/src`, `vendor/mcp-server/src`: copies made by `scripts/vendor.mjs`. The relative import `../../core/src` in the server keeps working in the copy.
- `test/vendor.test.js` (copies equal sources, manifest fields present, policy valid and allocates, headroom math).

Headroom tool: allocate with inputs, then per sink `remaining = allocated - spent`, `usedBps = floor(spent*10000/allocated)` (0 when allocated is 0 and spent is 0, 10001 when allocated is 0 and spent > 0), status `over` if spent > allocated, `warn` if usedBps >= 8000, else `ok`. Page code and tool share the same pure function, exported from the vendored server `tools.js` is NOT possible in a browser (Node-only server dir), so the function lives in `ui/headroom.js` and the tool imports nothing from the app: both implement the same 10 lines and a test checks they agree on random cases.

Install: `kirocrew app install ./kirocrew-app` (documented, not run here).
