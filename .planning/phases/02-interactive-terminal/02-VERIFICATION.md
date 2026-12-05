---
phase: 02-interactive-terminal
verified: 2026-12-02T03:45:00Z
status: passed
score: 5/5 must-haves verified
covered_files: [".planning/phases/02-interactive-terminal/02-01-PLAN.md", ".planning/phases/02-interactive-terminal/02-01-SUMMARY.md", ".planning/phases/02-interactive-terminal/02-02-PLAN.md", ".planning/phases/02-interactive-terminal/02-02-SUMMARY.md", ".planning/phases/02-interactive-terminal/02-03-PLAN.md", ".planning/phases/02-interactive-terminal/02-03-SUMMARY.md", ".planning/phases/02-interactive-terminal/02-04-PLAN.md", ".planning/phases/02-interactive-terminal/02-04-SUMMARY.md", ".planning/phases/02-interactive-terminal/02-05-PLAN.md", ".planning/phases/02-interactive-terminal/02-05-SUMMARY.md", ".planning/phases/02-interactive-terminal/02-06-PLAN.md", ".planning/phases/02-interactive-terminal/02-06-SUMMARY.md", ".planning/phases/02-interactive-terminal/02-07-PLAN.md", ".planning/phases/02-interactive-terminal/02-07-SUMMARY.md", ".planning/phases/02-interactive-terminal/02-08-PLAN.md", ".planning/phases/02-interactive-terminal/02-08-SUMMARY.md", ".planning/phases/02-interactive-terminal/02-09-PLAN.md", ".planning/phases/02-interactive-terminal/02-09-SUMMARY.md", ".planning/phases/02-interactive-terminal/02-10-PLAN.md", ".planning/phases/02-interactive-terminal/02-10-SUMMARY.md", ".planning/phases/02-interactive-terminal/02-11-PLAN.md", ".planning/phases/02-interactive-terminal/02-11-SUMMARY.md", ".planning/phases/02-interactive-terminal/02-12-PLAN.md", ".planning/phases/02-interactive-terminal/02-12-SUMMARY.md", "backend/app/api/errors.py", "backend/app/api/fields.py", "backend/app/api/local_only.py", "backend/app/api/watchlist.py", "backend/app/db/core.py", "backend/app/db/mutations.py", "backend/app/main.py", "backend/app/market/clock.py", "backend/app/market/service.py", "backend/app/market/simulator.py", "backend/tests/e2e_support/app.py", "frontend/app/page.tsx", "frontend/components/AddForm.tsx", "frontend/components/ChartPanel.tsx", "frontend/components/PriceChart.tsx", "frontend/components/RestartStrip.tsx", "frontend/components/Sparkline.tsx", "frontend/components/WatchlistPanel.tsx", "frontend/components/WatchlistRow.tsx", "frontend/lib/restart.ts", "frontend/lib/series.ts", "frontend/lib/stream-client.ts", "frontend/lib/ticker.ts", "frontend/lib/watchlist-state.ts", "frontend/lib/watchlist-sync.ts", "test/container-smoke.sh", "test/playwright.config.ts", "test/run-local.sh"]
covered_digest: "v4:sha256:c0ab58cf66b14ef8d0aabc6f493bd2a8cf0ff9fe4bded2d858dedd17faf95b18"
behavior_unverified: 0
overrides_applied: 0
re_verification:
  previous_status: human_needed
  previous_score: 5/5
  gaps_closed: []
  gaps_remaining: []
  regressions: []
  human_items_resolved: "All five human_verification items of the previous report were answered pass in 02-UAT.md (status complete, 5/5)"
deferred:
  - truth: "The main PriceChart series stays within the 1,000-point bound (WR-03, reverted)"
    addressed_in: "Phase 6"
    evidence: "REQUIREMENTS.md UI-07 (Phase 6, Pending): 'UI stays bounded over long sessions: 1,000 points per ticker'; ROADMAP Phase 2 'Also builds' lists 'series buffer bounds (UI-07, Phase 6)'"
---

# Phase 2: Interactive Terminal Verification Report

**Phase Goal:** As a trader, I want to edit my watchlist and chart any ticker, so that I can follow the stocks I care about.
**Verified:** 2026-12-02T03:45:00Z
**Status:** passed
**Re-verification:** Yes. The earlier report was stale because the review fixes WR-01, WR-02, WR-04 to WR-07 and the WR-03 revert changed source after it was written.

