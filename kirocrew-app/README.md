# FlowLedger Budget Guard (Kiro Crew app)

Set an agent credit budget as a FlowLedger graph. See exactly where each credit may go. Ask Kiro to check headroom before large jobs.

**Honest scope:** this app is advisory. It does not read your Kiro Crew credit meter and it cannot block a run. You (or the agent) supply spend per pool; the app does the exact integer math.

![dark](docs/guard-dark.png)

## What is in the folder

| Path | What |
|---|---|
| `app.json` | Manifest in the shape the shipped Kiro Crew apps use |
| `policy/budget-guard.policy.json` | Default budget graph (50 credits; reserve, planner, workers, premium cap that spills to cheap, gated evals) |
| `ui/guard.html` | Page: edit policy, allocate, Sankey, conservation proof, spend headroom per pool |
| `ui/index.mjs` | Kiro Crew page entry (embeds `guard.html`) |
| `skills/budget-guard/SKILL.md`, `agents/budget-guard.json` | Skill and agent that run the headroom check |
| `vendor/` | Copy of the core and MCP server sources, so the folder is self-contained (`node kirocrew-app/scripts/vendor.mjs` refreshes it) |

The app declares one MCP server, `flowledger` (`node vendor/mcp-server/src/server.js`), with six tools: validate, allocate, explain, diff, prove, headroom. See `packages/mcp-server/README.md`.

## Install

```
kirocrew app install ./kirocrew-app
kirocrew app enable budget-guard
```

Then open **Budget Guard** in the sidebar. Third-party apps need your trust grant first (Kiro Crew shows a consent dialog). Enabling runs app code with Kiro Crew's privileges; the app is plain Node and static files, no network calls.

## Use the page without Kiro Crew

```
cd kirocrew-app
python -m http.server 8771
```

Open `http://127.0.0.1:8771/ui/guard.html`. ES modules need HTTP, not `file://`. Amounts in the policy are micro-credits as strings. Spent inputs take credits with up to 6 decimals.

## Screenshots

`docs/guard-dark.png`, `docs/guard-light.png`, `docs/guard-narrow.png` (500px; the Sankey and table scroll sideways). Regenerate: `powershell -ExecutionPolicy Bypass -File kirocrew-app/scripts/shoot.ps1`.

## What was tested

- `node --test kirocrew-app/test/app.test.js`: vendored files equal sources, manifest fields and referenced files exist, default policy conserves, headroom boundaries.
- The page rendered in headless Chrome with 0 console errors, dark, light and narrow.
- The MCP server over a real stdio session (see `packages/mcp-server/test`).

## What was not tested

- Install, enable and the sidebar page inside Kiro Crew. The manifest follows the shipped apps' manifests; no read-only validator exists in the CLI.
- `ui/index.mjs` follows the shipped demo app pattern (host modules, iframe to `/apps/budget-guard/ui/guard.html`); the iframe path is an assumption.
- Spend is not read automatically from Kiro Crew.
