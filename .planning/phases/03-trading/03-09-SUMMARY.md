---
phase: 03-trading
plan: 09
subsystem: ui
tags: [typescript, vitest, intl, reducer, tdd]

requires:
  - phase: 03-trading
    provides: "03-01 trade tracer (TradeResponse, existing watchlist-state reducer pattern)"
provides:
  - "formatUsd, formatSignedUsd, formatPnl, formatQuantity"
  - "Holding, PortfolioPosition, PortfolioResponse types"
  - "reducePortfolio with version and generation guards, heldTickers"
  - "heldStore and seedPositionQuotes in market-store"
affects: [03-04, 03-05, 03-06, 03-07, 03-10]

actuals:
  tokens: 7500
  tasks: 2
  commits: 4
plan_head_before: 28c91ef3588a5f030a0b102524e984cb2295ae83
plan_head_after: cfa34dd57b87f66ec0732e45a3c11cc296764ccb
commits: 4

tech-stack:
  added: []
  patterns:
    - "Portfolio reducer mirrors reduceList: same-object return on discarded events, restart raises generation and clears only the version"
    - "Display formats use Intl.NumberFormat only and never alter the stored number"

key-files:
  created:
    - frontend/lib/portfolio-state.ts
    - frontend/lib/portfolio-state.test.ts
  modified:
    - frontend/lib/format.ts
    - frontend/lib/format.test.ts
    - frontend/lib/types.ts
    - frontend/lib/market-store.ts

key-decisions:
  - "usdIndex judges the $1,000,000 cents cutoff on Math.round(abs*100)/100, matching Intl's rounding of 999999.995 to 1,000,000"
  - "signDisplay 'negative' for formatUsd and 'exceptZero' for the signed formats, so a value that rounds to zero is unsigned"

patterns-established:
  - "Pure reducer modules contain no fetch, React or store access; wiring lives in *-sync.ts"

requirements-completed: [PORT-01, PORT-02]

coverage:
  - id: D1
    description: "Money and quantity formats per UI-SPEC (formatUsd, formatSignedUsd, formatPnl, formatQuantity)"
    requirement: "PORT-01"
    verification:
      - kind: unit
        ref: "frontend/lib/format.test.ts#formatUsd,formatSignedUsd,formatPnl,formatQuantity"
        status: pass
    human_judgment: false
  - id: D2
    description: "Guarded portfolio reducer, held set and quote seeding, with PLAN 8 portfolio types"
    requirement: "PORT-02"
    verification:
      - kind: unit
        ref: "frontend/lib/portfolio-state.test.ts"
        status: pass
    human_judgment: false

duration: 12min
completed: 2026-12-03
status: complete
---

# Phase 3 Plan 09: Portfolio formats and guarded reducer Summary

**Intl-based USD/PnL/quantity formats and a pure version- and generation-guarded portfolio reducer with held set and non-overwriting quote seeding, ready for 03-04 to wire.**

## Performance

- **Duration:** 12 min
- **Tasks:** 2
- **Files modified:** 6 (2 created, 4 modified)

## Accomplishments
- `formatUsd`, `formatSignedUsd`, `formatPnl`, `formatQuantity` in `format.ts`; cents drop from $1,000,000 up, rounded zero is unsigned, quantities up to 8 decimals with a `<0.00000001` cue.
- `Holding`, `PortfolioPosition`, `PortfolioResponse` types with PLAN 8 field names.
- `reducePortfolio` discards lower versions and other generations (same object returned), sets `loadFailed` before the first load and `stale` after it while keeping cash and positions, and a restart raises the generation and clears only the version. Stored numbers are exactly as the API sent them.
- `heldTickers`, `heldStore`, and `seedPositionQuotes` (`??=` rule, never overwrites a streamed quote).

## Task Commits

1. **Task 1: Money and quantity formats** - `abced10` (test, RED), `e0fc41e` (feat, GREEN)
2. **Task 2: Portfolio types, guarded reducer, held set, quote seeding** - `25ee981` (test, RED), `cfa34dd` (feat, GREEN)

## TDD Gate Compliance

- RED 1: format tests failed with `formatQuantity is not a function` (26 of 48 failed; the 22 existing tests passed). The new exports did not exist, so the failures are TypeErrors rather than value assertions.
- RED 2: `portfolio-state.test.ts` failed with `Cannot find module './portfolio-state'` because the module is new. Semantic assessment: both failures are for the intended reason (the planned symbols are absent); no syntax or fixture fault.
- GREEN: both targets pass. No REFACTOR commit was needed.
- The `gsd_run check tdd-red-evidence` classifier was not run; the plan type is `execute` with per-task `tdd="true"`, not a `type: tdd` plan.

## Files Created/Modified
- `frontend/lib/format.ts` - four new money and quantity formatters
- `frontend/lib/format.test.ts` - behaviour cases for each
- `frontend/lib/types.ts` - Holding, PortfolioPosition, PortfolioResponse
- `frontend/lib/portfolio-state.ts` - PortfolioState, PortfolioEvent, reducePortfolio, heldTickers (pure)
- `frontend/lib/portfolio-state.test.ts` - reducer, held set and seeding tests (16)
- `frontend/lib/market-store.ts` - heldStore, seedPositionQuotes

## Decisions Made
- The $1,000,000 cents cutoff uses `Math.round(abs * 100) / 100`, because `toFixed(2)` gives 999999.99 for 999999.995 while Intl rounds it to 1,000,000.00; the formatter and the cutoff must agree.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None. `npm ci` in the fresh worktree took several minutes.

## Verification
- `npm --prefix frontend test -- format`: 48 passed
- `npm --prefix frontend test -- portfolio-state`: 16 passed
- `npm --prefix frontend run typecheck`: no errors
- Full frontend suite: 14 files, 283 tests passed
- Acceptance greps: `formatQuantity` export 1, `<0.00000001` present, `heldStore` 1, `PortfolioResponse` 1, `fetch(`/`from "react"` in portfolio-state.ts 0

## Known Stubs
None.

## Threat Flags
None. T-03-13 mitigated: lower versions and other generations are discarded and unit-tested.

## Next Phase Readiness
03-04 can wire `reducePortfolio`, `heldStore` and `seedPositionQuotes` into `portfolio-sync.ts` and the header.

## Self-Check: PASSED
- Files exist: portfolio-state.ts, portfolio-state.test.ts, format.ts, types.ts, market-store.ts
- Commits abced10, e0fc41e, 25ee981, cfa34dd present on this branch
