---
phase: 02-interactive-terminal
plan: 12
subsystem: testing
tags: [docker, smoke-test, local-only, playwright, acceptance, docs]

requires:
  - phase: 02-interactive-terminal
    provides: "Guard (02-03), write path (02-04/05), reconcile (02-06), restart notice and tab sync (02-11), fixture app (02-06)"
provides:
  - "container-smoke.sh checks on the real image: foreign Host 400, foreign Origin 403, test control 404, no test code, replayed add, add survives restart"
  - "backend/CLAUDE.md and README.md describe the write path, guard, reconcile and fixture run as built"
  - "Recorded acceptance run of all Phase 2 suites with a review container left on 127.0.0.1:8003"
affects: [phase-03-trading, phase-07-delivery]

actuals:
  tokens: 6000
  tasks: 2
  commits: 1
plan_head_before: b3937672b0bfd8b15be269fc6806f7b919d9a6e7
plan_head_after: 489852875dfae478e835b6e3eab79f60a2c8cff7

tech-stack:
  added: []
  patterns:
    - "Smoke script compares captured values; status_of tolerates curl exit 23 on early replies"

key-files:
  created: []
  modified:
    - test/container-smoke.sh
    - README.md
    - backend/CLAUDE.md

key-decisions:
  - "status_of in the smoke script ends with || true because curl exits 23 on the early 403 reply; the status code is still captured and compared"

patterns-established:
  - "Local-only and no-test-control facts are asserted on the built image, not only in unit tests"

requirements-completed: [MKT-02, MKT-05, PLAT-05, PLAT-06, PLAT-07, WATCH-02, WATCH-05, UI-04]

coverage:
  - id: D1
    description: "The image rejects a foreign Host (400) and a foreign Origin POST (403) with an unchanged watchlist, answers a JSON 404 on a test control path and holds no tests directory"
    requirement: "PLAT-07"
    verification:
      - kind: integration
        ref: "bash test/container-smoke.sh (SMOKE OK, 17 ok lines)"
        status: pass
    human_judgment: false
  - id: D2
    description: "A watchlist add with a fresh UUID answers 200, the identical request replays the identical body, and the ticker survives a container restart"
    requirement: "PLAT-05"
    verification:
      - kind: integration
        ref: "bash test/container-smoke.sh"
        status: pass
    human_judgment: false
  - id: D3
    description: "backend/CLAUDE.md and README.md describe the write path, guard, reconcile, fixture run and dev-proxy 403 as built"
    verification: []
    human_judgment: true
    rationale: "Documentation accuracy is a reading judgment; greps only prove the named terms are present"
  - id: D4
    description: "All five unit, browser, fixture and container suites pass on the finished image"
    verification:
      - kind: e2e
        ref: "bash test/run-container.sh (135 passed)"
        status: pass
    human_judgment: false
  - id: D5
    description: "Look and feel of the title-bar form, remove control, sparklines, chart and restart strip at 1440 x 900 and 1024 x 768"
    verification: []
    human_judgment: true
    rationale: "Appearance and feel are a judgment; the review container is running at http://localhost:8003 for the human check"

duration: 40min
completed: 2026-12-01
status: complete
---

# Phase 2 Plan 12: Phase Acceptance Summary

**Container smoke now proves on the built image that a foreign Host gets 400, a foreign Origin POST gets 403, no test control or test code ships and a replayed add stores one row that survives a restart; all five suites pass (369 + 234 + 133 + 3 + 135 tests), with docs updated and a review container left on 127.0.0.1:8003.**

## Performance

- **Duration:** about 40 min (includes four image builds)
- **Completed:** 2026-12-01
- **Tasks:** 2
- **Files modified:** 3

## Accomplishments

- `test/container-smoke.sh` extended in its existing style; first run of the new checks failed and the root cause was fixed (see Deviations).
- `backend/CLAUDE.md` now documents POST and DELETE watchlist, `run_mutation`, the 409 / 503 / 422 mappings, `LocalOnly` and `local_client`, `MarketData.now`, `nudge`, `reconcile`, degraded status, the simulator's last-price memory and the fixture app; the sentences calling these later-phase work are replaced.
- `README.md` states the fixture run (`E2E_FIXTURE=1 bash test/run-local.sh`), that the container run includes `restart.spec.ts` and `resilience.spec.ts`, and that POST/DELETE through the `next dev` proxy answer 403 by design.

