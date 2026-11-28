---
inclusion: always
---
# Testing

- Runner: `node --test` with `node:test` and `node:assert/strict`. Run one file at a time (`npm test` does this) because memory is tight.
- Every invariant in `.kiro/specs/core/requirements.md` needs a property test. A unit test alone is not enough.
- Property tests use the seeded PRNG in `packages/core/test/helpers/prng.js`. Hundreds of graphs per property. On failure the seed is printed. Rerun with `SEED=<n> node --test <file>`.
- Always cover: zero inflow, 1-minor-unit remainders, spill chains, gate boundary (`inflow == minInflow`), shuffled node and edge order, cycle rejection.
- Tests must stay fast (a few seconds per file).
