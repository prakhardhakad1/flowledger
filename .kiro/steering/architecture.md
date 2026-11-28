---
inclusion: always
---
# Architecture

- `packages/core` never imports from `apps/*`. Apps import core by relative path, for example `../../packages/core/src/index.js`.
- Core has zero dependencies. No `node_modules` at runtime.
- Allocation, validation, layout and formatting are pure functions. Same input, same output. No clock, no random, no I/O, no global state.
- Money is `BigInt` minor units. Never `Number` for money. `Number` is allowed only for pixel math in the Sankey layout.
- Output must not depend on input order. Sort by id with plain `<`, never `localeCompare`.
- Only `src/ui/sankey-svg.js` may build markup. It returns strings and touches no DOM.
- Plain ES modules with JSDoc types. No TypeScript and no bundler, on purpose: the build tools are blocked on the dev machine and the app must run from static files.
