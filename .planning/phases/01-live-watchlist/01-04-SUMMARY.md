---
phase: 01-live-watchlist
plan: 04
subsystem: market-data
tags: [fastapi, sse, freshness, price-cache, clock, session-baseline]

requires:
  - phase: 01-live-watchlist
    provides: "01-02 skeleton: create_app(db_path, clock, source_factory), clock.py, watchlist route"
provides:
  - "PriceUpdate with quoted_at (source time) and fetched_at (receipt time); timestamp is an alias"
  - "PriceCache(clock): session_id, first-price baselines kept across remove(), snapshot() -> CacheSnapshot"
  - "freshness.quote_status / is_valid_quote: the one predicate, inclusive 60 s and 24 h limits"
  - "quotes.quote_fields / sse_entry: the one REST and SSE serializer (11 shared fields, 13 per SSE entry)"
  - "create_app builds PriceCache(clock): the app has one clock"
affects: [01-05, 01-08, trading, portfolio, frontend]

actuals:
  tokens: 21000
  tasks: 2
  commits: 4
plan_head_before: 14708fddd6d6088bea7ee79fd26ca39389253307
plan_head_after: fbfca499cfec1f2838ff321e9bfefc00be4c5f09

tech-stack:
  added: []
  patterns:
    - "Time enters the market code only through the injected clock; cache.py and models.py import no time module"
    - "One immutable CacheSnapshot per SSE frame or response; status computed at the snapshot time"

key-files:
  created:
    - backend/app/market/freshness.py
    - backend/app/market/quotes.py
    - backend/tests/manual_clock.py
    - backend/tests/test_main.py
    - backend/tests/market/test_freshness.py
    - backend/tests/market/test_quotes.py
  modified:
    - backend/app/market/models.py
    - backend/app/market/cache.py
    - backend/app/market/massive_client.py
    - backend/app/market/stream.py
    - backend/app/main.py
    - backend/tests/market/test_models.py
    - backend/tests/market/test_cache.py
    - backend/tests/market/test_stream.py
    - backend/CLAUDE.md

key-decisions:
  - "update() returns None for an out-of-order quote (plan binding correction), not the held update as MARKET_DATA_DESIGN sketched"
  - "change_percent uses (price - previous) / previous * 100 so a 190 over 100 gives exactly 90.0"
  - "MAX_PRICE, MAX_FUTURE_SKEW and is_valid_quote stay importable from cache.py as re-exports of freshness.py"

patterns-established:
  - "One predicate: quote_status is the only code comparing quote ages"
  - "ManualClock lives in tests/, never in app/"

requirements-completed: []  # MKT-01 is declared by this plan but requirements.ready-ids reports it blocked (a sibling plan declares it and has no SUMMARY yet); the orchestrator settles it after the wave

coverage:
  - id: D1
    description: "PriceUpdate and PriceCache carry source time and receipt time on one injectable clock, with session id and first-price baseline kept across removal"
    requirement: MKT-01
    verification:
      - kind: unit
        ref: "backend/tests/market/test_cache.py::TestClockAndSession; backend/tests/market/test_models.py"
        status: pass
    human_judgment: false
  - id: D2
    description: "create_app gives its clock to the one PriceCache it builds"
    requirement: MKT-01
    verification:
      - kind: unit
        ref: "backend/tests/test_main.py::test_clock_given_to_create_app_is_the_cache_clock"
        status: pass
      - kind: integration
        ref: "backend/tests/test_main.py::test_watchlist_route_serves_defaults_in_order"
        status: pass
    human_judgment: false
  - id: D3
    description: "One freshness predicate with inclusive limits, tested one millisecond either side"
    requirement: MKT-01
    verification:
      - kind: unit
        ref: "backend/tests/market/test_freshness.py"
        status: pass
    human_judgment: false
  - id: D4
    description: "Stream entries carry the PLAN 8 quote fields from one serializer; legacy keys preserved"
    requirement: MKT-01
    verification:
      - kind: unit
        ref: "backend/tests/market/test_quotes.py; backend/tests/market/test_stream.py"
        status: pass
    human_judgment: false

duration: 25min
completed: 2026-11-30
status: complete
---

# Phase 1 Plan 04: Quote Times, Freshness Predicate and Serializer Summary

**Every quote now carries source time, receipt time and a fresh/stale/unavailable status from one inclusive-limit predicate on one injectable clock, serialized by one function onto the SSE stream.**

## Performance

- **Duration:** about 25 min
- **Started:** 2026-11-30T01:58:00Z (approx)
- **Completed:** 2026-11-30T02:25:00Z
- **Tasks:** 2 (each TDD: RED then GREEN)
- **Files modified:** 15 (6 created, 9 modified)

## Accomplishments