The starting hypothesis was that the goal was missed. It was not falsified. Every success criterion traces to code I read at current HEAD, and the named tests I ran pass.

## Evidence run by this verifier

| Command | Result |
|---|---|
| `uv run pytest -q` on test_watchlist_mutations, test_local_only, test_mutations, test_service_reconcile, test_session_baseline (found by path search) | 169 passed |
| `npx vitest run lib/restart.test.ts lib/series.test.ts lib/ticker.test.ts` | 3 files, 40 passed |
| `grep TBD/FIXME/XXX/TODO/HACK` over `backend/app`, `frontend/app`, `components`, `lib` | no matches |
| `git diff --stat 3ed8f91 HEAD -- backend/app frontend` | 7 files, 104 insertions, 18 deletions: the review-fix changes only (`fields.py`, `local_only.py`, `watchlist.py`, `ticker.ts`, `watchlist-sync.ts` and two tests) |

I did not re-run the full suites, the Playwright runs, `run-container.sh` or `container-smoke.sh` (instructed not to run the container scripts). The following are orchestrator-reported on current HEAD and are cited, not independently confirmed by me: backend 393 passed and ruff clean; vitest 241 passed and tsc clean; `run-local.sh` 133 passed with 2 container-only skips; fixture run 3 passed; container run 135 passed; smoke all ok; Phase 1 regression 223 backend and 66 vitest passed. The review-fix diff is small, and the 169 backend and 40 frontend tests I ran cover the files it touched.

## Goal Achievement

### Observable Truths (ROADMAP success criteria)

| # | Truth | Status | Evidence |
|---|---|---|---|
| 1 | User adds a ticker and sees it at once as waiting, then streaming; after remove and re-add, or a second tab opened later, session change % uses the same baseline | VERIFIED | `watchlist.py` add handler commits through `run_mutation`, then only calls `market.nudge()`; it never awaits the provider. `GET /api/watchlist` builds rows from `quote_fields(snap, ticker)`, so a ticker without a quote is returned as `unavailable`. The baseline lives in `PriceCache._baselines`, set with `setdefault` and never cleared by `remove()` (`cache.py:55,93`). `simulator.remove_ticker` stores `_last[ticker]` and `_add_ticker_internal` restores it, so a re-add resumes from the last price. The baseline is on the snapshot, so a late tab gets the same value. test_session_baseline.py passed here |
| 2 | Each row has a sparkline that fills in since page load, and clicking a row shows its larger live chart | VERIFIED | `WatchlistRow.tsx` calls `select(ticker)` on row click and renders `<Sparkline ticker>`. `Sparkline.tsx` creates a LightweightCharts line in `useEffect`, loads `pointsOf(ticker)` and subscribes to `subscribeSeries`. `stream-client.ts` `onmessage` runs `filterFrame` then `pushFrame` into the buffers. `ChartPanel.tsx` reads `watchlistStore.selected` and renders `<PriceChart ticker={selected}>`, which `setData`s the same buffer and `update`s on each accepted point. series.test.ts passed here (same-second replace, older drop, 1,000 cap, prune) |
| 3 | Same request ID replays the stored response and changes nothing; conflicting reuse 409; locked database 503 with no partial change; foreign Host and mutating foreign Origin rejected | VERIFIED | `mutations.py` `run_mutation`: `BEGIN IMMEDIATE`, the identity lookup runs before `mutate`, same hash returns the stored status and body, a different hash returns 409, the response row is inserted in the same transaction, and `except BaseException` rolls back. `LocalOnly` is added to the whole app in `main.py` (`add_middleware(LocalOnly)`); `local_only.py` full-matches Host against `(localhost\|127\.0\.0.1)(:\d{1,5})?` (400) and compares a non-safe request's Origin with its Host (403). The 169 tests I ran include the replay, 409, busy and rollback cases and the local-only cases |
| 4 | When a subscription update fails the watchlist change stays, the header shows degraded, and the 5-second loop recovers it for watched and held tickers | VERIFIED | `MarketData.reconcile` applies adds and removes per ticker with failures logged and counted, sets `_reconcile_failed`, and `feed_status` returns `degraded` while it is set. `_reconcile_loop` wakes on nudge or every 5 s and survives an exception. The wanted set comes from `read_tracked_tickers`, which unions `watchlist` and `positions`. `Header.tsx` maps `degraded` to a diamond and the word "Degraded". The commit happens before any subscription call, so a failing subscription cannot undo it. test_service_reconcile.py passed here; the browser-level degraded-and-recovery spec is orchestrator-reported (3 fixture specs passed) |
| 5 | After a backend restart the open page clears quotes and charts, reconnects and explains that simulator prices reset | VERIFIED | In `stream-client.ts` the `feed_status` listener calls `decideRestart(sessionStore.get(), feed.session_id)`. On a restart it sets `quotesStore({})`, calls `clearSeries()`, sets `restartStore` and calls `restartWatchlist()`. `restart.ts` has the simulator text "Simulator prices were reset and charts cleared. Cash, holdings, trades and earlier history are kept." and a separate Massive text. `RestartStrip` is mounted in `ChartPanel` and Dismiss returns focus. restart.test.ts passed here. The real `docker restart` spec is orchestrator-reported (135 container specs) and human-confirmed by UAT item 1 |

