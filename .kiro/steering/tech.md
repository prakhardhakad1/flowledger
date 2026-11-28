---
inclusion: always
---
# Tech

- Node 20+ for tests, any modern browser for apps. ES modules, JSDoc types.
- No bundler, no TypeScript compile, no runtime npm dependencies.
- BigInt never goes into `JSON.stringify` directly. Use `stringify` from core. Never put BigInt in `localStorage`.
- Serve apps over HTTP (`python -m http.server`). ES modules do not load from `file://`.
- Use relative import paths with exact case, because GitHub Pages is case-sensitive.
- Test: `npm test`. Boundary check: `npm run check:boundary`.
