---
phase: 03-trading
plan: 07
subsystem: ui
tags: [watchlist, selection, holdings, vitest, playwright]

requires:
  - phase: 03-trading
    provides: heldStore, PositionsPanel row select, trade bar outcomes (03-05, 03-06)
provides:
  - Held-aware resolveSelection, otherTabChange and outcomeMessage
  - removedAnnouncement and chartSwitchAnnouncement helpers
  - Selection reconcile driven by a heldStore subscription in watchlist-sync
  - held.fixture.spec.ts browser coverage for held removal, re-buy and chart fallback
affects: [03-10 Sell all (re-runs held.fixture.spec.ts)]

actuals:
  tokens: 9500
  tasks: 2
  commits: 3
plan_head_before: 66d78dec2c711149be3b7e93c86897b984dc5c0c
plan_head_after: cb1c64b6d3f673820fdc404e03b48cedadf91740

tech-stack:
  added: []
  patterns:
    - "Cross-store coupling through a shared store subscription (heldStore) rather than importing the other sync module"

key-files:
  created:
    - test/tests/held.fixture.spec.ts
  modified:
    - frontend/lib/watchlist-state.ts
    - frontend/lib/watchlist-state.test.ts
    - frontend/lib/watchlist-sync.ts
    - frontend/lib/watchlist-sync.test.ts

key-decisions:
  - "The chart-switch announcement is made only by the heldStore-driven reconcile, not by a fallback after a watchlist removal, which keeps its Phase 2 announcements"
  - "A selection that goes from none to the first holding (empty watchlist) is silent: nothing was switched away from"

patterns-established:
  - "watchlist-sync subscribes to heldStore in startWatchlist and unsubscribes in its cleanup"

requirements-completed: [WATCH-03, WATCH-06, TRADE-04]

coverage:
  - id: D1
    description: "Removing a held ticker shows '{T} removed. You still hold it.', announces it, and keeps its Positions row, stream and chart"
    requirement: WATCH-03
    verification:
      - kind: e2e
        ref: "test/tests/held.fixture.spec.ts#a held ticker leaves the watchlist but keeps its position, stream and chart"
        status: pass
      - kind: unit
        ref: "frontend/lib/watchlist-sync.test.ts#held tickers"
        status: pass
    human_judgment: false
  - id: D2
    description: "Selection keeps a listed or held ticker, else first listed, first holding, none; runs after every watchlist and portfolio change"
    requirement: WATCH-06
    verification:
      - kind: unit
        ref: "frontend/lib/watchlist-state.test.ts#resolveSelection"
        status: pass
      - kind: e2e
        ref: "test/tests/held.fixture.spec.ts#selling the last share of an unwatched selected ticker switches the chart at once"
        status: pass
    human_judgment: false
  - id: D3
    description: "Buying a held but unwatched ticker reads 'Added to watchlist.' and the row returns last with no chart change"
    requirement: TRADE-04
    verification:
      - kind: e2e
        ref: "test/tests/held.fixture.spec.ts#buying a held but unwatched ticker puts it back last without moving the chart"
        status: pass
    human_judgment: false

duration: 22min
completed: 2026-12-03
status: complete
---

# Phase 3 Plan 07: Held-aware watchlist selection Summary

**A held ticker removed from the watchlist keeps its chart, stream and Positions row, the selection falls back listed then held then none after every watchlist or portfolio change, and a re-buy puts the row back.**

## Performance

- **Duration:** 22 min
- **Tasks:** 2
- **Files modified:** 5 (1 created)

## Accomplishments
- `resolveSelection(selected, tickers, held)`, `otherTabChange(..., held)` and `outcomeMessage(..., held?)` know about holdings; `removedAnnouncement` and `chartSwitchAnnouncement` added.
- `watchlist-sync.ts` resolves selection against `heldStore`, uses the held variants on removal, and subscribes a `reconcileSelection` to `heldStore` so selling the last share of an unlisted selected ticker switches the chart at once with `Chart switched to {T}.`.
- Three fixture E2E tests prove held removal, re-buy and the chart fallback in the browser.

## Task Commits

1. **Task 1: held-aware rules (TDD)** - `53988b1` (test, RED: 8 failed), `49b0d8b` (feat, GREEN: 72 passed)
2. **Task 2: reconcile and browser coverage** - `cb1c64b` (feat)

## Files Created/Modified
- `frontend/lib/watchlist-state.ts` - held-aware pure rules and the two announcement helpers
- `frontend/lib/watchlist-state.test.ts` - existing cases moved to the new signatures, held cases added
- `frontend/lib/watchlist-sync.ts` - held-aware get/afterRemove, `reconcileSelection`, heldStore subscription
- `frontend/lib/watchlist-sync.test.ts` - seven held cases
- `test/tests/held.fixture.spec.ts` - three fixture E2E tests

## Decisions Made
- Chart-switch announcement only from the holding-change reconcile (per plan); a none-to-first-holding selection is silent.
- The plan's step (1) and (2) "continuing" scenarios are separate tests sharing one setup helper, giving the three tests the acceptance criteria count.

## Deviations from Plan

None - plan executed exactly as written.

## Verification

- `npm --prefix frontend test -- watchlist` : 136 passed; full frontend suite 364 passed.
- `E2E_FIXTURE=1 bash test/run-local.sh held.fixture.spec.ts` : 3 passed.
- `bash test/run-local.sh tab-sync.spec.ts chart.spec.ts watchlist-remove.spec.ts` : 46 passed.
- Acceptance greps: old `resolveSelection` signature 0, `You still hold it` 2, `heldStore.subscribe` 1, `./portfolio-sync` import 0.
- No server left listening on 8010 or 8011.

## Issues Encountered

None. `npm ci` and `uv sync` in the fresh worktree took a few minutes before the first test run.

## Known Stubs

None.

## Next Phase Readiness

Ready for 03-10 (Sell all), which re-runs `held.fixture.spec.ts`.

## Self-Check: PASSED

- `test/tests/held.fixture.spec.ts` present; commits 53988b1, 49b0d8b, cb1c64b are ancestors of HEAD.

---
*Phase: 03-trading*
*Completed: 2026-12-03*
