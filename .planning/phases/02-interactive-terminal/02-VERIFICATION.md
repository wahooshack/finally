---
phase: 02-interactive-terminal
verified: 2026-12-01T15:29:03Z
status: human_needed
score: 5/5 must-haves verified
covered_files: [".planning/phases/02-interactive-terminal/02-01-PLAN.md", ".planning/phases/02-interactive-terminal/02-01-SUMMARY.md", ".planning/phases/02-interactive-terminal/02-02-PLAN.md", ".planning/phases/02-interactive-terminal/02-02-SUMMARY.md", ".planning/phases/02-interactive-terminal/02-03-PLAN.md", ".planning/phases/02-interactive-terminal/02-03-SUMMARY.md", ".planning/phases/02-interactive-terminal/02-04-PLAN.md", ".planning/phases/02-interactive-terminal/02-04-SUMMARY.md", ".planning/phases/02-interactive-terminal/02-05-PLAN.md", ".planning/phases/02-interactive-terminal/02-05-SUMMARY.md", ".planning/phases/02-interactive-terminal/02-06-PLAN.md", ".planning/phases/02-interactive-terminal/02-06-SUMMARY.md", ".planning/phases/02-interactive-terminal/02-07-PLAN.md", ".planning/phases/02-interactive-terminal/02-07-SUMMARY.md", ".planning/phases/02-interactive-terminal/02-08-PLAN.md", ".planning/phases/02-interactive-terminal/02-08-SUMMARY.md", ".planning/phases/02-interactive-terminal/02-09-PLAN.md", ".planning/phases/02-interactive-terminal/02-09-SUMMARY.md", ".planning/phases/02-interactive-terminal/02-10-PLAN.md", ".planning/phases/02-interactive-terminal/02-10-SUMMARY.md", ".planning/phases/02-interactive-terminal/02-11-PLAN.md", ".planning/phases/02-interactive-terminal/02-11-SUMMARY.md", ".planning/phases/02-interactive-terminal/02-12-PLAN.md", ".planning/phases/02-interactive-terminal/02-12-SUMMARY.md", "backend/app/api/errors.py", "backend/app/api/fields.py", "backend/app/api/local_only.py", "backend/app/api/watchlist.py", "backend/app/db/core.py", "backend/app/db/mutations.py", "backend/app/main.py", "backend/app/market/clock.py", "backend/app/market/service.py", "backend/app/market/simulator.py", "backend/tests/e2e_support/app.py", "frontend/app/page.tsx", "frontend/components/AddForm.tsx", "frontend/components/ChartPanel.tsx", "frontend/components/PriceChart.tsx", "frontend/components/RestartStrip.tsx", "frontend/components/Sparkline.tsx", "frontend/components/WatchlistPanel.tsx", "frontend/components/WatchlistRow.tsx", "frontend/lib/restart.ts", "frontend/lib/series.ts", "frontend/lib/stream-client.ts", "frontend/lib/watchlist-state.ts", "frontend/lib/watchlist-sync.ts", "test/container-smoke.sh", "test/playwright.config.ts", "test/run-local.sh"]
covered_digest: "v4:sha256:dc5ebb2e94f0b3b55e23909e4f9a0509b4c7991f382cde3550d6a84033a18fa5"
behavior_unverified: 0
overrides_applied: 0
human_verification:
  - test: "Open http://localhost:8003 (review container from 02-12) at 1440x900 and 1024x768. Add and remove a ticker by mouse and by keyboard, click rows to change the chart, watch sparklines and the main chart for two minutes, then `docker restart finally-review-02` and read the strip."
    expected: "Nothing overlaps, wraps or jumps; rows do not move when the restart strip appears; chart and sparklines draw smoothly with the TradingView logo visible; the restart strip reads as the simulator wording and Dismiss works."
    why_human: "Canvas smoothness, visual placement and overall look are not assertable from the DOM. This is the open human check of 02-12, 02-10 and 02-08. No human has answered it."
  - test: "(02-10 truth, verification: backstop) At 1024x768 select a 10-character ticker, let its quote go stale and drop the connection."
    expected: "The chart header stays on one line, only the ticker truncates, no overlap with the Reconnecting word, price and Chg % never truncate."
    why_human: "Plan tagged this truth backstop: presence and wiring never qualify it. layout.spec.ts and chart.spec.ts assert sizes and pass, but a human look is the explicit evidence the plan asked for."
  - test: "(02-11 truth, verification: backstop) At 1024x768 trigger both restart messages (simulator and massive wording) beside Dismiss."
    expected: "Both fit two lines of the 48px strip, no clipping, watchlist rows do not move."
    why_human: "Plan tagged this truth backstop; restart-notice.spec.ts passes on a fake stream, but the overflow appearance has no human answer."
  - test: "(02-05 D4) With a screen reader, add a ticker."
    expected: "The status region speaks the added message once, after the row is on screen."
    why_human: "The browser test proves the status text timing only; speech output is not asserted anywhere."
  - test: "(02-08 prohibition) Touch device or touch emulation: tap an unselected row, then the shown remove control."
    expected: "First tap selects only; the remove control is visible before it can remove anything; its placement over the sparkline end reads well."
    why_human: "Plan 02-08 summary marks the placement judgment as a visual human judgment."
