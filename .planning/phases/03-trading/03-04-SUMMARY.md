---
phase: 03-trading
plan: 04
subsystem: ui
tags: [react, typescript, vitest, playwright, portfolio, valuation, sse]

requires:
  - phase: 03-trading
    provides: "03-01 placeTrade, 03-03 GET /api/portfolio, 03-09 formats, reducer, heldStore and quote seeding"
provides:
  - "Pure frontend valuation (rowValues, aggregateStatus, stableSum, valuePortfolio, headerTotal, headerCash) proven against backend/tests/portfolio/valuation_cases.json"
  - "Guarded portfolioStore fed by GET /api/portfolio with 3 s single-loop retry, quote seeding and heldStore"
  - "Header Total and Cash as real text, blank with a spoken reason unless every holding is effectively fresh"
  - "isDisplayed reads the real held set, so a held ticker off the watchlist keeps streaming"
affects: [03-05, 03-06, 03-07, 03-10]

actuals:
  tokens: 9500
  tasks: 3
  commits: 4

tech-stack:
  added: []
  patterns:
    - "Shared case table read at test run time with readFileSync, never imported"
    - "Neumaier compensated sum mirrors the backend math.fsum"
    - "Store wiring modelled on watchlist-sync: mount token, generation guard, one retry timer"

key-files:
  created:
    - frontend/lib/valuation.ts
    - frontend/lib/valuation.test.ts
    - test/tests/portfolio-header.fixture.spec.ts
  modified:
    - frontend/lib/portfolio-sync.ts
    - frontend/lib/watchlist-sync.ts
    - frontend/components/WatchlistPanel.tsx
    - frontend/components/Header.tsx
    - test/tests/layout.spec.ts

key-decisions:
  - "placeTrade reloads portfolio and watchlist fire-and-forget (void), so the trade answer is not delayed by the refetch"
  - "startPortfolio also resets heldStore to empty, matching the reset of the portfolio state it derives from"
  - "Header value spans carry no aria-label; a blank value is an aria-hidden -- plus an sr-only reason and a title"

requirements-completed: [PORT-01, WATCH-03]

plan_head_before: c151cce978d9d0d0196a7cf96454dc1420cb1a5b
plan_head_after: 4f294f64ba36bda82f7e80faed92db61cfe7bae2

coverage:
  - id: D1
    description: "Frontend valuation reproduces every backend case within 1e-8 and sums with a compensated sum"
    requirement: PORT-01
    verification:
      - kind: unit
        ref: "frontend/lib/valuation.test.ts"
        status: pass
    human_judgment: false
  - id: D2
    description: "Guarded portfolio store with retry, quote seeding and held set"
    requirement: PORT-01
    verification:
      - kind: e2e
        ref: "test/tests/portfolio-header.fixture.spec.ts"
        status: pass
    human_judgment: false
  - id: D3
    description: "Header Total and Cash live, blank with spoken reason when a holding is not fresh"
    requirement: PORT-01
    verification:
      - kind: e2e
        ref: "test/tests/portfolio-header.fixture.spec.ts"
        status: pass
      - kind: e2e
        ref: "test/tests/layout.spec.ts and header.spec.ts (one-line 1024 x 768 checks)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Held ticker removed from the watchlist keeps its frames and feeds the header Total"
    requirement: WATCH-03
    verification:
      - kind: e2e
        ref: "test/tests/portfolio-header.fixture.spec.ts#a held ticker removed from the watchlist keeps feeding the total"
        status: pass
    human_judgment: false

duration: 25min
completed: 2026-12-03
status: complete
---

# Phase 3 Plan 04: Portfolio Store, Valuation and Live Header Summary

**Frontend valuation proven against the backend case table, a guarded GET /api/portfolio store, and a header Total and Cash that follow the SSE stream and go blank with a spoken reason unless every holding is freshly priced.**

## Performance

- **Duration:** about 25 min
- **Tasks:** 3
- **Files modified:** 8 (3 created, 5 modified)

## Accomplishments
- `valuation.ts` matches `valuation_cases.json` (one test per case) with a Neumaier sum; `headerTotal` / `headerCash` produce the UI-SPEC texts.
- `portfolio-sync.ts` holds the portfolio behind the version, generation and mount guards, retries every 3 s in one loop, seeds quotes from `positions[].quote`, publishes `heldStore` and prunes series.
- `placeTrade` reloads portfolio and watchlist after every answer except a 4xx or 503 and after a network failure, which is rethrown unchanged.
- Header Total and Cash are real adjacent text; the old `aria-label` blocker is gone.
- `isDisplayed` uses the real held set, replacing the Phase 2 empty constant.

## Task Commits

1. **Task 1 RED: valuation tests** - `b1dac0c` (test)
2. **Task 1 GREEN: valuation.ts** - `1d312c8` (feat)
3. **Task 2: portfolio store wiring** - `7eabd84` (feat)
4. **Task 3: header and held tickers** - `4f294f6` (feat)

## Files Created/Modified
- `frontend/lib/valuation.ts` - rowValues, aggregateStatus, stableSum, valuePortfolio, headerTotal, headerCash
- `frontend/lib/valuation.test.ts` - shared-case-table and header text tests
- `frontend/lib/portfolio-sync.ts` - portfolioStore, startPortfolio, refetchPortfolio, restartPortfolio, onPortfolioVersion, placeTrade
- `frontend/lib/watchlist-sync.ts` - isDisplayed over heldStore
- `frontend/components/WatchlistPanel.tsx` - mount effect also starts the portfolio
- `frontend/components/Header.tsx` - TotalSlot and CashSlot
- `test/tests/portfolio-header.fixture.spec.ts` - 4 header scenarios on the fixture app
- `test/tests/layout.spec.ts` - routes a cash-only portfolio and expects `$10,000.00`

## Decisions Made
See key-decisions. `restartPortfolio` and `onPortfolioVersion` are exported but not yet called; stream-client wiring is 03-05 per the plan.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
- The first fixture E2E run timed out on the 60 s web server start because uv created the backend venv for the fresh worktree. A rerun with the venv present passed; no code change.

## Verification Results
- `npm --prefix frontend test`: 15 files, 300 tests passed; `npm --prefix frontend run typecheck` clean.
- `E2E_FIXTURE=1 bash test/run-local.sh portfolio-header.fixture.spec.ts`: 4 passed.
- `bash test/run-local.sh layout.spec.ts header.spec.ts`: 22 passed.
- Regression: `trade.fixture.spec.ts` and `degraded.fixture.spec.ts`: 6 passed.
- All task acceptance greps passed (HELD constant 0, `aria-label={hint}` 0, `startPortfolio` 2, no import cycle, no swallowed network rejection).
- Nothing listens on ports 8010 or 8011 afterwards.

## Known Stubs
None.

## Threat Flags
None. T-03-12 mitigated: headerTotal blanks unless every holding's effective status (server status and local 60 s age) is fresh.

## Next Phase Readiness
Ready for 03-05 (Positions panel, restart and feed_status hooks calling `restartPortfolio` and `onPortfolioVersion`).

## Self-Check: PASSED

---
*Phase: 03-trading*
*Completed: 2026-12-03*
