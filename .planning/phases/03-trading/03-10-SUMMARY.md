---
phase: 03-trading
plan: 10
subsystem: frontend
tags: [trading, positions, sell-all, focus, a11y]
requires: [03-05, 03-06, 03-07]
provides: [sellAll, position-sell-all-{T}]
affects: [frontend/components/PositionRow.tsx, frontend/components/PositionsPanel.tsx, frontend/lib/portfolio-sync.ts]
tech-stack:
  added: []
  patterns: [remembered-focus-row with focusAfterRemoval, shared trade store for pending state]
key-files:
  created: []
  modified:
    - frontend/components/PositionRow.tsx
    - frontend/components/PositionsPanel.tsx
    - frontend/lib/portfolio-sync.ts
    - frontend/lib/portfolio-state.test.ts
    - test/tests/positions.fixture.spec.ts
decisions:
  - "Sell all reads the quantity from the last applied portfolioStore holding and sends it through executeTrade unchanged, so the server sees an exact full liquidation"
  - "Focus is remembered per row with onFocus/onBlur on the tbody; the move only happens when document.activeElement is body, because a removed element is not reliably blurred"
status: complete
commits: 1
plan_head_before: 81b2c59353d05870eba81e4cf4192e7743e21c45
plan_head_after: f1f6494015fc414ef67a28e54352093bc684fca0
actuals:
  tokens: 6000
  tasks: 1
  commits: 1
requirements-completed: [TRADE-02]
duration: 25min
completed: 2026-12-03
---

# Phase 3 Plan 10: Sell all Summary

Sell all on each Positions row closes a position with the exact stored quantity, sharing the trade bar's pending state, same-ID resend and message region.

## What was built

- `sellAll(ticker)` in `portfolio-sync.ts`: finds the holding in the last applied portfolio and calls `executeTrade(ticker, "sell", holding.quantity, ticker)`. The number is never formatted, so 0.1 + 0.2 posts `0.30000000000000004`.
- `PositionRow.tsx`: a fifth cell with a 64 x 32px `position-sell-all-{T}` button (`Sell all`, `Selling` while it is the pressed one). Accessible name `Sell all {T}`, `aria-disabled` while any trade is pending or the effective status is not fresh, click stops propagation. The sub-row now spans 5 columns.
- `PositionsPanel.tsx`: 64px column and a visually hidden `Action` header; remembers the focused row and, when it leaves the list, moves focus with `focusAfterRemoval` to the next row's `position-select-{T}`, else the previous, else `trade-ticker`.
- Tests: Vitest check that the double survives JSON; four fixture E2E scenarios (0.1 + 0.2 close, pending and focus hand-off, stale pause, 503 busy).

## Verification

- `npm --prefix frontend test`: 17 files, 365 tests passed.
- `npm --prefix frontend run typecheck`: exit 0.
- `E2E_FIXTURE=1 bash test/run-local.sh positions.fixture.spec.ts held.fixture.spec.ts`: 11 passed (4 new, 7 existing). No server left listening on 8010-8013.

## Deviations from Plan

None - plan executed exactly as written. Test (5) buys 0.1 and 0.2 through `request.post` then reloads, as specified; a shared `openHolding` helper was added to the spec to avoid repeating the reload and publish steps.

## Known Stubs

None.

## Threat Flags

None. T-03-18 is mitigated: the exact stored double is posted and the 0.1 + 0.2 E2E proves a clean close.

## Self-Check: PASSED

- Commit f1f6494 exists on the worktree branch.
- All five modified files are committed.