- `PriceUpdate` holds `quoted_at` and `fetched_at`; `change` and `change_percent` are unrounded. `timestamp` is a read-only alias of `quoted_at`.
- `PriceCache(clock)` stamps `fetched_at` from the same clock reading that validates the quote, owns a `session_id`, and keeps first-price baselines through `remove()`. Equal source time with equal price moves only `fetched_at`; an older source time returns None and changes nothing.
- `create_app` builds `PriceCache(clock)`; a test proves the kept cache follows the manual clock.
- `freshness.quote_status` is the only age comparison in `app/`; `quotes.quote_fields` (11 keys) and `sse_entry` (13 keys) feed `stream.py` from one `CacheSnapshot` per frame.
- Market tests updated in the same commits as the source changes; `backend/CLAUDE.md` documents the new API.

## Task Commits

1. **Task 1 RED:** `5500c80` (test) - failing tests for quote times, session, baseline, create_app clock
2. **Task 1 GREEN:** `fafb0f5` (feat) - model, cache, Massive write, create_app wiring
3. **Task 2 RED:** `f3592d4` (test) - failing tests for freshness predicate, snapshot, serializer, stream entries
4. **Task 2 GREEN:** `fbfca49` (feat) - freshness.py, quotes.py, CacheSnapshot, stream, to_dict removed, CLAUDE.md

## TDD Gate Compliance

RED before GREEN for both tasks (commits above).

- Task 1 RED: 36 failed, 14 passed. Sample assertions that failed: `TypeError: PriceCache.__init__() takes 1 positional argument but 2 were given`, `AttributeError: 'PriceCache' object has no attribute 'now'`, `TypeError: PriceUpdate.__init__() got an unexpected keyword argument 'quoted_at'`. The target tests failed because the planned API did not exist (semantic assessment: intended reason). `test_watchlist_route_serves_defaults_in_order` passed in RED, as expected, because the 01-02 skeleton already served the route.
- Task 2 RED: `ModuleNotFoundError: No module named 'app.market.freshness'` and `'app.market.quotes'` (collection errors for the two new test modules, the symbols the plan names). I did not run `gsd_run check tdd-red-evidence`: its adapters do not cover pytest's console format, so the evidence above is the unmodified pytest output only.
- No REFACTOR commit.

## Verification Run

- `cd backend && uv run pytest tests/market/test_models.py tests/market/test_cache.py tests/market/test_massive.py tests/test_main.py -q` (Task 1 GREEN): all passed; whole suite 132 passed, `ruff check app tests`: All checks passed.
- Task 2 GREEN: `uv run pytest -q` gave `158 passed, 159 warnings`; `uv run ruff check app tests` gave `All checks passed!` (baseline was 118 tests).
- Acceptance greps: `MAX_FETCH_AGE`/`MAX_SOURCE_AGE` appear in `app/` only in `freshness.py`; no `to_dict` left in `app/`, `market_data_demo.py` or README; no `import time` in `cache.py` or `models.py`; `main.py` constructs one `PriceCache(clock)`.
- Not run: Docker, browser, live server (backend-only plan; the stream was exercised through the generator and `TestClient` over `create_app`).

## Decisions Made

- Followed the plan's binding corrections over MARKET_DATA_DESIGN (None for out-of-order, `(price - previous) / previous * 100`, `quoted_at` optional, 0.0 accepted).
- `is_valid_quote` and the two constants live in `freshness.py` and are re-exported from `cache.py` with a `noqa` on the import, so existing import paths still work.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

- `backend/.venv` did not exist in the fresh worktree; `uv sync` from the lock took several minutes on this drive, no dependency changed.
- `iso_ms` (from 01-02, `app/market/clock.py`) cuts with `int(ts * 1000)`, which meets "cut, never rounded up"; it is outside this plan's files and was only tested through `quote_fields`.

## Known Stubs

None.

## Threat Flags

None. T-01-10 and T-01-11 are mitigated by `is_valid_quote` (parametrized rejection tests, nothing changes on rejection) and `quote_status` (one millisecond either side of each limit).

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- 01-05 and 01-08 can read `snapshot()`, `quote_fields` and `sse_entry`. The stream still emits the unnamed `data:` map; 01-08 rewrites it to named events.
- MKT-01 not marked complete here: `requirements.ready-ids` listed it as blocked by a sibling plan, so the orchestrator should settle it after the wave.

## Self-Check: PASSED

- Files exist: freshness.py, quotes.py, manual_clock.py, test_main.py, test_freshness.py, test_quotes.py (created in the commits above).
- Commits `5500c80`, `fafb0f5`, `f3592d4`, `fbfca49` are ancestors of HEAD; `git rev-list --count` from the base gave 4.

---
*Phase: 01-live-watchlist*
*Completed: 2026-11-30*