gaps_remaining_note: "No gaps. Seven review warnings are recorded below as WARNING, none breaks a success criterion or requirement of this phase."
---

# Phase 2: Interactive Terminal Verification Report

**Phase Goal:** As a trader, I want to edit my watchlist and chart any ticker, so that I can follow the stocks I care about.
**Verified:** 2026-12-01T15:29:03Z
**Status:** human_needed
**Re-verification:** No, initial verification

Starting hypothesis was that the goal was missed. It was not falsified on any success criterion. The only open items are the human appearance checks no human has answered, plus review warnings listed below.

## Tests run by this verifier

| Command | Result |
|---|---|
| `cd backend && uv run pytest -q` | 369 passed, 370 warnings (pytest-asyncio deprecation of the `event_loop_policy` override only) |
| `npm --prefix frontend test` | 13 files, 234 passed |
| `bash test/run-local.sh` (port 8010, full build and 135 specs) | 133 passed, 2 skipped (restart.spec.ts and resilience.spec.ts are container-only by design), exit 0 |
| `E2E_FIXTURE=1 bash test/run-local.sh` (port 8011) | 3 passed (waiting, degraded and recovery, stale after 61 s), exit 0. The logged RuntimeError "scripted subscription failure" is the scripted failure the spec injects |
| Read-only GETs to the review container on 8003 | `/api/health` 200 with market_mode, feed_status, session_id; `Host: evil.test` gives 400 `application/json`; `/api/__test__/reset` gives 404 `application/json`; `/api/watchlist` returns rows with `session_baseline` and `session_change_percent` |

Not run by this verifier (no container scripts allowed): the 135 container specs and SMOKE OK. These are claims of the 02-12 executor only. The container-only restart.spec.ts is therefore not independently confirmed; the same behavior was confirmed on a fake stream in restart-notice.spec.ts (passed here) and `decideRestart`/`restartText` unit tests (restart.test.ts passed here). The `git status` after all runs shows only the three untracked paths that existed before; backend/static is ignored.

## Goal Achievement

### Observable Truths (ROADMAP success criteria)