## Task Commits

1. **Task 1: Local-only and no-test-control checks on the image, and the docs** - `4898528` (test)
2. **Task 2: Full acceptance run, reported as run** - no file change was needed (README Testing commands all worked as written); results below.

**Plan metadata:** the SUMMARY commit follows this file.

## Acceptance run, as run (worktree base b393767 plus 4898528)

All run strictly one at a time on this host.

| Command | Result (real summary line) |
|---|---|
| `bash test/container-smoke.sh` (first, after edit) | FAILED: script died silently after the foreign Host line (curl exit 23 under `set -e`), see Deviations |
| `bash test/container-smoke.sh` (after fix) | `SMOKE OK`, exit 0; ok lines for foreign Host, foreign Origin, test control 404, no test code, replayed add, add survives restart, session change, `docker stop` 3616 ms |
| `cd backend && uv run pytest -q` | `369 passed, 370 warnings in 22.38s` |
| `cd backend && uv run ruff check app tests` | `All checks passed!` |
| `npm --prefix frontend test` | `Test Files 13 passed (13)`, `Tests 234 passed (234)` |
| `npm --prefix frontend run typecheck` | `next typegen && tsc --noEmit`, no `error TS` line |
| `bash test/run-local.sh` | `2 skipped`, `133 passed (1.2m)`, exit 0 (the 2 skipped are restart and resilience, container-only by design) |
| `E2E_FIXTURE=1 bash test/run-local.sh` | `3 passed (14.4s)`, exit 0 (the logged RuntimeError is the scripted subscription failure) |
| `bash test/run-container.sh` | `135 passed (1.6m)`, exit 0, nothing skipped, restart.spec.ts and resilience.spec.ts included |

Known flake (`clock.pauseAt: Cannot fast-forward to the past` in header.spec.ts / rows.spec.ts) did not appear in any run: 0 occurrences.

After the runs no `finally-smoke` or `finally-e2e` container or volume remains; nothing of mine listens on 8000, 8001, 8010 or 8011. The containers `finally` (stopped), `finally-review` and the volumes `finally-data`, `finally-review-data` were not touched.

## Phase 2 success criteria, evidence

1. **Add shows waiting, then streaming; same baseline after re-add and in a second tab.** `backend/tests/api/test_session_baseline.py` and `tests/market/test_simulator_source.py` (baseline and last-price memory, in the 369); `test/tests/session-change.spec.ts` ("a newly added ticker waits with Unavailable and -- until its first quote", "a page opened 3 s later shows the same session baseline as the first"); `degraded.fixture.spec.ts` ("a new ticker waits without a quote and shows its price once one arrives"); run-local 133 passed and container 135 passed.
2. **Sparkline per row since page load; click shows the larger live chart.** `test/tests/sparkline.spec.ts` and `test/tests/chart.spec.ts`; `frontend/lib/series.test.ts`, `chart-view.test.ts` (234 passed); both Playwright runs above.
3. **Same-ID replay, 409 on conflict, 503 on lock, foreign Host/Origin rejected.** `backend/tests/db/test_mutations.py` and `tests/api/test_watchlist_mutations.py` (replay, 409, 503 with no partial change); `tests/api/test_local_only.py`; `watchlist-add.spec.ts` ("a foreign origin cannot add a ticker on the live backend"); and on the real image `container-smoke.sh`: foreign Host 400, foreign Origin POST 403 with unchanged list, replayed add returns the identical body.
4. **Failed subscription keeps the change, feed shows degraded, 5-second loop recovers.** `backend/tests/market/test_service_reconcile.py`; `degraded.fixture.spec.ts` ("a failed subscription degrades the feed, keeps the ticker and heals by itself", 3 passed).
5. **After a restart the page clears quotes and charts, reconnects and explains the reset.** `frontend/lib/restart.test.ts`; `test/tests/restart-notice.spec.ts` (local, run-local); `test/tests/restart.spec.ts` on a real container restart (container run, 135 passed, not skipped); `container-smoke.sh` session_id changes after `docker restart`.

## Requirement evidence (one line each)

