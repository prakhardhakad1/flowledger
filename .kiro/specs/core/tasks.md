# FlowLedger Core: Tasks

- [x] 1. Write spec (requirements, design, tasks) _R1-R9_
- [x] 2. Write steering (architecture, testing, product, tech)
- [x] 3. Add hooks (tests on save, boundary check)
- [x] 4. Amounts and errors: `parseAmount`, `FlowLedgerError`, formatting _R1, R7_
- [x] 5. Graph validation, cycle path, `topoOrder` _R2_
- [x] 6. `largestRemainder` with deterministic tie-break _R4_
- [x] 7. `allocate`: tiers, fixed, percent, remainder, caps, min, gates, spill, trace _R3, R5, R6_
- [x] 8. `parseGraph`, `stringify`, `serializeResult` _R7_
- [x] 9. `layoutSankey` and `renderSankeySvg` _R8_
- [x] 10. Unit tests for 4-9
- [x] 11. Property tests: conservation, caps, cycles, shuffle, zero inflow, 1-paisa remainders, spill chains, gate boundary _R4, R5_
- [x] 12. README, examples (freelancer, agent budget)
- [x] 13. Tag `core-v1`