| # | Truth | Status | Evidence |
|---|---|---|---|
| 1 | User adds a ticker and sees it at once as waiting, then streaming; after remove and re-add, or a second tab opened later, session change % uses the same baseline | VERIFIED | `POST /api/watchlist` in `backend/app/api/watchlist.py:44-69` commits through `run_mutation` and never waits on the provider; reconcile subscribes after commit (`service.py:75-85`). Rows without a quote come from `quote_fields` as `unavailable`. Baseline stays in `PriceCache` and `simulator.py:133,152` keeps `_last` so a re-add resumes at the last price. test_session_baseline.py, test_simulator*.py, session-change.spec.ts, watchlist-add.spec.ts all pass here. Live container GET shows `session_baseline` 190.0 with `session_change_percent` per row |
| 2 | Each row has a sparkline filling in since page load; clicking a row shows its larger live chart | VERIFIED | `WatchlistRow.tsx:53,103` calls `select` on click and renders `<Sparkline>`; `Sparkline.tsx` reads `series.ts` buffers filled by `pushFrame` from `stream-client.ts:onmessage`; `ChartPanel.tsx:52-55` renders `<PriceChart ticker={selected}>` reading the same buffer. `lightweight-charts` 5.3.0 and fancy-canvas 2.1.0 locked with hashes equal to 02-02-APPROVAL.md. sparkline.spec.ts and chart.spec.ts pass here (data-point-count grows, buffer survives switching). Appearance of the canvas is a human item |
| 3 | Same request ID replays the stored response and changes nothing; conflicting reuse 409; locked database 503 with no partial change; foreign Host and mutating foreign Origin rejected | VERIFIED | `mutations.py:24-62`: `BEGIN IMMEDIATE`, identity check first, mutation, stored response, COMMIT, rollback on any exception. `errors.py:36-40` maps SQLITE_BUSY to 503. `local_only.py` is mounted on the whole app (`main.py:52`). Tests that pass here and exercise it on separate connections: test_mutations.py (409 lines 80-94, busy/503 lines 153-172), test_watchlist_mutations.py (503 at 136 and 348 with no row and no operation row, same-ID success after release, 409 for POST and DELETE), test_local_only.py (hosts, origins, SSE, static). Live check on 8003: foreign Host gives 400 JSON |
| 4 | When a subscription update fails the watchlist change stays, the header shows degraded, and the 5-second reconcile loop recovers it for watched and held tickers | VERIFIED | `service.py:75-109`: per-ticker isolation, `_reconcile_failed` drives `feed_status`, loop runs on nudge or every 5 s and survives a failing pass. `db/core.py:84-94` unions watchlist and positions. test_service_reconcile.py covers held-only, watched-and-held, held leaving the watchlist, failing add and remove, failing read, no overlap. `degraded.fixture.spec.ts` (run here) proves Waiting, Degraded in the header and recovery in a browser. Header maps `degraded` to a word and diamond (`Header.tsx:44`) |
| 5 | After a backend restart the open page clears quotes and charts, reconnects, and explains that simulator prices reset | VERIFIED (container leg unconfirmed by me) | `stream-client.ts:61-71`: `decideRestart` then `quotesStore.set({})`, `clearSeries()`, `restartStore.set`, `restartWatchlist()`. `restart.ts` text says "Simulator prices were reset and charts cleared. Cash, holdings, trades and earlier history are kept." and uses the other wording for Massive. `RestartStrip` is mounted in `ChartPanel.tsx:52`. restart.test.ts and restart-notice.spec.ts pass here. The real `docker restart` spec is container-only and was not run by me |

**Score:** 5/5 roadmap truths verified; 0 present-but-behavior-unverified. Plan truths marked `verification: backstop` (02-10 overflow, 02-11 overflow) are carried as human items, not counted as proven by presence.

### Plan-level must-haves

Plan truths in 02-01 to 02-12 were checked against the same code and tests. Findings that matter:

