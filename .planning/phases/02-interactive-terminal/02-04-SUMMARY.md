---
phase: 02-interactive-terminal
plan: 04
subsystem: database
tags: [sqlite, fastapi, idempotency, begin-immediate, pytest]

requires:
  - phase: 02-interactive-terminal
    provides: "run_mutation, add_to_watchlist and POST /api/watchlist (02-01); local_client (02-03)"
provides:
  - "BUSY_TIMEOUT_S read by connect at call time"
  - "ms_from_iso, the inverse of iso_from_ms"
  - "added_at guard: a new watchlist row is stamped max(request time, latest + 1 ms) inside the transaction"
  - "503 mapping (busy_error) for SQLITE_BUSY; other OperationalErrors fall through to the 500 handler"
  - "Barrier-based proofs of replay, 409, rollback, lock and races on separate connections"
affects: [trades, chat actions, watchlist delete]

actuals:
  tokens: 4700
  tasks: 2
  commits: 3
plan_head_before: 58ef8990c71dc1dc4dabe762d2567bf59d8249a2
plan_head_after: 3240ba1d268675dee2e511858786ea27517a204c

tech-stack:
  added: []
  patterns:
    - "Races proven with threading.Event inside the mutate callback, one tmp_path database per test"
    - "Lock tests hold BEGIN IMMEDIATE on a plain second connection and lower core.BUSY_TIMEOUT_S by monkeypatch"

key-files:
  created:
    - backend/tests/db/test_mutations.py
    - backend/tests/api/test_watchlist_mutations.py
  modified:
    - backend/app/db/core.py
    - backend/app/db/mutations.py
    - backend/app/market/clock.py
    - backend/app/api/errors.py

key-decisions:
  - "added_at = max(request time, latest + 1 ms) read inside BEGIN IMMEDIATE (planning decision A1); only a stalled or backward clock changes the stamp"
  - "Non-busy OperationalError is re-raised from busy_error so the generic handler answers 500 and the traceback is still logged"

patterns-established:
  - "Primary SQLite code check (sqlite_errorcode & 0xFF) so extended busy codes count"

requirements-completed: [PLAT-05, PLAT-06, WATCH-02]

coverage:
  - id: D1
    description: "Same-ID replay returns the stored status and body; another ticker or operation under the same ID is 409; stored rejections replay"
    requirement: PLAT-05
    verification:
      - kind: unit
        ref: "backend/tests/db/test_mutations.py#TestReplayAndConflict"
        status: pass
      - kind: integration
        ref: "backend/tests/api/test_watchlist_mutations.py#test_spellings_of_one_request_replay"
        status: pass
    human_judgment: false
  - id: D2
    description: "Concurrent same-ID requests execute once; different-ID adds of one ticker give one added and one unchanged with one version increment"
    requirement: PLAT-05
    verification:
      - kind: unit
        ref: "backend/tests/db/test_mutations.py#TestRaces"
        status: pass
    human_judgment: false
  - id: D3
    description: "A locked database answers 503 with no change and the same ID then succeeds once; an injected last-write failure rolls everything back"
    requirement: PLAT-06
    verification:
      - kind: unit
        ref: "backend/tests/db/test_mutations.py#TestLock and #TestRollback"
        status: pass
      - kind: integration
        ref: "backend/tests/api/test_watchlist_mutations.py#TestLockedAndBroken"
        status: pass
    human_judgment: false
  - id: D4
    description: "An added ticker sorts last in every case, including an equal, lower or stalled clock"
    requirement: WATCH-02
    verification:
      - kind: unit
        ref: "backend/tests/db/test_mutations.py#TestAddedAtGuard"
        status: pass
      - kind: integration
        ref: "backend/tests/api/test_watchlist_mutations.py#test_clock_standing_still_still_sorts_the_add_last"
        status: pass
    human_judgment: false
  - id: D5
    description: "Invalid adds get 422 with a string detail and leave no operation row; foreign Origin is 403"
    requirement: PLAT-05
    verification:
      - kind: integration
        ref: "backend/tests/api/test_watchlist_mutations.py#TestInvalid"
        status: pass
    human_judgment: false

duration: 25min
completed: 2026-12-01
status: complete
---

# Phase 2 Plan 04: Add-slice hardening Summary

**Locked databases answer 503 and add timestamps always sort last, with replay, 409, rollback, lock and race behaviour of the shared write helper proven on separate connections.**

