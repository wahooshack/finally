---
phase: 03-trading
plan: 01
subsystem: trading
tags: [fastapi, sqlite, nextjs, playwright, trade]

requires:
  - phase: 02-watchlist
    provides: run_mutation write path, watchlist routes, price cache and freshness predicate
provides:
  - ExecutionQuote and MarketData.capture_quote (one snapshot per fill)
  - apply_trade with Rejected/Executed values, shared later by chat
  - POST /api/portfolio/trade stored through operation_requests
  - Trade panel with inline outcome region and single-attempt placeTrade
affects: [03-02, 03-03, 03-04, 03-06, phase-05-chat]

actuals:
  tokens: 14000
  tasks: 1
  commits: 1

plan_head_before: ba86941009c88ab0ed391461101a316c76742e35
plan_head_after: dc463607b313ebb9c9cbf2247d4e728f73826ff1
commits: 1

tech-stack:
  added: []
  patterns:
    - "Business rejection returned as a value; all checks run before the first write"
    - "One capture_quote inside the mutate closure, no await inside the transaction"
    - "placeTrade makes one attempt and rejects on network failure so a same-ID resend wraps it"

key-files:
  created:
    - backend/app/portfolio/__init__.py
    - backend/app/portfolio/trading.py
    - backend/app/api/portfolio.py
    - backend/tests/portfolio/__init__.py
    - backend/tests/portfolio/test_trading.py
    - frontend/lib/portfolio-sync.ts
    - frontend/components/TradePanel.tsx
    - test/tests/trade.fixture.spec.ts
  modified:
    - backend/app/market/service.py
    - backend/app/main.py
    - frontend/lib/types.ts
    - frontend/app/page.tsx
    - test/tests/layout.spec.ts

key-decisions:
  - "Trade timestamps (executed_at, updated_at) come from the capture's own clock reading so stored times agree with the quote"
  - "Trade panel has no form element; Enter submits nothing (UI-SPEC decision 6)"
  - "watchlist_added is in Executed from the start but always false; 03-02 adds the held-but-unwatched insert"

requirements-completed: [TRADE-01, TRADE-02, TRADE-03]

coverage:
  - id: D1
    description: "Buy and sell from the trade bar with the real outcome shown inline, and rejected trades showing their reason and changing nothing"
    requirement: TRADE-01
    verification:
      - kind: e2e
        ref: "test/tests/trade.fixture.spec.ts#buys and sells from the trade bar and reads each outcome"
        status: pass
      - kind: unit
        ref: "backend/tests/portfolio/test_trading.py"
        status: pass
    human_judgment: false
  - id: D2
    description: "Trade panel visual fit (112px frame, two-line message region, shapes alongside colour)"
    verification:
      - kind: e2e
        ref: "test/tests/layout.spec.ts"
        status: pass
    human_judgment: true
    rationale: "Visual polish of the message region is not asserted by a test"

duration: 60min
completed: 2026-12-03
status: complete
---

# Phase 3 Plan 1: Trade tracer Summary

**One trade path from the Trade panel through POST /api/portfolio/trade, a single write transaction with a captured quote, back to an inline outcome message**

## Performance

- **Duration:** about 60 min
- **Completed:** 2026-12-03T19:00:07Z
- **Tasks:** 1 (tracer)
- **Files modified:** 13

## Accomplishments
- `MarketData.capture_quote` builds an immutable `ExecutionQuote` from a single cache snapshot, legal inside the write transaction (memory only).
- `apply_trade` follows the PLAN 6 check order (ticker state, quote freshness, cash/shares), returns `Rejected` with the exact UI-SPEC detail text, and writes position, cash, trades row and one `state_version` bump; exact liquidation deletes the row.
- `POST /api/portfolio/trade` with a strict request model runs through `run_mutation`, so same-ID retries replay the stored response and rejections are stored too.
- `TradePanel` replaces the placeholder: no form, one always-mounted alert region with success/error tone, shape plus text.
- Backend: 398 tests pass, ruff clean. Frontend: 241 unit tests pass, typecheck clean. Playwright: 3 trade fixture tests and 25 layout/header/fresh-start tests pass.

## Task Commits

1. **Task 1: Buy and sell from the trade bar end to end** - `dc46360` (feat)

## Decisions Made
See key-decisions. The plan's tracer gate was satisfied by re-running the automated verify end to end (all four commands exit 0) before finishing.

## Deviations from Plan

None - plan executed exactly as written. One of my own unit-test cases first used a buy of exactly the whole cash balance (10,000 at 100 x 100), which correctly executes under the strict `<=` rule; the test quantity was changed to 101 to hit `insufficient_cash`. Not a code change.

## Issues Encountered
None.

## Known Stubs
None. `watchlist_added` is always false by plan design until 03-02.

## Threat Flags
None beyond the plan's threat model.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
03-02 can harden the precision guards and add the held-but-unwatched watchlist insert on top of `apply_trade`; 03-06 can wrap `placeTrade` in a same-ID resend.

## Self-Check: PASSED
- Created files exist; commit `dc46360` is on this branch.
