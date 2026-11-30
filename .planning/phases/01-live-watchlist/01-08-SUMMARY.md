---
phase: 01-live-watchlist
plan: 08
subsystem: api-stream
tags: [fastapi, sse, feed-status, heartbeat, json-errors, sqlite]

requires:
  - phase: 01-live-watchlist
    provides: "01-06 MarketData (snapshot, statuses, sse_payload, feed_status, market_mode, session_id); 01-02 db core and create_app"
provides:
  - "price_events generator and create_stream_router(market, read_state) on native fastapi.sse"
  - "read_stream_state(path) in db/core.py and the async read_state bound in create_app"
  - "install_error_handlers and create_not_found_router (JSON errors and JSON 404 under /api)"
affects: [01-09, trading, portfolio, chat]

actuals:
  tokens: 14000
  tasks: 3
  commits: 5
plan_head_before: bde7eb0f15b3f8c7d6117d9c8071bee1e2c86a50
plan_head_after: 3e540cbe519447c7e3af3ccdaf9b65da76db81d1

tech-stack:
  added: []
  patterns:
    - "Stream cadence on an injectable monotonic clock; freshness only through market.snapshot()"
    - "Generator tests run the stream in a task, move fake mono and ManualClock by hand and count what arrived after a few passes (no sleeps)"
    - "Not-found router included after every real API router and before the static mount"

key-files:
  created:
    - backend/app/api/errors.py
    - backend/tests/api/test_stream_route.py
    - backend/tests/api/test_errors.py
  modified:
    - backend/app/market/stream.py
    - backend/app/market/__init__.py
    - backend/app/db/core.py
    - backend/app/main.py
    - backend/tests/market/test_stream.py
    - backend/tests/db/test_core.py
    - backend/CLAUDE.md

key-decisions:
  - "Generator yields its own heartbeat comment every 15 s of monotonic time; FastAPI's idle-only ping is not relied on"
  - "feed_status state is read once a second per connection through asyncio.to_thread on a fresh connection"
  - "Error handlers are three short functions; 422 detail is loc and msg only, with the last loc element dropped for extra_forbidden"

requirements-completed: [MKT-03, MKT-04]  # copied from the plan; mark-complete NOT run here, the orchestrator settles IDs. PLAT-04 is deliberately not claimed (completes in Phase 3).

coverage:
  - id: D1
    description: "feed_status is the first event on every connection (also with nothing tracked) and is re-sent only when one of its five fields changes, before the quote frame when both change"
    requirement: MKT-04
    verification:
      - kind: unit
        ref: "backend/tests/market/test_stream.py::TestFeedStatus"
        status: pass
      - kind: integration
        ref: "backend/tests/api/test_stream_route.py"
        status: pass
    human_judgment: false
  - id: D2
    description: "Unconditional 15 s heartbeat on schedule with a frozen market clock; independent connections"
    requirement: MKT-04
    verification:
      - kind: unit
        ref: "backend/tests/market/test_stream.py::TestHeartbeat; ::TestConcurrency"
        status: pass
    human_judgment: false
  - id: D3
    description: "Quote frames: unavailable tickers included, ascending keys, one frame per pass of updates, status-only frame when a quote goes stale"
    requirement: MKT-03
    verification:
      - kind: unit
        ref: "backend/tests/market/test_stream.py::TestQuoteFrames"
        status: pass
    human_judgment: false
  - id: D4
    description: "Unknown /api paths answer JSON 404; HTTP, validation and 500 errors answer a string detail and echo nothing submitted or internal"
    requirement: PLAT-04
    verification:
      - kind: integration
        ref: "backend/tests/api/test_errors.py"
        status: pass
    human_judgment: false
  - id: D5
    description: "The live page still follows the rewritten stream"
    requirement: MKT-03
    verification:
      - kind: e2e
        ref: "bash test/run-local.sh (20 Playwright specs incl. fresh-start.spec.ts)"
        status: pass
    human_judgment: false

duration: 45min
completed: 2026-11-30
status: complete
---

# Phase 1 Plan 08: Native SSE Stream and JSON Errors Summary

**The price stream now runs on native `fastapi.sse` with `feed_status` first, status-only frames and a generator-owned 15 s heartbeat paced on a monotonic clock, and every API error and unknown `/api` path answers JSON with a string detail.**

## Accomplishments