## Performance

- **Duration:** about 25 min
- **Completed:** 2026-12-01T10:08Z
- **Tasks:** 2
- **Files modified:** 6 (2 created, 4 modified)

## Accomplishments

- `connect` reads `BUSY_TIMEOUT_S` at call time, so lock tests wait 50 ms instead of 5 s.
- `add_to_watchlist` stamps `max(now, latest + 1 ms)` from `MAX(added_at)` inside the transaction; the request time is taken before the lock wait, so without it a waiting add sorted before an earlier commit.
- `busy_error` maps a primary `SQLITE_BUSY` `OperationalError` to 503 `database busy, retry with the same request id`; any other `OperationalError` is re-raised into the existing 500 handler (verified in the route tests).
- 20 helper tests (`tests/db/test_mutations.py`) and 23 route tests (`tests/api/test_watchlist_mutations.py`) cover every behavior line of both tasks.

## Task Commits

1. **Task 1 RED:** `7f90f00` (test) - failing tests. Valid RED: the guard and `ms_from_iso` cases failed on their assertions and the lock test on the elapsed-time bound, with throwaway stubs of `ms_from_iso` (raising NotImplementedError) and `BUSY_TIMEOUT_S = 5` that were not committed. Without them the file does not import. Result before adding the elapsed-time bound to the lock test: 6 failed, 14 passed; with it the lock test failed too (7 failed). The replay, conflict, rollback and race tests were green at once (see below).
2. **Task 1 GREEN:** `4c65a74` (feat) - constant, `ms_from_iso`, guard, 503 handler.
3. **Task 2:** `3240ba1` (test) - route tests; no production change needed.

**Plan metadata:** the docs commit following this file.

## Files Created/Modified

- `backend/app/db/core.py` - `BUSY_TIMEOUT_S`, used by `connect`
- `backend/app/db/mutations.py` - `added_at` guard
- `backend/app/market/clock.py` - `ms_from_iso`
- `backend/app/api/errors.py` - `busy_error` handler
- `backend/tests/db/test_mutations.py` - replay, 409, rollback, lock, races, guard, `ms_from_iso`
- `backend/tests/api/test_watchlist_mutations.py` - route outcomes

## Decisions Made

- Followed planning decision A1 for `added_at`.
- The 500 path for non-busy errors reuses the existing handler by re-raising.

## Green-at-once cases and their mutation proof

Built earlier by 02-01 (the helper and route) and so green when first written: replay, 409 (ticker and operation), stored-rejection replay, hash properties, injected-failure rollback with same-ID retry, both race tests, `added`/`unchanged` bodies, UUID/ticker spelling replay, the 422 matrix, 403 origin, the nudge and the failing-subscription case. Throwaway mutations, each reverted, that turn route tests red:

- `busy_error` check replaced by `if False:` -> `test_other_operational_error_answers_500_without_internals` fails.
- `max(now_ms, latest + 1)` replaced by `now_ms` -> `test_added_body_and_position`, `test_clock_standing_still_still_sorts_the_add_last`, `test_failing_subscription_does_not_undo_the_committed_row` fail.
- 503 changed to 500 -> `test_locked_database_gives_503_then_the_same_id_succeeds_once` fails.

## Deviations from Plan

None - plan executed exactly as written. (The temporary stubs used to get a valid RED were never committed.)

## Issues Encountered

None.

## Verification

- `cd backend && uv run pytest -q`: 321 passed (baseline 278, +20 db, +23 api). `uv run pytest tests/db -q`: 39 passed in about 8 s. `uv run pytest tests/api -q`: 110 passed.
- `uv run ruff check app tests`: all checks passed.
- `grep -c BUSY_TIMEOUT_S backend/app/db/core.py` = 2; the sleep grep for waits above 0.05 s exits 1 (no match).
- No browser run was needed. Files touched are exactly those in `files_modified` plus the two new test files.

## Next Phase Readiness

Trades and chat actions can reuse `run_mutation` with the same replay, conflict, 503 and ordering guarantees.

## Self-Check: PASSED

- backend/tests/db/test_mutations.py and backend/tests/api/test_watchlist_mutations.py exist.
- Commits 7f90f00, 4c65a74, 3240ba1 are on this branch.

---
*Phase: 02-interactive-terminal*
*Completed: 2026-12-01*
