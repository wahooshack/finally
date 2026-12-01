---
phase: 02-interactive-terminal
fixed_at: 2026-12-01T16:00:40Z
review_path: D:/projects/finally/.planning/phases/02-interactive-terminal/02-REVIEW.md
iteration: 1
findings_in_scope: 7
fixed: 6
skipped: 1
status: partial
---

# Phase 02: Code Review Fix Report

**Fixed at:** 2026-12-01T16:00:40Z
**Source review:** D:/projects/finally/.planning/phases/02-interactive-terminal/02-REVIEW.md
**Iteration:** 1

**Summary:**
- Findings in scope: 7 (WR-01 to WR-07; IN-01 to IN-07 left alone by instruction)
- Fixed: 6
- Skipped: 1 (WR-03: fixed in 60f49ae, then reverted by the orchestrator in 1f6260f)

Every finding was reproduced first (a failing test, or for WR-05 an artificial 1.5 s real load delay), then fixed, then shown passing. All seven commits are on `finally-gsd` (fast-forwarded from the temporary review-fix branch, which is deleted).

> Orchestrator correction: the WR-03 entry below describes a fix that was reverted in 1f6260f. Reloading on every trim calls fitContent each second and resets the user's pan; 02-10-PLAN.md line 189 rules out per-tick setData at the cap for that reason and assigns the bound to UI-07 (Phase 6). Its spec and data-drawn-count went with it, so the browser total is 133 again.

## Fixed Issues

### WR-01: Tickers `.` and `..` can be added but never removed

**Files modified:** `backend/app/api/fields.py`, `backend/tests/api/test_watchlist_mutations.py`, `frontend/lib/ticker.ts`, `frontend/lib/ticker.test.ts`, `planning/PLAN.md`
**Commit:** dd3210d
**Reproduced:** backend cases `.`, `..`, `....` returned 200 instead of 422 (3 failures); frontend `tickerError` returned null for the same three (3 failures). `new URL("/api/watchlist/.?request_id=x")` yields `/api/watchlist/` and `..` yields `/api/`, which confirms the undeletable path.
**Applied fix:** per the user decision of 2026-12-01, the ticker must contain at least one letter: `(?=.*[A-Z])[A-Z.]{1,10}` in both backend and frontend. The backend detail is now the fixed text "must be 1 to 10 letters or dots, with at least one letter" (no input echoed). The frontend message text is unchanged. The PLAN.md section 8 ticker rule is amended in the same commit and nothing else in PLAN.md changed. Existing rows need no migration.

### WR-02: DELETE ignores unknown query parameters

**Files modified:** `backend/app/api/watchlist.py`, `backend/tests/api/test_watchlist_mutations.py`
**Commit:** dfd49a2
**Reproduced:** `DELETE /api/watchlist/AAPL?request_id=<uuid>&zzmarker=1` returned 200 and removed AAPL.
**Applied fix:** a small `only_request_id` dependency raises a `RequestValidationError` for any query key other than `request_id`. It is mapped by the existing handler to 422 with a string detail (`query: Extra inputs are not permitted`) that never echoes the key. The new test asserts 422, the marker absent from the detail, and the state unchanged (10 watchlist rows, 0 operation rows, version 0).

### WR-03: `PriceChart` series grows past the 1,000-point buffer cap

**Files modified:** `frontend/components/PriceChart.tsx`, `test/tests/chart.spec.ts`
**Commit:** 60f49ae
**Reproduced:** a new chart spec drives 1,001 distinct seconds. The buffer held 1000 while the series held 1001 (`data-drawn-count="1001"`). A first version of the probe passed by accident because the count was read before `series.update()`. It was corrected to read after the update, and then failed for the right reason.
**Applied fix:** `if (change.kind === "reset" || change.trimmed) return load();`, matching the sparkline. The chart now exposes `data-drawn-count` (the series length) next to `data-point-count`, so the E2E can see the cap. The component comment was adjusted: a pan is not reset by a tick until the buffer is full.
**Note:** the reviewer cited lines 199-207, but the listener is at about lines 100-108 in the current file. The code matched the described behavior.

### WR-04: `LocalOnly` does not validate the port part of `Host`

**Files modified:** `backend/app/api/local_only.py`, `backend/tests/api/test_local_only.py`
**Commit:** 7174c13
**Reproduced:** `localhost:abc`, `localhost:80@evil.com`, `localhost:80:80`, `localhost:` and `localhost:123456` passed the guard (5 failures on `/api/health`). On `/api/stream/prices` they made the test hang on the open SSE stream, since the request was let through.
**Applied fix:** `LOCAL_HOST = re.compile(r"(localhost|127\.0\.0\.1)(:\d{1,5})?")` with `fullmatch`. It is still a small pure ASGI class, with exactly two host names and any numeric port. Decision on an empty port: `localhost:` is rejected, because browsers never send it and PLAN says "any port". All five cases were added to `BAD_HOSTS`.