- `price_events` (stream.py): `feed_status` (retry 1000, five keys) first, then a quote frame (empty map when nothing is tracked); frames only on a cache version change or a status change recomputed once a second; `feed_status` re-sent only on a changed field and ahead of the quote frame; `: heartbeat` every 15 s of wall time. Payloads through `raw_data` and `json.dumps(allow_nan=False)`. No `Request`, `StreamingResponse`, disconnect polling or cancellation handling.
- `read_stream_state(path)` returns `state_version` and `chat_revision` on its own connection and answers while a `BEGIN IMMEDIATE` writer is open (tested). `create_app` defines the async `read_state` over it via `asyncio.to_thread`.
- `create_stream_router(market, read_state)` still builds a new router per call. Package exports updated; `backend/CLAUDE.md` documents the router, event order, heartbeat, test method and the error shape.
- `install_error_handlers` (HTTP, validation, unexpected) and `create_not_found_router` (404 JSON for any method on `/api` and below), wired after the real routers and before the static mount.

## TDD record

| Task | RED commit | GREEN commit |
|------|-----------|--------------|
| 1 stream + state read | 59931b7 | 2420cf3 |
| 2 route test, exports, docs | none (see below) | 6eeeb18 |
| 3 JSON errors | a53630e | 3e540cb |

- **Task 1 RED:** `uv run pytest tests/market/test_stream.py tests/db/test_core.py` stopped at collection: `ImportError: cannot import name 'read_stream_state' from 'app.db.core'` (and `price_events` from `app.market.stream`). Semantic assessment: the target tests could not run because the new symbols did not exist, which is a build-style RED (INVALID_RED by the strict format rule), not an assertion failure. Accepted because both symbols are the new API under test; the formal classifier was not run (`workflow.tdd_mode` is off and pytest is not a supported report format without a JUnit rerun). GREEN: 34 passed on first run.
- **Task 2:** the route test covers behaviour implemented in Task 1, so it passed on first run (no meaningful RED). Documented rather than faked.
- **Task 3 RED:** stub `errors.py` (no-op handlers, empty router) so tests fail on assertions: `14 failed, 3 passed`. The 3 passing are the unchanged-behaviour cases (routing 404 of a small app, real routes and static pages unchanged, JSON 404 without a static folder, which FastAPI already did). GREEN left 6 failing (needing the main.py wiring), then `217 passed` after wiring.

## Verification run

- `cd backend && uv run pytest tests/market/test_stream.py tests/db -q`: `34 passed`.
- `cd backend && uv run pytest tests/api/test_stream_route.py -q`: `1 passed in 2.88s`.
- `cd backend && uv run pytest tests/api/test_errors.py -q`: all pass (17 tests).
- `cd backend && uv run pytest -q`: `217 passed` (baseline 187; +30). `uv run ruff check app tests`: `All checks passed!`.
- `bash test/run-local.sh fresh-start.spec.ts` (port 8010): `2 passed (7.9s)`, exit 0.
- `bash test/run-local.sh` (all specs, final code): `20 passed (13.8s)`.
- No listener left on 8010 (only TIME_WAIT sockets). Frontend vitest and typecheck were not re-run: no frontend file changed.

## Deviations from Plan

None - plan executed as written. Notes, not deviations:

- `backend/app/api/errors.py` appears in `files_modified`; a stub of it is in the Task 3 RED commit by design and replaced in GREEN.
- `backend/CLAUDE.md` was edited in Task 2 and Task 3 commits (both listed in the plan).
- Removed from stream.py: `_generate_events`, as the plan states. The old `tests/market/test_stream.py` tests were rewritten, not deleted.

## Known limits (from the plan's Flagged Assumptions, unchanged)

- A wrong method on a real API path (e.g. POST /api/health) answers 404 JSON, not 405.
- A multi-thousand-digit integer body gets FastAPI's 400 rather than 422; no Phase 1 route reads a body.

## Known Stubs

None.

## Threat Flags

None. T-01-20 (raw_data with allow_nan False), T-01-21 (five-key payload asserted by key set) and T-01-27 (fixed 500 text, 422 from loc and msg only, body-content tests) are mitigated and tested.

## Self-Check: PASSED

- Files exist: backend/app/api/errors.py, backend/tests/api/test_stream_route.py, backend/tests/api/test_errors.py.
- Commits 59931b7, 2420cf3, 6eeeb18, a53630e, 3e540cb are on this branch (`git rev-list --count` from the base = 5).
