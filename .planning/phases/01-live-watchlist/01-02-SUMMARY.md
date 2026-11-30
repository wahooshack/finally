---
phase: 01-live-watchlist
plan: 02
subsystem: infra
tags: [fastapi, sqlite, wal, nextjs-static-export, sse, playwright, tailwind]

requires:
  - phase: 01-live-watchlist
    provides: "01-01 approved lockfiles, phase-gated Next config, Playwright config and run-local.sh"
provides:
  - "Full PLAN 7 schema (seven tables, CHECK constraints, foreign keys, two indexes) and idempotent seed"
  - "create_app factory with lifespan startup (init_db, tracked tickers, source start/stop), docs routes disabled, static mount last"
  - "GET /api/watchlist and GET /api/health"
  - "One page that loads the watchlist and follows the existing SSE stream; dark theme tokens"
  - "fresh-start Playwright spec (ten tickers in order, live prices, same origin, health, asset, dark background)"
affects: [01-03, 01-04, 01-06, 01-07, 01-08, 01-10]

actuals:
  tokens: 6500   # chars/4 over the hand-written files of this plan
  tasks: 3
  commits: 3
plan_head_before: f50c7eb1c70ba82a72f2869268a1a4d293e7a4b6
plan_head_after: fc04e2b

tech-stack:
  added: []
  patterns:
    - "One sqlite3 connection per call, autocommit=True, explicit BEGIN/COMMIT for multi-statement reads"
    - "Seed only when the profile row is missing, added_at from integer milliseconds"
    - "create_app(db_path, clock, source_factory) seam; router factories bound to cache and db path"

key-files:
  created:
    - backend/app/market/clock.py
    - backend/app/db/__init__.py
    - backend/app/db/schema.sql
    - backend/app/db/core.py
    - backend/app/api/__init__.py
    - backend/app/api/watchlist.py
    - backend/app/api/health.py
    - backend/app/main.py
    - backend/tests/db/__init__.py
    - backend/tests/db/test_core.py
    - frontend/app/layout.tsx
    - frontend/app/page.tsx
    - frontend/app/globals.css
    - test/tests/fresh-start.spec.ts
  modified:
    - frontend/tsconfig.json

key-decisions:
  - "Table constraints: plan-plus-constraints, chosen by the user on 2026-11-29 (CHECK on cash, quantity, avg_cost, side, market_mode, valuation_status, role, status; foreign keys to users_profile; indexes on trades and snapshots)"
  - "Consequence for Phase 3: a full sell must DELETE the position row, never update quantity to 0 first (CHECK quantity > 0)"

requirements-completed: []  # PLAT-01 and WATCH-01 are also declared by sibling plans; requirements.ready-ids returned them as blocked, so none are marked here

coverage:
  - id: D1
    description: "An empty database path becomes ten live tickers in PLAN order in a real browser, served by one uvicorn process"
    requirement: "WATCH-01"
    verification:
      - kind: e2e
        ref: "bash test/run-local.sh fresh-start.spec.ts (fresh start shows ten live tickers in order from one origin)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Empty path gets all seven tables, WAL, one profile and ten watchlist rows; repeat starts change nothing; an emptied watchlist is not re-seeded"
    requirement: "PLAT-01"
    verification:
      - kind: unit
        ref: "backend/tests/db/test_core.py (TestInitDb, TestReads, TestConstraints, TestDefaultDbPath), 17 tests"
        status: pass
    human_judgment: false
  - id: D3
    description: "Health route answers beside the page, assets load, body background is rgb(13, 17, 23), docs routes return 404"
    verification:
      - kind: e2e
        ref: "fresh-start.spec.ts (health route, page assets and dark theme are served from the same origin)"
        status: pass
      - kind: other
        ref: "TestClient: /docs, /redoc, /openapi.json all 404"
        status: pass
    human_judgment: false

duration: 30min
completed: 2026-11-29
status: complete
---

# Phase 1 Plan 02: Walking Skeleton Summary

**Empty SQLite database to ten live tickers in a real Chrome page through FastAPI, the existing SSE stream and a Next.js static export, with the full PLAN 7 schema (user-chosen constraints) landed once.**

## Performance

- **Duration:** about 30 min
- **Tasks:** 3 (1 decision checkpoint pre-answered, 1 tracer, 1 TDD task)
- **Files:** 15 created or modified
- **Commits:** 3 plus the SUMMARY commit

## Task 1 decision (checkpoint:decision, blocking-human)

Answered by the user on 2026-11-29, before any database file was created: **`plan-plus-constraints`**. `schema.sql` contains exactly the CHECK clauses, foreign keys and the two indexes from RESEARCH "Schema and idempotent init". The executor did not stop for it.

## Accomplishments

- `schema.sql`: seven `CREATE TABLE IF NOT EXISTS` tables, CHECKs (`cash_balance >= 0`, `quantity > 0`, `avg_cost > 0`, `side`, `market_mode`, `valuation_status`, `role`, `status`), foreign keys to `users_profile`, indexes `idx_trades_user_executed` and `idx_snapshots_user_recorded`.
- `core.py`: `connect`, `init_db` (WAL, schema, seed only when the profile is missing, `added_at` from integer milliseconds), `read_watchlist` (one `BEGIN`..`COMMIT` snapshot), `read_tracked_tickers`, `default_db_path`.
- `main.py` `create_app` with `lifespan=`, `init_db` and `read_tracked_tickers` through `asyncio.to_thread` before `source.start`, docs/redoc/openapi disabled, `StaticFiles(html=True)` mounted last and skipped when `backend/static` is absent.
- Page lists the ten tickers from `/api/watchlist`, then updates prices from one `EventSource`; formatted with `Intl.NumberFormat` (2 fraction digits, grouped).
- Dark theme tokens and base rules from UI-SPEC in `globals.css`.