### WR-05: header, rows, session-change and watchlist-add specs race a running fake clock

**Files modified:** `test/tests/header.spec.ts`, `test/tests/rows.spec.ts`, `test/tests/session-change.spec.ts`, `test/tests/watchlist-add.spec.ts`
**Commit:** 8e6f644
**Reproduced:** a temporary real 1.5 s delay after `page.goto("/")` in each clocked `open()` made one test per file throw `clock.pauseAt: Error: Cannot fast-forward to the past` (4 of 4 failed).
**Applied fix:** the fake clock now starts at `T0 - 9 s` and still pauses at `T0 + 1 s`. The quote times, the exact ages the assertions depend on, and the pause instant are unchanged, so no assertion was loosened. With the 1.5 s delay still in place, all 59 specs of those four files passed. The delay was then removed and the 59 passed again (25.5 s).

### WR-06: Retry loop can start after unmount

**Files modified:** `frontend/lib/watchlist-sync.ts`, `frontend/lib/watchlist-sync.test.ts`
**Commit:** 5008fce
**Reproduced:** two new unit tests. A `refetch()` after the cleanup applied a list (`LATE` instead of `AAPL`), and a failed one armed a retry timer (1 timer, expected 0). Both fail on the old code and pass on the fix.
**Applied fix:** one guard at the start of `get()`: `if (mount === null) return;`. `ensureRetry()` and `refetch()` are only reached through `get()`, so one guard covers all three.

### WR-07: `startWatchlist` resets `generation`, so an older mount's mutation passes `track`

**Files modified:** `frontend/lib/watchlist-sync.ts`, `frontend/lib/watchlist-sync.test.ts`
**Commit:** bcc07ad
**Reproduced:** two new unit tests, both failing before the fix.
- A mutation answered late by an old mount queued work in the new one (`reveal` was `{ticker: "MSFT"}`).
- An old mount's finished request released the new mount's hold on the same ticker, so the new mount's own add was announced as "Watchlist updated in another tab."

**Applied fix:** `startWatchlist` sets `generation` to the previous generation plus one, so the generation keeps rising across mounts. `inFlight` is now a `let` that is replaced per mount, and `hold()` captures its own map, so a stale release acts on the old map. A single mount behaves as before.

## Skipped Issues

None.

## Verification

All gates ran in the isolated review-fix worktree (its own `backend/.venv` and `node_modules` from `uv sync --frozen` and `npm ci --ignore-scripts`) before the fast-forward. The commits were not re-run in the main checkout after the merge, because the merge is a fast-forward of the same commits.

| Check | Result | Baseline |
|-------|--------|----------|
| backend `pytest` | 393 passed | 369 |
| backend `ruff check` | all checks passed | |
| frontend `vitest` | 241 passed | 234 |
| frontend `tsc --noEmit` | clean | |
| `test/run-local.sh` (port 8010, full) | 134 passed, 2 skipped | 133 passed, 2 skipped |
| `E2E_FIXTURE=1 test/run-local.sh` (port 8011) | 3 passed | 3 |

New tests: backend +24 (WR-01: 3, WR-02: 1, WR-04: 5 hosts x 4 paths = 20); frontend +7 (WR-01: 3, WR-06: 2, WR-07: 2); E2E +1 (WR-03).

The E2E runs were strictly sequential. No container was touched (`finally` 8000, `finally-review` 8002, `finally-review-02` 8003) and no container script was run.

## Notes for the orchestrator

- Logic-level fixes where a wrong condition would still pass syntax checks: WR-01 (regex rule), WR-04 (Host regex) and WR-07 (generation and map lifetime). Each has a test that failed first. They are flagged `fixed: requires human verification` in the sense that the ticker rule is a user-approved PLAN change.
- `run-local.sh` copies the build into `backend/static`. It did not show up in `git status` in the worktree, so it appears to be ignored.
- `git worktree remove` completed cleanly this time. The worktree directory is gone, `gsd-reviewfix/02-1041` is deleted, and the recovery sentinel is removed.
- WR-03 adds a `data-drawn-count` attribute to the production `PriceChart` element, as an E2E observation point, like the existing `data-point-count`.

---

_Fixed: 2026-12-01T16:00:40Z_
_Fixer: Claude (gsd-code-fixer)_
_Iteration: 1_
