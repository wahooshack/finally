---
phase: 01-live-watchlist
plan: 06
subsystem: market-data
tags: [fastapi, feed-status, market-mode, health, watchlist, simulator, massive]

requires:
  - phase: 01-live-watchlist
    provides: "01-04 PriceCache(clock), CacheSnapshot, quote_fields, sse_entry; 01-02 create_app skeleton and read_tracked_tickers"
provides:
  - "MarketDataSource.market_mode and abstract feed_status on both sources"
  - "MarketData service (session_id, market_mode, feed_status, start, stop, snapshot, tickers, statuses, sse_payload)"
  - "GET /api/health with exactly status, market_mode, feed_status, session_id, from memory only"
  - "GET /api/watchlist with state_version, feed_status and items carrying 13 keys (ticker, added_at, 11 quote fields)"
affects: [01-07, 01-08, 01-09, trading, portfolio]

actuals:
  tokens: 7900
  tasks: 2
  commits: 4
plan_head_before: 91f0a16be258d373d15cdc62638c3fbb99b957db
plan_head_after: ce0e08761d813de405b5986999bea335bb410378

tech-stack:
  added: []
  patterns:
    - "Source status is a private field set by the loop outcome; MarketData delegates, it does not infer"
    - "Routes take MarketData, build a response from one snapshot, and the health route is async and touches no database"

key-files:
  created:
    - backend/app/market/service.py
    - backend/tests/api/__init__.py
    - backend/tests/api/test_health.py
    - backend/tests/api/test_watchlist.py
  modified:
    - backend/app/market/interface.py
    - backend/app/market/simulator.py
    - backend/app/market/massive_client.py
    - backend/app/main.py
    - backend/app/api/health.py
    - backend/app/api/watchlist.py
    - backend/tests/market/test_simulator_source.py
    - backend/tests/market/test_massive.py
    - backend/CLAUDE.md

key-decisions:
  - "Simulator builds its GBMSimulator in __init__ (empty), so add_ticker works before start() and the None checks are gone"
  - "Massive empty-ticker poll sets healthy and makes no provider call; the NOT_AUTHORIZED switch to end-of-day mode leaves the status unchanged"
  - "MarketData.feed_status only delegates to the source; reconcile degradation is a later phase"

patterns-established:
  - "Test sources (silent, publish-once) live inside the test module, never in backend/app"

requirements-completed: [PLAT-03, WATCH-01, MKT-01]  # copied from the plan; mark-complete NOT run here, the orchestrator settles shared IDs (MKT-01 is declared by sibling plans)

coverage:
  - id: D1
    description: "Simulator and Massive sources expose market_mode and a feed_status that follows real step and poll outcomes"
    requirement: MKT-01
    verification:
      - kind: unit
        ref: "backend/tests/market/test_simulator_source.py::TestSimulatorFeedStatus; backend/tests/market/test_massive.py::TestMassiveFeedStatus"
        status: pass
    human_judgment: false
  - id: D2
    description: "GET /api/health returns exactly four fields and answers while another connection holds a write transaction"
    requirement: PLAT-03
    verification:
      - kind: integration
        ref: "backend/tests/api/test_health.py"
        status: pass
    human_judgment: false
  - id: D3
    description: "GET /api/watchlist matches the PLAN 8 contract: unavailable without quotes, fresh from the simulator, stale after 61 s keeping the price"
    requirement: WATCH-01
    verification:
      - kind: integration
        ref: "backend/tests/api/test_watchlist.py"
        status: pass
    human_judgment: false
  - id: D4
    description: "Held tickers are registered with the source at startup but not listed in the watchlist"
    requirement: MKT-01
    verification:
      - kind: integration
        ref: "backend/tests/api/test_watchlist.py::test_held_unwatched_ticker_is_tracked_but_not_listed"
        status: pass
    human_judgment: false

duration: 30min
completed: 2026-11-30
status: complete
---

# Phase 1 Plan 06: Feed Status, MarketData and the Health and Watchlist Contracts Summary

**Both market sources now report mode and a truthful starting/healthy/degraded feed status, and a MarketData service backs a four-field health route and a watchlist route that returns the 11 shared quote fields per item.**

## Performance

- **Duration:** about 30 min
- **Tasks:** 2 (each TDD: RED then GREEN)
- **Files modified:** 13 (4 created, 9 modified), exactly the plan's `files_modified`

## Accomplishments

