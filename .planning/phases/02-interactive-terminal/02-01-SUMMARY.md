---
phase: 02-interactive-terminal
plan: 01
subsystem: api
tags: [fastapi, sqlite, begin-immediate, reconcile-loop, nextjs, playwright]

requires:
  - phase: 02-interactive-terminal
    provides: "02-03 LocalOnly host and origin guard on every path"
provides:
  - "run_mutation: identity check, mutation and stored response in one BEGIN IMMEDIATE transaction"
  - "POST /api/watchlist with Ticker validation, replay and 409 on a reused request ID"
  - "MarketData.now, nudge and a reconcile loop (nudge or every 5 s, one pass at a time)"
  - "Watchlist title-bar Add form and a watchlist-sync store with refetch"
affects: [02-04, 02-05, 02-06, phase-03-trading, phase-05-chat]

actuals:
  tokens: 3600
  tasks: 1
  commits: 1
plan_head_before: add7e1200b709752e968fca113bfbe6f8ee0da7d
plan_head_after: 0d73ced

tech-stack:
  added: []
  patterns:
    - "One write helper: sync callback inside BEGIN IMMEDIATE, no await, no source call"
    - "Route is async def: to_thread for the transaction, nudge on the loop thread after it returns"
    - "Frontend list state in a createStore store outside React state"

key-files:
  created:
    - backend/app/db/mutations.py
    - backend/app/api/fields.py
    - frontend/lib/watchlist-sync.ts
    - frontend/components/AddForm.tsx
    - test/tests/watchlist-edit.spec.ts
  modified:
    - backend/app/api/watchlist.py
    - backend/app/market/service.py
    - frontend/components/Panel.tsx
    - frontend/components/WatchlistPanel.tsx

key-decisions:
  - "Nudge fires after every returned mutation, replays included; a pass over an unchanged set does nothing"
  - "Mutation time comes from MarketData.now() (the cache clock), so main.py is untouched"
  - "A failing reconcile pass is logged and the loop continues"

patterns-established:
  - "Normalise before hashing: Ticker validator uppercases, the hash sees the normalised ticker"
  - "Rows-only DB module: nothing under app/db imports the market service or a source"

requirements-completed: [WATCH-02, PLAT-05, PLAT-06, MKT-05]

coverage:
  - id: D1
    description: "A user types a ticker in the Watchlist title bar, presses Enter, sees its row at the end, then a streaming price, and the row survives a reload"
    requirement: WATCH-02
    verification:
      - kind: e2e
        ref: "test/tests/watchlist-edit.spec.ts#adding a ticker shows its row at the end, streams, and survives a reload"
        status: pass
    human_judgment: false
  - id: D2
    description: "The add commits the row, state_version and stored response in one BEGIN IMMEDIATE transaction with the identity check first"
    requirement: PLAT-05
    verification:
      - kind: other
        ref: "TestClient probe: first add 200 added v1, new ID same ticker 200 unchanged v1, reused ID other ticker 409, ticker '12' 422 (scratch script, removed)"
        status: pass
    human_judgment: false
  - id: D3
    description: "The reconcile loop runs after every mutation and every 5 s, passes never overlap, a failing pass does not end it"
    requirement: MKT-05
    verification:
      - kind: e2e
        ref: "test/tests/watchlist-edit.spec.ts (PYPL streams a price after the add, which only the nudged pass can cause)"
        status: pass
    human_judgment: true
    rationale: "Pass non-overlap and survival of a failing pass are by construction (one task, try/except around the pass); 02-06 adds the tests that inject failures"
  - id: D4
    description: "A POST /api/watchlist with a foreign Origin answers 403 and changes neither the list nor state_version"
    requirement: PLAT-06
    verification:
      - kind: e2e
        ref: "test/tests/watchlist-edit.spec.ts#a foreign origin cannot add a ticker"
        status: pass
    human_judgment: false

duration: 25min
completed: 2026-12-01
status: complete
---

# Phase 2 Plan 01: Add a ticker end to end Summary

**POST /api/watchlist through one BEGIN IMMEDIATE identity-checked transaction, a nudged reconcile loop that subscribes the new ticker, and a title-bar Add form that shows the row and its stream after a reload-safe commit**