## Task Commits

1. **Task 1:** decision recorded above, no commit
2. **Task 2 (tracer): ten live tickers end to end** - `aeb3c96` (feat)
3. **Task 3 RED** - `3c18db9` (test)
4. **Task 3 GREEN** - `fc04e2b` (feat)

## TDD notes (Task 3)

- **RED:** the target failing test is `fresh-start.spec.ts` "health route, page assets and dark theme are served from the same origin". Real run: `Expected: 200 / Received: 404` at `request.get("/api/health")`. Semantic assessment: the test executed and failed on the planned assertion, for the intended reason (the route did not exist). The Playwright line reporter is not a format `check tdd-red-evidence` supports and `workflow.tdd_mode` is not enabled in `.planning/config.json`, so the classifier was not run; the evidence is the real output above.
- **`test_core.py` was green on its first run (17 passed).** Reason: the tracer task already built `core.py` and `schema.sql`, which these tests cover. To prove the tests are not vacuous, two throwaway mutations were run and reverted with `git checkout`: removing the `+ i` from the seed timestamp and seeding unconditionally made 6 tests fail; removing `CHECK (cash_balance >= 0)` made `test_negative_cash_rejected` fail.
- **GREEN:** health router, registration in `create_app`, `globals.css` and the layout import; spec 2 of 2 passed.
- No REFACTOR commit.

## Verification results (real output)

| Command | Result |
|---------|--------|
| `bash test/run-local.sh fresh-start.spec.ts` | `2 passed (5.9s)`, uvicorn on 8010 with a throwaway DB |
| `cd backend && uv run pytest -q` | `118 passed` (101 existing market tests + 17 new) |
| `cd backend && uv run ruff check app tests` | `All checks passed!` |
| `npm --prefix frontend run typecheck` | `Types generated successfully`, no tsc errors |
| listener on 8010 after the run | none (only TIME_WAIT entries) |
| `/docs`, `/redoc`, `/openapi.json` via TestClient | 404, 404, 404 |
| `git check-ignore -v backend/static/index.html` | ignored by `.gitignore:219:/backend/static/` |
| `schema.sql` tables | seven (asserted by `test_creates_folder_tables_and_wal`) |

The first `next build` on the FAT32 drive succeeded; no filesystem problem occurred (it compiled in 2.9 s and generated 3 static pages).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] `frontend/tsconfig.json` rewritten by Next on first build**
- **Found during:** Task 2 (first `next build`)
- **Issue:** Next reported "mandatory changes were made to your tsconfig.json" (`esModuleInterop: true`) and reformatted the file, leaving a modified tracked file outside `files_modified`.
- **Fix:** Committed Next's version with the Task 2 commit so later builds leave the tree clean.
- **Files modified:** `frontend/tsconfig.json`
- **Verification:** two further builds left the file unchanged.
- **Committed in:** `aeb3c96`

**2. [Deviation - gate] Plan 01-02 requirement IDs not marked**
- `requirements.ready-ids` returned `PLAT-01` and `WATCH-01` as blocked (sibling plans also declare them), so `requirements-completed` is empty and REQUIREMENTS.md is untouched.

**Total deviations:** 1 auto-fixed (Rule 3), 1 gate note. **Impact:** none on scope.

## Issues Encountered

- Worktree guard refused compound git commands and writes under the shared `.git` directory, so the plan-head ledger file could not be written; `plan_head_before` is the base commit `f50c7eb` captured at start and `commits: 3` was measured with `git rev-list --count f50c7eb..HEAD` before this SUMMARY commit.
- `npm ci` for frontend and test was slow on FAT32 (moved to background by the harness, completed with 0 vulnerabilities).

## Known Stubs

None. `/api/watchlist` returns only `state_version` and items with `ticker`, `added_at`, `price`; plan 01-06 completes it to the PLAN 8 contract, as the plan states. `/api/health` returns only `status`; plan 01-06 adds the rest.

## Threat Flags

None beyond the plan's register. T-01-02 (StaticFiles on an absolute folder, no custom file route), T-01-03 (docs routes disabled, verified 404) and T-01-04 (fixed SQL statements, no request data in SQL) are implemented as planned.

## Next Phase Readiness

Plans 01-03 onward can build on `create_app`, the `db/core.py` reads and the fresh-start spec. Note for Phase 3: `positions.quantity` has `CHECK (quantity > 0)`, so a full sell deletes the row.

## Self-Check: PASSED

- All 14 created files and the modified `frontend/tsconfig.json` exist on disk; commits `aeb3c96`, `3c18db9`, `fc04e2b` are ancestors of HEAD.
- Plan verification commands re-run after the final commit state: pytest 118 passed, ruff clean, typecheck clean, Playwright 2 passed, no listener on 8010.
