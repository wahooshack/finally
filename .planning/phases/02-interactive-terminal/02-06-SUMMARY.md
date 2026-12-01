---
phase: 02-interactive-terminal
plan: 06
subsystem: market-data
tags: [reconcile, feed-status, fastapi, playwright, e2e-fixture]

requires:
  - phase: 02-interactive-terminal
    provides: "02-01 MarketData reconcile loop and add-a-ticker; 02-03 watchlist rows and header feed cue"
provides:
  - "Per-ticker failure isolation in MarketData.reconcile and degraded feed_status until a clean pass"
  - "E2E fixture app (scripted source, offset clock, reset over a private temp database)"
  - "Browser proof of Waiting-then-priced, degraded-then-healed and stale-then-fresh"
affects: [02-11, 02-12, phase-07-e2e]

actuals:
  tokens: 14000
  tasks: 2
  commits: 3
plan_head_before: 58ef8990c71dc1dc4dabe762d2567bf59d8249a2
plan_head_after: f430db62eedbf727c81ea534867c9d99f5da0059

tech-stack:
  added: []
  patterns:
    - "Subscription calls go through one guarded private method; failure sets _reconcile_failed, the next clean pass clears it"
    - "E2E fixture lives under backend/tests, wraps create_app with a thin ASGI function, never reads DB_PATH"

key-files:
  created:
    - backend/tests/market/test_service_reconcile.py
    - backend/tests/e2e_support/__init__.py
    - backend/tests/e2e_support/app.py
    - backend/tests/e2e_support/test_app.py
    - test/tests/degraded.fixture.spec.ts
  modified:
    - backend/app/market/service.py
    - test/playwright.config.ts

key-decisions:
  - "reconcile has no guard around the committed-set read; the loop guard sets _reconcile_failed, as planned"
  - "Fixture reset clears the cache's private _prices and _baselines (test code only) since PriceCache has no clear method and backend/app is out of this plan's scope"

requirements-completed: [MKT-05, WATCH-02]

duration: 55min
completed: 2026-12-01
status: complete
---

# Phase 2 Plan 06: Degraded feed and E2E fixture Summary

**A failed subscription now shows as degraded and heals on the reconcile loop, proven in unit tests and in a real browser against a scripted-quote fixture app that can only touch its own temporary database.**

## Performance

- **Duration:** about 55 min
- **Completed:** 2026-12-01T10:22Z
- **Tasks:** 2 (task 1 as RED/GREEN)
- **Files modified:** 7

## Accomplishments
- `MarketData.reconcile` applies additions then removals in ascending order through `_apply`, which logs and swallows a per-ticker failure; `_reconcile_failed` makes `feed_status` degraded (also over a source reporting starting or healthy) and clears on the next clean pass. A failing read of the committed set marks degraded in the loop guard and the loop continues.
- 24 reconcile tests: order, isolation, degraded and recovery, loop timing (nudge, ticks, no overlap, stop), the real database read with position rows (watched+held is one subscription, held-only is tracked, empty set unsubscribes all), the `feed_status` SSE event changing once each way, and POST /api/watchlist with a raising source (200, change kept, health and watchlist degraded, healed after).
- Fixture app `tests.e2e_support.app:app`: `ScriptedSource`, `OffsetClock`, `DB_FILE` in a temporary directory, controls `reset`, `quote`, `subscriptions`, `clock`. `test_app.py` proves with `DB_PATH` set to a seeded database holding a ZZZZ row that the fixture never serves or changes it (bytes of every file identical).
- Playwright config: `E2E_FIXTURE=1` selects the app, port 8011 and `*.fixture.spec.ts`; the default selection ignores fixture specs.
- Three browser scenarios pass, twice in separate runs.

## Task Commits

1. **Task 1 RED: failing reconcile tests** - `e2bdbe7` (test)
2. **Task 1 GREEN: failure isolation and degraded** - `f9f54a3` (feat)
3. **Task 2: fixture app and browser scenarios** - `f430db6` (feat)

## TDD Gate Compliance

RED (`e2bdbe7`): 9 of 24 tests failed, for the planned reason: `RuntimeError: add failed` / `remove failed` propagated out of `reconcile` (no isolation) and `condition not reached` waiting for `degraded` (no status). The other 15 passed already (existing order, loop and held-ticker behaviour, which is the point of proving them). Semantic assessment: target tests executed and failed on the planned behaviour, no import, collection or fixture faults. `gsd_run check tdd-red-evidence` was not run (resolver bootstrap not set up in the worktree); the assessment was done by reading the failure output. GREEN `f9f54a3`: 24/24, then full suite 302 passed. No refactor commit.

## Test results

- Backend: `uv run pytest -q` 303 passed (278 baseline + 24 reconcile + 1 fixture); `uv run ruff check app tests` clean.
- Browser: `E2E_FIXTURE=1 bash test/run-local.sh degraded.fixture.spec.ts` 3 passed (23.0 s and 14.8 s in two runs).
- `npx playwright test --list` default: 43 tests in 6 files, no `.fixture.spec.ts`; with `E2E_FIXTURE=1`: only the 3 fixture tests.
- Config check with MASSIVE_API_KEY=x LLM_MOCK=false in the shell: printed env has `"MASSIVE_API_KEY":""` and `"LLM_MOCK":"true"`, command `tests.e2e_support.app:app`.
- Acceptance greps: SQL/BEGIN in service.py 0; `.add_ticker`/`.remove_ticker` occurrences 2; `degraded` 1; `__test__` under backend/app 0. Dockerfile copies `backend/app` only. Nothing listening on 8011 afterwards (only TIME_WAIT sockets).

## Decisions Made
- Fixture reset reaches into `PriceCache._lock/_prices/_baselines` (test code) because the cache has no clear and backend/app was out of scope.
- Fixture controls get the `LocalOnly` middleware too, so the host rule applies to them as to the app.

## Deviations from Plan

None - plan executed exactly as written. One note: test_app.py was written after app.py rather than before the reset control (the plan asked for the reverse order); its assertions were not changed after the fact.

## Issues Encountered
- A single combined shell command to patch service.py was refused by the worktree guard; used Edit instead. No effect on the result.
- The first browser run spent several minutes on `npm ci` and the frontend build in the fresh worktree.

## Known Stubs

None.

## Threat Flags

None. The fixture controls exist only in `backend/tests`, the production image copies only `backend/app`, and `__test__` does not appear under `backend/app` (T-02-13, T-02-36 mitigated; T-02-14, T-02-15 covered by unit, API and browser tests).

## Next Phase Readiness
- 02-11 can run criterion 5 against the production image; the 02-12 smoke check should assert 404 on `/api/__test__/reset` in the image.
- The fixture is ready for later phases (holdings, stale quotes, snapshot timing) via `quote`, `clock` and `reset`.

## Self-Check: PASSED

- Files exist: service.py, test_service_reconcile.py, e2e_support/{__init__,app,test_app}.py, playwright.config.ts, degraded.fixture.spec.ts.
- Commits e2bdbe7, f9f54a3, f430db6 are ancestors of HEAD.