- `MarketDataSource` gained `market_mode` and an abstract `feed_status`; a subclass without it cannot be instantiated (tested).
- Simulator: status starts `starting`, `healthy` after `start()`, `degraded` when a step raises (loop keeps running), healthy after the next good step. Its engine is built in `__init__`, so `add_ticker` works before `start()` and `start()` keeps such tickers.
- Massive: `starting` until the first poll finishes, `healthy` after a good poll or an empty-ticker poll (no provider call), `degraded` after a failure including a failure in end-of-day mode; the 403 switch to end-of-day does not degrade by itself. A failed poll does not move `fetched_at`.
- `MarketData` (service.py) and the lifespan in `create_app` register watchlist plus held tickers with the source at startup via the async `read_tracked`.
- `/api/health` returns exactly `status`, `market_mode`, `feed_status`, `session_id` from memory; `/api/watchlist` returns `state_version`, `feed_status` and ordered items with 13 keys.

## Task Commits

1. **Task 1 RED** - `6c645df` (test)
2. **Task 1 GREEN** - `b60f2e3` (feat)
3. **Task 2 RED** - `32db414` (test)
4. **Task 2 GREEN** - `ce0e087` (feat)

**Plan metadata:** the SUMMARY commit follows this file.

## TDD Evidence

- **Task 1 RED:** `uv run pytest tests/market -q` gave `13 failed, 141 passed`. Failures were `AttributeError` on `market_mode` / `feed_status`, the `TypeError` check for the abstract property (no TypeError raised), and `test_add_ticker_before_start_is_kept` (the old `add_ticker` was a no-op before `start()`). Semantic assessment: each failing test names the planned behavior and fails on that assertion or attribute, not on syntax, import or fixture errors. `test_quotes_stamped_with_cache_clock` and `test_failed_poll_does_not_move_fetched_at` passed already (characterization of existing behavior, kept as regression tests). The pytest text report is not one of the supported formats of `gsd_run check tdd-red-evidence`; the plan is `type: execute`, not `type: tdd`, so that classifier was not run.
- **Task 1 GREEN:** `uv run pytest tests/market -q` gave `154 passed`.
- **Task 2 RED:** `uv run pytest tests/api -q` gave `5 failed, 3 passed`: the health key-set and session-id assertions and the watchlist `feed_status`/`status`/key-set assertions. The 3 that already passed (write-lock contention, docs 404, held ticker tracked) cover behavior the skeleton already had and now guard it.
- **Task 2 GREEN:** `uv run pytest tests/api -q` gave `8 passed`.

## Verification Results (real runs)

- `cd backend && uv run pytest tests/market -q`: `154 passed`
- `cd backend && uv run pytest tests/api -q`: `8 passed`
- `cd backend && uv run pytest -q`: `187 passed` (baseline 164, +23 new)
- `cd backend && uv run ruff check app tests`: `All checks passed!`
- Acceptance greps: one `PriceCache(` in app (`main.py:30`, `PriceCache(clock)`); no `time.`, `clock` or `datetime` in `app/market/service.py` or `app/api`; no SQL or sqlite3 in `app/market`; `app/db` imports only `app.market.clock` from the market package.
- `test_factory.py` and `test_simulator.py` were not modified and pass.

## Decisions Made

- Kept `MarketData.feed_status` as a plain delegate to the source; the design's reconcile-error degradation belongs to the later reconcile-loop work and is not built here (plan interfaces say so).
- Empty-ticker Massive poll is checked after the client guard so a source that was never started still returns without touching status.

## Deviations from Plan

None - plan executed exactly as written. No file outside the plan's `files_modified` was changed.

## Issues Encountered

- The sandbox refused compound shell commands that mix `git` with `cd` or command substitution; commands were split into plain calls. The per-plan commit ledger file was written at `D:/projects/finally/.git/worktrees/agent-a552b47e474a74b42/gsd-plan-head-before-01-06` with the known base commit.
- `PytestDeprecationWarning` about the `event_loop_policy` fixture is pre-existing and unchanged.

## Known Stubs

None.

## Threat Flags

None. Health exposes exactly four fixed fields (T-01-14); the Massive log lines still log only the exception (T-01-15); health reads memory only and a test holds a write transaction while calling it (T-01-16).

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- 01-08 (stream) and 01-09 (header) can take `MarketData` and use `snapshot`, `tickers`, `statuses`, `sse_payload`, `feed_status`, `market_mode`, `session_id`. The stream router in `create_app` still takes the cache directly until 01-08.
- 01-07 can test against the `/api/watchlist` contract now present.

## Self-Check: PASSED

- Files exist: service.py, tests/api/__init__.py, test_health.py, test_watchlist.py, and the plan SUMMARY.
- Commits `6c645df`, `b60f2e3`, `32db414`, `ce0e087` are on this branch; `git rev-list --count 91f0a16..HEAD` is 4 before this SUMMARY commit.

---
*Phase: 01-live-watchlist*
*Completed: 2026-11-30*