| Plan | Result |
|---|---|
| 02-01 (tracer) | VERIFIED. Add commits row, state_version and stored response in one transaction (`add_to_watchlist` plus `run_mutation`), nudge after commit, reconcile never overlaps, foreign Origin POST gives 403 |
| 02-02 (chart library) | VERIFIED. Approval recorded at 04:36:57 and the lock commit at 04:37:34 (git order), package.json pins `5.3.0`, lock entries `integrity` equal the two `Package:` lines. That a human typed "approved" is a claim I cannot check |
| 02-03 (guard) | VERIFIED with WR-04 warning below |
| 02-04 | VERIFIED. 409, 503, rollback and `added_at` ordering tests pass |
| 02-05 | VERIFIED by passing unit and browser specs; screen-reader speech is a human item |
| 02-06 | VERIFIED. No `__test__` or `e2e_support` reference in `backend/app`, the Dockerfile copies only `backend/app`, and the live image answers 404 JSON for `/api/__test__/reset` |
| 02-07 | VERIFIED. Simulator last-price memory (`simulator.py:133,152`) fixes WR-04 of Phase 1; backend test_simulator_source and test_session_baseline pass |
| 02-08 | VERIFIED for generic remove, selection, tab order; WR-01 below is the exception |
| 02-09 | VERIFIED. Bounded buffer, same-second replace, older drop, frame filter by displayed ticker and session |
| 02-10 | VERIFIED except the overflow truth tagged backstop (human) and WR-03 (warning) |
| 02-11 | VERIFIED on the fake stream; real container restart not rerun by me; overflow truth is backstop (human) |
| 02-12 | Docs and smoke extensions exist; the smoke and 135 container specs are the executor's claim |

### Requirements Coverage

All eight IDs appear in the plan frontmatter (02-12 lists all eight) and in ROADMAP Phase 2. No ID mapped to Phase 2 in REQUIREMENTS.md is missing from a plan.

| Requirement | Source plans | Status | Evidence |
|---|---|---|---|
| MKT-02 | 02-07, 02-08, 02-10, 02-12 | SATISFIED | Backend baseline kept across removal; re-add resumes at last price; rows and chart header show backend `session_change_percent` |
| MKT-05 | 02-01, 02-06, 02-12 | SATISFIED | Reconcile at start, after mutations, every 5 s; held tickers via `read_tracked_tickers`; degraded status; fixture spec |
| PLAT-05 | 02-01, 02-04, 02-05, 02-08, 02-12 | SATISFIED | Stored response replay and 409 in `run_mutation`; tests on POST and DELETE |
| PLAT-06 | 02-01, 02-04, 02-08, 02-12 | SATISFIED | Rollback on any exception, 503 on SQLITE_BUSY, no operation row after a locked attempt |
| PLAT-07 | 02-03, 02-12 | SATISFIED (WR-04 narrows the "any port" syntax only) | `LocalOnly` on whole app; foreign Host 400, mutating foreign Origin 403 |
| WATCH-02 | 02-01, 02-04, 02-05, 02-06, 02-07, 02-08, 02-12 | SATISFIED | Add shows row at once, Waiting and `--` until the first quote |
| WATCH-05 | 02-02, 02-09, 02-10, 02-12 | SATISFIED | Sparkline per row, bounded buffer, chart library locked |
| UI-04 | 02-11, 02-12 | SATISFIED on fake stream; container leg not rerun | Restart detection and strip |

Orphaned requirements: none. REQUIREMENTS.md traceability marks all eight Complete, which matches the evidence above, except that completion of UI-04 and the human appearance checks depend on the open human items.

### Key Link Verification (spot checks)

| From | To | Status |
|---|---|---|
| `AddForm.tsx` to `addTicker` in `watchlist-sync.ts` to POST `/api/watchlist` | WIRED (watchlist-add.spec.ts passes) |
| `watchlist.py` to `run_mutation` and `market.nudge()` | WIRED (`watchlist.py:59-69`, `88-98`) |
| `stream-client.ts` to `pushFrame`, `decideRestart`, `onStateVersion` | WIRED (`stream-client.ts:55-72`) |
| `WatchlistRow.tsx` to `Sparkline` and `RemoveButton` | WIRED (`WatchlistRow.tsx:103-104`) |
| `page.tsx` to `ChartPanel` replacing the placeholder | WIRED (`page.tsx:30`) |
| `main.py` to `LocalOnly` | WIRED (`main.py:52`) |