## Performance

- **Duration:** about 25 min
- **Completed:** 2026-12-01
- **Tasks:** 1 (tracer)
- **Files modified:** 9 (5 created, 4 modified)

## Accomplishments
- `run_mutation` checks identity before anything else, stores the response in the same transaction, rolls back on any exception and never awaits. Same ID with the same payload replays, another payload answers 409.
- `add_to_watchlist` inserts and bumps `state_version` with `UPDATE ... RETURNING`, or reports `unchanged` without a write. Reusable by chat actions in their own transaction.
- `MarketData` gains `now`, `nudge`, `reconcile` and a `reconcile-loop` task created in `start` and cancelled before the source stops.
- Frontend: `watchlist-sync.ts` owns the load with its 3 s retry, `refetch` and `addTicker` (one UUID, one same-ID retry on a rejected fetch). `AddForm` sits in a new `Panel` `actions` slot; an always-mounted `role="alert"` line carries messages.

## Task Commits

1. **Task 1: Add a ticker end to end, one path only (U-01)** - `0d73ced` (feat)

**Plan metadata:** the docs commit that adds this file.

## Files Created/Modified
- `backend/app/db/mutations.py` - `payload_hash`, `run_mutation`, `add_to_watchlist`
- `backend/app/api/fields.py` - `normalize_ticker` (fullmatch, fixed error text), `Ticker`
- `backend/app/api/watchlist.py` - `AddTicker` body model and the POST route
- `backend/app/market/service.py` - `now`, `nudge`, `reconcile`, reconcile loop, `reconcile_every`
- `frontend/lib/watchlist-sync.ts` - `watchlistStore`, `startWatchlist`, `refetch`, `addTicker`
- `frontend/components/AddForm.tsx`, `Panel.tsx`, `WatchlistPanel.tsx` - title-bar form, actions slot, message line
- `test/tests/watchlist-edit.spec.ts` - add scenario and foreign-origin guard scenario

## Decisions Made
None beyond the plan: followed as specified.

## Deviations from Plan

None - plan executed exactly as written.

The plan lists no backend unit tests for the new route, helper or loop, and none were added; 02-04 and 02-06 harden them. The acceptance checks that the browser spec does not cover (duplicate add answers `unchanged` with the same version, exact response keys, 409 on a reused ID, 422 for `12`) were run once through a TestClient probe and are not kept as tests.

## Issues Encountered
None. The worktree had no `node_modules`; `npm ci --ignore-scripts` in `frontend/` and `test/` installed from the committed locks.

## Verification Results
- `bash test/run-local.sh watchlist-edit.spec.ts`: 2 passed
- `uv run pytest -q`: 278 passed; `uv run ruff check app tests`: clean
- `npm --prefix frontend test`: 50 passed; `typecheck`: clean
- `bash test/run-local.sh rows.spec.ts header.spec.ts layout.spec.ts fresh-start.spec.ts`: 40 passed
- Grep of `backend/app/db` for service/source imports: 0; `mutations.py` has 1 `BEGIN IMMEDIATE` and 0 `await`; `nudge` is called after the awaited `run_mutation`
- Nothing listens on port 8010 afterwards

## Known Stubs
None.

## Threat Flags
None. The new route sits behind LocalOnly (02-03); T-02-01 to T-02-03 are mitigated as planned (full-match ticker, UUID parse, `extra="forbid"`, bound parameters, `to_thread`, fixed ValueError text).

## Next Phase Readiness
Ready for the plans that harden this slice (02-04 remove and 409/503 mapping, 02-05 client guards and outcome table, 02-06 reconcile failure isolation and degraded status). The `added_at` ordering trap from RESEARCH Q2 (a frozen test clock sorts a new add before the seed rows) is not handled here; the real clock never triggers it.

## Self-Check: PASSED

- Created files exist: mutations.py, fields.py, watchlist-sync.ts, AddForm.tsx, watchlist-edit.spec.ts: FOUND
- Commit `0d73ced` is an ancestor of HEAD: FOUND

---
*Phase: 02-interactive-terminal*
*Completed: 2026-12-01*