- **MKT-02** session baseline and change %: `test_session_baseline.py`, `session-change.spec.ts`, smoke health session_id.
- **MKT-05** degraded status and reconcile recovery: `test_service_reconcile.py`, `degraded.fixture.spec.ts`.
- **PLAT-05** one execution per request ID: `test_mutations.py`, `test_watchlist_mutations.py`, smoke replayed add (identical body, one row).
- **PLAT-06** atomic write, no partial change, 503 on lock: `test_mutations.py`, `test_watchlist_mutations.py`.
- **PLAT-07** local-only guard: `test_local_only.py`, `watchlist-add.spec.ts` foreign origin test, smoke 400 / 403 on the image.
- **WATCH-02** add and see Waiting: `test_watchlist_mutations.py`, `watchlist-add.spec.ts`, `degraded.fixture.spec.ts`, smoke add.
- **WATCH-05** sparkline and selected chart: `sparkline.spec.ts`, `chart.spec.ts`, `frontend/lib/series.test.ts`.
- **UI-04** restart reset and notice: `restart.test.ts`, `restart-notice.spec.ts`, container `restart.spec.ts`.

## Review container (left running for the human check)

Start (already run; recreate only if needed):

```bash
export MSYS_NO_PATHCONV=1
docker run -d --name finally-review-02 -v finally-review-02-data:/app/db -p 127.0.0.1:8003:8000 --env-file .env.example -e MASSIVE_API_KEY= -e LLM_MOCK=true finally
```

Removal (these two names only):

```bash
docker rm -f finally-review-02
docker volume rm finally-review-02-data
```

Observed: `/api/health` answers `status ok`, `market_mode simulator`; `docker port finally-review-02` prints `8000/tcp -> 127.0.0.1:8003` (loopback only); mounts print `finally-review-02-data:/app/db` only.

**Human check still open (not answered by the executor):** open http://localhost:8003 at 1440 x 900 and 1024 x 768; add and remove a ticker by mouse and keyboard; watch sparklines and the chart for two minutes; `docker restart finally-review-02` and read the strip. Expected per 02-UI-SPEC.md: nothing overlaps, wraps or jumps and the rows do not move when the strip appears.

## Decisions Made

- `status_of` and the test-control probe in the smoke script end with `|| true`: the smoke compares captured status codes, and curl returns 23 for these early replies on this host.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Smoke script exited silently on the foreign Origin check**
- **Found during:** Task 1 (first run of the extended script)
- **Issue:** the script stopped after the foreign Host line with no `SMOKE FAIL`. Reproduced by hand against a container of the same image: the POST with a foreign Origin returns `403` but curl exits 23, which `set -e` turns into a silent exit.
- **Fix:** `status_of` and the test-control status capture end with `|| true` and still compare the captured code.
- **Files modified:** test/container-smoke.sh
- **Verification:** rerun gives `SMOKE OK` with all new ok lines.
- **Committed in:** 4898528 (the committed script already contains the fix; the failing intermediate was never committed)

---

**Total deviations:** 1 auto-fixed (1 bug). **Impact on plan:** none; inside `files_modified`.

## Issues Encountered

- One extra manual container (`finally-smoke`) was started to prove the curl exit code; it and its volume were removed before the rerun.
- Phase 1 findings WR-01 to WR-03 were left alone as planned (no change to those lines).

## Known Stubs

None.

## Threat Flags

None. T-02-33 and T-02-34 are mitigated by the new smoke checks; T-02-SC: no installs beyond the locks (`uv sync --frozen`, `npm ci --ignore-scripts`).

## User Setup Required

None. The user's human check of http://localhost:8003 is the only open item.

## Next Phase Readiness

Phase 2 is demonstrated on the real image except the human appearance check. Phase 3 can build trading on `run_mutation`.

## Self-Check: PASSED

- test/container-smoke.sh, README.md, backend/CLAUDE.md modified and committed in 4898528.
- Acceptance greps: `evil.test` count 5 (>= 2), `run_mutation` count 2 (>= 1), `E2E_FIXTURE` count 1 (>= 1); no `finally-smoke` container or volume remains.
- Plan HEAD before b393767, one task commit; SUMMARY commit follows.

---
*Phase: 02-interactive-terminal*
*Completed: 2026-12-01*