Data flow: rows, chart and sparkline values come from SSE frames built from the cache, not from static literals; the live container returns changing prices with `quoted_at` advancing.

### Anti-Patterns

No `TBD`, `FIXME` or `XXX` and no `TODO`, `HACK` or `PLACEHOLDER` in the modified production and test files. The Placeholder component in `page.tsx` is for later-phase panels, as planned.

## Review findings, judged independently

None is a BLOCKER. None breaks a ROADMAP success criterion, and none negates a requirement as written in REQUIREMENTS.md. Evidence below is my own reading and, for WR-01, a URL-parser run.

| ID | Judgment | Reason |
|---|---|---|
| WR-01 `.` and `..` tickers | WARNING (recommend a fix before Phase 3 starts, small) | Confirmed: `new URL("/api/watchlist/.?...")` gives `/api/watchlist/`, `..` gives `/api/`, both hit the JSON 404 router; `removeTicker` then treats 404 as already removed, refetches, and the row stays (`watchlist-sync.ts:295-303`). The backend regex in `fields.py` and `ticker.ts` match PLAN section 8, so this is a hole in the PLAN regex. It breaks "remove" for one pathological input only, and WATCH-03 itself is a Phase 3 requirement |
| WR-02 DELETE ignores unknown query keys | WARNING, deferred | PLAN section 8 wants 422 for unknown fields, but ROADMAP assigns the 404/409/422/503 mapping work to Phase 3 (PLAT-04: "Also builds ... 404/409/422/503 mappings"). Success criterion 3 does not mention it. `watchlist.py:72` confirms the handler declares only `ticker` and `request_id` |
| WR-03 PriceChart series outgrows 1,000 points | WARNING, deferred | Confirmed: `PriceChart.tsx` listener calls `series.update` and ignores `change.trimmed`, unlike `Sparkline`. The 1,000-point bound is UI-07, assigned to Phase 6. No Phase 2 criterion states a chart bound; the buffer itself is bounded. Fix is one line |
| WR-04 Host port syntax | WARNING | Confirmed in `local_only.py:37` (`partition(":")[0]`). Browsers cannot send such a Host, so cross-origin and DNS-rebinding protection (what PLAT-07 requires) holds; the "any port" phrase is not enforced as a number |
| WR-05 fake-clock race in four specs | WARNING | All 133 local specs passed here on a warm machine, so the flake did not show; the reviewer read `pauseAt` semantics rather than reproducing it. It is a test-reliability risk for Phase 7 isolation, not a product defect |
| WR-06, WR-07 (watchlist-sync mount guards) | WARNING | Only reachable after unmount or re-mount (tests, HMR). The production page mounts once |
| IN-01 to IN-07 | INFO | None bears on a success criterion |

## Human Verification Required

See the frontmatter list. Summary: the 02-12 visual check of the review container, the two backstop overflow truths, screen-reader speech for add, and the touch placement of the remove control. The 02-12 SUMMARY states plainly that no human has answered the check.

## Gaps Summary

No gaps. All five success criteria and all eight requirement IDs are backed by code and by tests I ran myself (369 backend, 234 frontend, 133 local browser specs, 3 fixture specs). The status is `human_needed` only because human-judgment items remain unanswered, as the decision tree requires even when everything else passes. The container-only evidence (135 container specs, SMOKE OK, real `docker restart`) is the 02-12 executor's claim and was not re-run here.

Suggested cheap follow-ups, not blocking: tighten the ticker rule for WR-01 (and amend PLAN section 8), reload the chart on `trimmed` for WR-03, widen the fake-clock margin in the four specs for WR-05.

---

_Verified: 2026-12-01T15:29:03Z_
_Verifier: Claude (gsd-verifier)_