**Score:** 5/5 roadmap truths verified. 0 present-but-behavior-unverified: the transition and cleanup truths (restart clears caches, rollback on failure, reconcile recovery) each have a named test I ran or a reported browser spec.

### Deferred Items

| # | Item | Addressed In | Evidence |
|---|------|-------------|----------|
| 1 | The main `PriceChart` series is not trimmed when the shared buffer trims, so it can exceed 1,000 points in a very long session (WR-03, fix tried and reverted because reloading the data reset the user's pan every second) | Phase 6 | UI-07 (Phase 6, Pending) names the 1,000-point bound; ROADMAP lists it under Phase 2 "Also builds (completes later)". No Phase 2 success criterion states a chart bound, and the buffer in `series.ts` is bounded by `appendPoint` and `pointsOf`. I read `PriceChart.tsx`: its listener calls `series.update` and ignores `change.trimmed`, as the review says |

### Required Artifacts (spot-checked, three levels)

| Artifact | Status | Details |
|---|---|---|
| `backend/app/api/watchlist.py` | VERIFIED | GET, POST and DELETE with `run_mutation`, nudge, 404 for an absent row, and `only_request_id` (422 on extra query keys). Mounted in `main.py` |
| `backend/app/api/fields.py` | VERIFIED | Ticker regex `(?=.*[A-Z])[A-Z.]{1,10}` matches PLAN section 8; used by body and path |
| `backend/app/api/local_only.py` | VERIFIED | Pure ASGI middleware, mounted app-wide |
| `backend/app/db/mutations.py` | VERIFIED | One transaction helper and the add and remove mutations with `state_version` bump and monotone `added_at` |
| `backend/app/market/service.py` | VERIFIED | Reconcile loop, degraded status, started and stopped in the lifespan |
| `backend/app/market/simulator.py` | VERIFIED | Last-price memory across remove and re-add |
| `frontend/lib/stream-client.ts`, `series.ts`, `restart.ts`, `watchlist-sync.ts` | VERIFIED | Data flows from SSE frames into buffers, stores and charts; no static data |
| `frontend/components/Sparkline.tsx`, `PriceChart.tsx`, `ChartPanel.tsx`, `RestartStrip.tsx`, `WatchlistRow.tsx` | VERIFIED | Created in effects and removed in cleanups; wired from `page.tsx` through `ChartPanel` and `WatchlistPanel` |

### Key Link Verification

| From | To | Status |
|---|---|---|
| `WatchlistRow` click | `select` in `watchlist-sync`, `ChartPanel` `selected`, `PriceChart` | WIRED |
| `stream-client` `onmessage` | `filterFrame`, `quotesStore`, `pushFrame`, then `Sparkline` and `PriceChart` listeners | WIRED |
| `stream-client` `feed_status` | `decideRestart`, `clearSeries`, `restartStore`, `RestartStrip` | WIRED |
| `stream-client` `feed_status` `state_version` | `onStateVersion` (refetch on a change by another tab) | WIRED |
| `watchlist.py` handlers | `run_mutation` and `market.nudge()` | WIRED |
| `main.py` | `LocalOnly`, watchlist router, stream router, lifespan `market.start()` | WIRED |
| `MarketData.reconcile` | `read_tracked_tickers` (watchlist union positions) | WIRED |

### Data-Flow Trace (Level 4)

| Artifact | Data variable | Source | Real data | Status |
|---|---|---|---|---|
| Row price and change cells | `quotesStore` | SSE frames built from `PriceCache` snapshots | Yes | FLOWING |
| Sparkline and PriceChart | `pointsOf(ticker)` | `pushFrame` from live frames | Yes | FLOWING |
| Restart strip | `restartStore` | `feed_status` session change | Yes | FLOWING |
| `GET /api/watchlist` rows | `read_watchlist` plus `quote_fields` | SQLite and cache | Yes | FLOWING |

### Requirements Coverage

Every ID in ROADMAP Phase 2 appears in the plan frontmatter; 02-12 lists all eight. REQUIREMENTS.md maps no further ID to Phase 2, so there are no orphans.

| Requirement | Source plans | Status | Evidence |
|---|---|---|---|
| MKT-02 | 02-07, 02-08, 02-10, 02-12 | SATISFIED | Baseline kept in the cache across removal; simulator resumes at the last price; rows show the backend `session_change_percent` |
| MKT-05 | 02-01, 02-06, 02-12 | SATISFIED | Reconcile at start, after mutations and every 5 s; watchlist and positions union; degraded status |
| PLAT-05 | 02-01, 02-04, 02-05, 02-08, 02-12 | SATISFIED | `run_mutation` identity-first replay and 409 on POST and DELETE |
| PLAT-06 | 02-01, 02-04, 02-08, 02-12 | SATISFIED | Rollback on any exception; SQLITE_BUSY mapped to 503 (`errors.py`); busy tests pass |
| PLAT-07 | 02-03, 02-12 | SATISFIED | `LocalOnly` on the whole app. WR-04 (port syntax) is fixed: Host is full-matched with a numeric port only |
| WATCH-02 | 02-01, 02-04, 02-05, 02-06, 02-07, 02-08, 02-12 | SATISFIED | Row appears at once and stays unavailable until the first quote; the add never waits on the provider |
| WATCH-05 | 02-02, 02-09, 02-10, 02-12 | SATISFIED | Sparkline per row from a bounded buffer; chart library pinned and locked |
| UI-04 | 02-11, 02-12 | SATISFIED | Restart detection, cache and chart clear, strip text; human UAT item 1 confirmed the real restart |

### Anti-Patterns Found

None. No debt markers in the production source, and no stubs found in the files read. The Placeholder component in `page.tsx` is for later-phase panels, as planned.

### Review findings at HEAD

`02-REVIEW.md` (incremental re-review, 2026-12-01T22:45Z) reports 0 critical, 0 warning and 2 info. I confirmed the fixes in the code. WR-01 is in `fields.py` and `ticker.ts`. WR-02 is `only_request_id` in `watchlist.py`. WR-04 is `LOCAL_HOST` in `local_only.py`. WR-03 is reverted, as the report says, and deferred to UI-07 (see Deferred Items).

| ID | Severity | Note |
|---|---|---|
| IN-01 | INFO | A late mutation answer from an older mount can set its error message in a new mount. Reachable only with a second mount (dev, HMR, tests); production mounts once |
| IN-02 | INFO | Rows added to a persisted database before the WR-01 fix (a dots-only ticker) stay unremovable through the API. Needs a volume written by a pre-fix build; a one-line SQL cleanup is given in the review |

Neither affects a success criterion or a requirement.

### Human Verification

None open. The five items of the previous report were answered pass in `02-UAT.md` (status complete, 5/5, updated 2026-12-02T03:19:52Z). The screen-reader speech check for add (UAT item 4) is human evidence, so I treat it as answered.

## Gaps Summary

No gaps. All five roadmap success criteria and all eight requirement IDs are backed by code I read and tests I ran, plus the orchestrator-reported full-suite and container runs on the same HEAD. The one real shortfall, the unbounded `PriceChart` series (WR-03), is deferred to Phase 6 under UI-07 and is not a Phase 2 criterion. The two open info findings are recorded in `02-REVIEW-DISPOSITION.md`.

---

_Verified: 2026-12-02T03:45:00Z_
_Verifier: Claude (gsd-verifier)_
