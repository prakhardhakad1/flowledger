# FlowLedger Core: Tasks

- [x] 1. Write spec (requirements, design, tasks) _R1-R9_
- [ ] 2. Write steering (architecture, testing, product, tech)
- [ ] 3. Add hooks (tests on save, boundary check)
- [ ] 4. Amounts and errors: `parseAmount`, `FlowLedgerError`, formatting _R1, R7_
- [ ] 5. Graph validation, cycle path, `topoOrder` _R2_
- [ ] 6. `largestRemainder` with deterministic tie-break _R4_
- [ ] 7. `allocate`: tiers, fixed, percent, remainder, caps, min, gates, spill, trace _R3, R5, R6_
- [ ] 8. `parseGraph`, `stringify`, `serializeResult` _R7_
- [ ] 9. `layoutSankey` and `renderSankeySvg` _R8_
- [ ] 10. Unit tests for 4-9
- [ ] 11. Property tests: conservation, caps, cycles, shuffle, zero inflow, 1-paisa remainders, spill chains, gate boundary _R4, R5_
- [ ] 12. README, examples (freelancer, agent budget)
- [ ] 13. Tag `core-v1`
