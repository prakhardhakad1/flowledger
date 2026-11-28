# Fin Cascade: requirements

Fin Cascade is a one-shot income waterfall for Indian freelancers and small startups. The user enters one payout. The app routes every paisa through a plan of buckets and shows why. It uses `packages/core` (tag `core-v1`) for all money math. The app never edits the core.

## Users and stories

- U1. As a freelancer, I type a client payment (for example ₹1,50,000) or drag a slider, and I see at once where each rupee goes.
- U2. As a GST-registered person, I want the GST inside the payment set aside first, so I do not spend it.
- U3. As a planner, I want tax reserve, bills, emergency fund (with a cap that overflows to investments), SIP, guilt-free spending and profit split in one plan.
- U4. As a user, I edit the plan with a form, or as JSON, and I get clear messages when the plan is wrong.
- U5. As a user, I start from a preset, save my plan in the browser, and import or export it as a file.
- U6. As a user, I want proof that nothing is lost, and a plain-English reason for every step.
- U7. As a user, I want a transfer checklist I can copy, download as CSV, or print.
- U8. As a user with a screen reader or colour blindness, I want a table view and colours that do not rely on hue alone.

## Requirements (EARS)

### Allocation
- R1. WHEN the payout or plan changes, THE app SHALL recompute the allocation with core `allocate` and redraw within one animation frame of the last input event.
- R2. THE app SHALL hold all money as BigInt paise and SHALL parse rupee text exactly (no `Number` for money, at most 2 decimals).
- R3. WHEN GST is enabled, THE app SHALL treat the payout as GST-inclusive and split `floor(payout * rate / (10000 + rate))` into a separate GST source, so the split is exact.
- R4. WHEN a bucket has a fill target, THE app SHALL cap it at `target - saved`, and WHEN a spill target is chosen SHALL send the overflow there. IF no spill target is chosen, THE overflow SHALL show as unallocated with a warning.
- R5. THE app SHALL support three rule modes: percent of what is left at that step, fixed rupees, and remainder. Rules in one step run fixed, then percent, then remainder (core rule).

### Proof
- R6. THE app SHALL show a proof badge that checks `sum(sinks) + unallocated === payout` in BigInt, and shows all three numbers to the paisa. IF the check fails, THE badge SHALL say so.

### Plan editing
- R7. THE form editor SHALL let the user add, remove and change the step of a rule, and edit its name, type, mode, value, fill target, saved amount and spill target.
- R8. THE app SHALL validate on every edit. Field problems and core errors SHALL appear next to the rule and in a summary, using bucket names instead of internal ids.
- R9. THE Advanced tab SHALL show the plan as JSON, SHALL apply valid edits live, and SHALL show the parse or validation error otherwise.
- R10. THE app SHALL ship three presets: Solo designer, GST-registered dev, Early-stage startup. Each SHALL validate and SHALL conserve money at any payout.
- R11. THE app SHALL save plan, payout and theme in `localStorage` (JSON with no BigInt) and SHALL restore them. IF stored data is corrupt, THE app SHALL fall back to the default preset.
- R12. THE app SHALL export the plan as a JSON file and import one. Import SHALL reject bad files with a message and SHALL not change the current plan.

### Views
- R13. THE hero SHALL have an amount input and a slider that stay in sync. Dragging SHALL re-route live.
- R14. THE Sankey SHALL animate between states, and bucket tiles SHALL show fill meters and a visible overflow when a cap is hit.
- R15. A table view SHALL show the same flows (core `renderSankeyTable`).
- R16. THE Explain panel SHALL turn the core trace into plain sentences, and SHALL offer the raw trace.
- R17. THE impact strip SHALL show money locked for tax and GST, money building the future, bills covered, guilt-free money, and a with-plan versus spend-it-all comparison.
- R18. THE outputs SHALL include a copyable checklist, a CSV download, and a print stylesheet that prints only the checklist.

### Quality
- R19. THE UI SHALL work offline with no CDN and no dependencies, from relative paths with exact-case file names.
- R20. THE UI SHALL have light and dark themes, work from 360px width, be fully keyboard operable with a visible focus ring, use a colour-blind-safe palette with labels as well as colour, and respect `prefers-reduced-motion`.
- R21. THE app SHALL escape all user text (DOM `textContent`, CSV formula guard) and SHALL not use `innerHTML` for user text.
- R22. THE app SHALL not modify `packages/core/**`.

## Out of scope
Real tax advice, bank links, multi-month simulation, multiple payouts, input tax credit, slab-based tax computation. Rates in presets are examples.
