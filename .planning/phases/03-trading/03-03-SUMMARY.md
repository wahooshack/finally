---
phase: 03-trading
plan: 03
subsystem: portfolio
tags: [fastapi, sqlite, valuation, pytest]

requires:
  - phase: 03-trading
    provides: POST /api/portfolio/trade (03-01), CacheSnapshot and quote_fields (phase 1-2)
provides:
  - value_portfolio, the pure PLAN 6 valuation reused by snapshots (Phase 4) and chat context (Phase 5)
  - valuation_cases.json, the case table shared with the frontend valuation test of 03-04
  - read_portfolio and GET /api/portfolio with the PLAN 8 contract
affects: [03-04, 03-02, phase-04-snapshots, phase-05-chat]

actuals:
  tokens: 9000
  tasks: 2
  commits: 4

plan_head_before: 28c91ef3588a5f030a0b102524e984cb2295ae83
plan_head_after: 7e2fe17145c5334b2ac7b8a409107c02c24a5c8d
commits: 4

tech-stack:
  added: []
  patterns:
    - "Valuation is one pure function over one CacheSnapshot; the route takes the snapshot once after the database read"
    - "Business rules written once as a JSON case table that pytest and Vitest both assert"

key-files:
  created:
    - backend/app/portfolio/valuation.py
    - backend/tests/portfolio/valuation_cases.json
    - backend/tests/portfolio/test_valuation.py
    - backend/tests/api/test_portfolio.py
  modified:
    - backend/app/db/core.py
    - backend/app/api/portfolio.py

key-decisions:
  - "unrealized_pnl = market_value - quantity * avg_cost, the same formula the frontend uses (RESEARCH A3)"
  - "read_portfolio lives in app/db/core.py next to read_watchlist instead of a new reads module"
  - "as_of is the snapshot's clock reading, the instant the quote statuses were decided at"
  - "Each position row also carries quantity and avg_cost (PLAN 8 position shape), beside the nullable valuation fields and quote"

requirements-completed: [PORT-01, PORT-02, WATCH-03, TRADE-02]

coverage:
  - id: D1
    description: "GET /api/portfolio answers the PLAN 8 contract; a cash-only fresh start is fresh with total 10000.0 and profit 0.0"
    requirement: PORT-01
    verification:
      - kind: integration
        ref: "backend/tests/api/test_portfolio.py#TestContract"
        status: pass
    human_judgment: false
  - id: D2
    description: "Valuation keeps every holding, nulls instead of zero, aggregate unavailable > stale > fresh, totals null unless fresh"
    requirement: PORT-02
    verification:
      - kind: unit
        ref: "backend/tests/portfolio/test_valuation.py (8 shared cases)"
        status: pass
      - kind: integration
        ref: "backend/tests/api/test_portfolio.py#test_stale_quote_keeps_indicative_values_and_nulls_the_totals"
        status: pass
    human_judgment: false
  - id: D3
    description: "A held ticker removed from the watchlist keeps streaming, keeps its session baseline, replays/404s correctly and is dropped after the full sell"
    requirement: WATCH-03
    verification:
      - kind: integration
        ref: "backend/tests/api/test_portfolio.py#TestHeldRemoval"
        status: pass
    human_judgment: false
  - id: D4
    description: "Partial sell keeps the position row in place with the residual quantity"
    requirement: TRADE-02
    verification:
      - kind: integration
        ref: "backend/tests/api/test_portfolio.py#test_partial_sell_keeps_the_row_in_place"
        status: pass
    human_judgment: false

duration: 25min
completed: 2026-12-03
status: complete
---

# Phase 3 Plan 03: Portfolio Read and Valuation Summary

**Pure `value_portfolio` over one quote snapshot (fresh/stale/unavailable aggregate, null totals unless every holding is fresh) behind `GET /api/portfolio`, with the rules held in a JSON case table shared with the frontend.**

## Performance

- **Duration:** about 25 min
- **Tasks:** 2 (both TDD)
- **Files modified:** 6 (4 created, 2 modified)

## Accomplishments

- `value_portfolio(cash, positions, snap)` sorts by ticker, keeps every holding, values stale holdings indicatively, nulls the four valuation fields without a quote, and returns `total_value` and `profit` only when the aggregate is fresh. Totals use `math.fsum`.
- `valuation_cases.json` holds eight cases (cash only, gain, gain plus loss, stale, unavailable, stale plus unavailable, fractional 0.30000000000000004 shares, out-of-order input); `test_valuation.py` is parametrized over every case and also checks each position's `quote` equals `quote_fields` and that the result serializes with `allow_nan=False`.
- `GET /api/portfolio` (sync route, threadpool) returns the PLAN 8 key order from `read_portfolio` (one read transaction) plus one snapshot.
- Held-removal is now proven with a real position: the source keeps the ticker after a reconcile pass (proved by waiting for an unheld sibling to drop), baseline and session change are unchanged by the remove, the quote turns fresh again on a new quote, the same request ID replays the stored 200, a new ID answers 404, and the full sell drops it from the source.

## Task Commits

1. **Task 1: Pure valuation and shared case table** - `ab499f7` (test, RED: stub fails on assertions), `59a5fcb` (feat, GREEN)
2. **Task 2: GET /api/portfolio and held-removal re-check** - `a538607` (test, RED: route answers 404), `7e2fe17` (feat, GREEN)

**Plan metadata:** committed as the docs commit following this file.

## Files Created/Modified

- `backend/app/portfolio/valuation.py` - `INITIAL_BALANCE`, `value_position`, `value_portfolio`
- `backend/tests/portfolio/valuation_cases.json` - shared case table (03-04 reads it from Vitest)
- `backend/tests/portfolio/test_valuation.py` - parametrized over the table
- `backend/app/db/core.py` - `read_portfolio`
- `backend/app/api/portfolio.py` - `GET /api/portfolio`; POST route and `TradeRequest` untouched
- `backend/tests/api/test_portfolio.py` - contract, null/stale rules, partial sell, held removal

## Decisions Made

See key-decisions. One addition beyond the plan text: each returned position also carries `quantity` and `avg_cost`, since the PLAN 8 example position has them and the plan's behaviour list names eight keys.

## Deviations from Plan

None - plan executed exactly as written.

## TDD Gate Compliance

Both tasks have a `test(03-03)` commit followed by a `feat(03-03)` commit. RED evidence: Task 1 failed 9/9 on assertions against a stub returning `{}`; Task 2 failed 6/6 on assertion (the route did not exist, so GET answered the 404 JSON). The semantic RED check was done by reading pytest output; `tdd_mode` is not enabled so the classifier was not run.

## Issues Encountered

None. Full backend suite: 413 passed; `ruff check app tests` clean. `test_portfolio.py` repeated three times with no flake.

## Known Stubs

None.

## Threat Flags

None. T-03-11 (partial valuation shown as complete) is covered by the stale, unavailable and stale-plus-unavailable cases and the API tests.

## Next Phase Readiness

03-04 can read `backend/tests/portfolio/valuation_cases.json` for the frontend valuation test. 03-02 can test and, if needed, fix the POST route in wave 3; this plan did not touch it.

## Self-Check: PASSED

- Files found: valuation.py, valuation_cases.json, test_valuation.py, test_portfolio.py, core.py, portfolio.py
- Commits found: ab499f7, 59a5fcb, a538607, 7e2fe17
- Acceptance greps: `math.fsum` 1, forbidden imports in valuation.py 0, `def read_portfolio` 1, `value_portfolio` in api/portfolio.py 2
