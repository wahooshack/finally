---
phase: 03-trading
plan: 02
subsystem: trading
tags: [trading, sqlite, precision, watchlist, fastapi]
requires:
  - phase: 03-trading
    provides: "03-01 tracer apply_trade and POST /api/portfolio/trade; 03-03 GET /api/portfolio"
provides:
  - "insert_watch_row shared by add_to_watchlist and apply_trade"
  - "invalid_quantity rejection (precision and finiteness guards)"
  - "Automatic watchlist relist for a buy of a held-but-unwatched ticker, one version bump"
  - "backend/tests/api/test_trade.py route contract tests"
affects: [03-06, 05-chat]
tech-stack:
  added: []
  patterns: ["_fill computes every new value before any write; exact comparisons, no tolerance"]
key-files:
  created:
    - backend/tests/api/test_trade.py
  modified:
    - backend/app/portfolio/trading.py
    - backend/app/db/mutations.py
    - backend/tests/portfolio/test_trading.py
key-decisions:
  - "A precision or non-finite rejection is a stored 400 with code invalid_quantity and the UI-SPEC text; chat must list the same code."
  - "Precision is checked after cash and shares, so a too-large tiny order is still insufficient_cash or insufficient_shares first."
requirements-completed: [TRADE-01, TRADE-02, TRADE-03, TRADE-04, PLAT-04]
duration: 40 min
completed: 2026-12-03
status: complete
actuals:
  tokens: 21000
  tasks: 2
  commits: 3
commits: 3
plan_head_before: c151cce978d9d0d0196a7cf96454dc1420cb1a5b
plan_head_after: 1d3c13d39f5714f51dee61c7553feeec5660a8d7
coverage:
  - deliverable: "Check order, precision guards, residuals and held-but-unwatched relist"
    human_judgment: false
    verification:
      - kind: test
        ref: "backend/tests/portfolio/test_trading.py"
        status: pass
  - deliverable: "Trade route contract: 200 body, stored 400, 409, 422, 503, rollback, 403"
    human_judgment: false
    verification:
      - kind: test
        ref: "backend/tests/api/test_trade.py"
        status: pass
---

# Phase 3 Plan 02: Trade rules and route contract Summary

**Exact trade arithmetic (invalid_quantity guards, exact liquidation with kept residuals), an automatic watchlist relist for held-but-unwatched buys, and 44 route tests pinning every PLAN 8 status of POST /api/portfolio/trade.**

## Accomplishments

- `insert_watch_row` factored out of `add_to_watchlist` (contract unchanged); `apply_trade` uses it so a buy of a held, unwatched ticker relists it last in the same transaction with `watchlist_added` true and exactly one `state_version` bump.
- `_fill` in `trading.py` computes new quantity, average, cash and total before any write and rejects with `invalid_quantity` when cash or quantity would stay numerically unchanged or any value is non-finite. Comparisons are strict; deletion only on `quantity == held`.
- Matrix test over side x ticker state x quote status x fitting amount proves the PLAN 6 order, with every rejection leaving the four tables identical and every detail at most 69 characters for a ten-letter ticker.
- Route tests: 200 body keys, stored 400 replay after a state change, spelling-equal replay with one trade row, 409 cases, 27 parametrized 422 cases, 503 then single fill, trigger rollback (including after a relist), foreign Origin 403.

## Task Commits

1. Task 1 RED: `54905a2` test(03-02) failing precision and relist tests (7 failures, all on the intended assertions)
2. Task 1 GREEN: `32ffa19` feat(03-02) precision guards and relist
3. Task 2: `1d3c13d` test(03-02) route contract tests

## TDD Gate Compliance

Task 1: RED commit precedes GREEN. Task 2 tests passed on first run because the 03-01 tracer route and request model already satisfied the contract; no production change was needed, so there is no RED for it (characterization tests, noted as a deviation below).

## Deviations from Plan

**1. [Info] Task 2 produced no production change.** The tracer's `TradeRequest` and POST handler already met every case, so `backend/app/api/portfolio.py` is untouched and Task 2 has no failing-first commit. All 44 tests pass.

**Total deviations:** 0 auto-fixed, 1 informational. **Impact:** none.

## Verification

- `uv run pytest tests/portfolio/test_trading.py tests/db/test_mutations.py tests/api/test_watchlist_mutations.py -q`: 131 passed
- `uv run pytest tests/api/test_trade.py -q`: 44 passed
- `uv run pytest -q`: 520 passed; `uv run ruff check app tests`: clean
- Acceptance greps: `def insert_watch_row` 1, `insert_watch_row` in trading.py 2, `invalid_quantity` 1, transaction statements or async in trading.py 0

## Known Stubs

None.

## Threat Flags

None. T-03-07 and T-03-08 are mitigated and tested; T-03-06 has its foreign-Origin test on this route.

## Self-Check: PASSED

Files exist (`backend/tests/api/test_trade.py`, `backend/app/portfolio/trading.py`, `backend/app/db/mutations.py`); commits 54905a2, 32ffa19, 1d3c13d are on this branch.
