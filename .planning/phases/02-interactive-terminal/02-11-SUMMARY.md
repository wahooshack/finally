---
phase: 02-interactive-terminal
plan: 11
subsystem: ui
tags: [react, sse, eventsource, playwright, vitest, restart, tab-sync]

requires:
  - phase: 02-interactive-terminal
    provides: "sessionStore, quotesStore, clearSeries, reduceList restart event, watchlist-sync refetch loop, fake server and fake stream (02-05 to 02-10)"
provides:
  - "Backend restart detection from feed_status session_id, with synchronous reset of quotes and charts"
  - "RestartStrip in the Chart panel with two fixed messages chosen by market mode and Dismiss"
  - "restartWatchlist and onStateVersion in watchlist-sync; shouldRefetch and otherTabChange in watchlist-state"
  - "Silent refetch and announcements for watchlist changes made in another tab"
  - "data-session-id on the feed-status element"
affects: [phase-06-two-tab-sync, phase-03-held-tickers]

actuals:
  tokens: 60000
  tasks: 3
  commits: 5
plan_head_before: c224b7bfb85055eaeb693d02de4252a76c44b1a3
plan_head_after: fcce0bcb2f4e534f6e5feb8823281cd0c4fd629c

tech-stack:
  added: []
  patterns:
    - "Restart reset runs synchronously in the feed_status listener; the applied session lives in sessionStore only"
    - "Mutation answers carry the generation they were sent in; an answer of an older generation only triggers a refetch"
    - "Own tickers for other-tab diffing = pending entries plus requests in flight"

key-files:
  created:
    - frontend/lib/restart.ts
    - frontend/lib/restart.test.ts
    - frontend/components/RestartStrip.tsx
    - test/tests/restart-notice.spec.ts
    - test/tests/tab-sync.spec.ts
    - test/tests/restart.spec.ts
  modified:
    - frontend/lib/watchlist-sync.ts
    - frontend/lib/watchlist-sync.test.ts
    - frontend/lib/watchlist-state.ts
    - frontend/lib/watchlist-state.test.ts
    - frontend/lib/market-store.ts
    - frontend/lib/stream-client.ts
    - frontend/components/ChartPanel.tsx
    - frontend/components/Header.tsx

key-decisions:
  - "A refetch triggered from the tail of get() only repeats while the applied version advances, so a version the server never reaches costs one extra GET instead of a loop"
  - "Mutation answers sent before a restart skip highestSeen and the pending list and only refetch; their outcome message is still shown"
  - "The other-tab announcement is set only when no own announcement was produced by the same applied list"

patterns-established:
  - "track(sentIn, entry): the one place that records version bookkeeping for a mutation answer"
  - "hold(ticker): in-flight mutation marker released synchronously after the answer's pending entry exists"

requirements-completed: [UI-04]

coverage:
  - id: D1
    description: "A backend restart clears quotes and charts, shows one strip with wording for the new session's market mode, and keeps list, selection, input text and scroll position"
    requirement: UI-04
    verification:
      - kind: unit
        ref: "frontend/lib/restart.test.ts"
        status: pass
      - kind: e2e
        ref: "test/tests/restart-notice.spec.ts"
        status: pass
    human_judgment: false
  - id: D2
    description: "A watchlist answer issued before a restart is never applied after it; the first answer of the new session is applied whatever its version; no GET loop with a lower version"
    requirement: UI-04
    verification:
      - kind: unit
        ref: "frontend/lib/watchlist-sync.test.ts#restart"
        status: pass
    human_judgment: false
  - id: D3
    description: "Watchlist changes committed in another tab appear without a reload, quietly, with the announcements and selected-removal message of the UI-SPEC"
    requirement: UI-04
    verification:
      - kind: unit
        ref: "frontend/lib/watchlist-state.test.ts#otherTabChange"
        status: pass
      - kind: e2e
        ref: "test/tests/tab-sync.spec.ts"
        status: pass
    human_judgment: false
  - id: D4
    description: "A docker restart of the production container gives a new data-session-id, a cleared chart that refills, and the strip, without a reload"
    requirement: UI-04
    verification:
      - kind: e2e
        ref: "bash test/run-container.sh restart.spec.ts resilience.spec.ts"
        status: pass
    human_judgment: false
  - id: D5
    description: "Strip layout at 1024 x 768 (48px, two lines, no clipping, rows do not move)"
    requirement: UI-04
    verification:
      - kind: automated_ui
        ref: "test/tests/restart-notice.spec.ts#1024 x 768: both texts fit two lines"
        status: pass
    human_judgment: true
    rationale: "Geometry is asserted, visual quality of the strip is a judgment call left to the verifier"

duration: n/a (interrupted once by a usage limit)
completed: 2026-12-01
status: complete
---

# Phase 2 Plan 11: Backend restart and other-tab watchlist sync Summary

**Restart detection from feed_status with a generation-guarded watchlist reset, a Dismiss strip worded by market mode, and silent other-tab watchlist refetch, proven on a fake stream and on a really restarted production container**

## Performance

- **Tasks:** 3
- **Files modified:** 14 (6 created)
- **Commits:** 5 task commits plus this summary

## Accomplishments
- A feed_status with a new session id clears quotes, charts and flash memory in the listener, shows the strip at once, and restarts the watchlist under a new generation. The first feed_status and a same-session reconnect are not restarts.
- `RestartStrip` fills the empty `restart-region` hand-off: always-mounted status wrapper, 48px strip keyed by session, 2px accent border, two fixed 119-character messages, 72 x 24 Dismiss that focuses the selected row or the Add input.
- `onStateVersion` refetches when a feed_status version is higher than the applied list (also after a reconnect); `otherTabChange` produces the announcement and, for the selected ticker, the info message. Own tickers (pending or in flight) are never reported as another tab's change.
- Container proof: `docker restart finally-e2e` produces a new `data-session-id`, the simulator strip, a cleared chart that refills, Fresh prices, no reload and no page error.

## Task Commits

1. **Task 1: Restart detect, clear, explain** - RED `7d4cc1a` (test), GREEN `342f2b6` (feat)
2. **Task 2: Other-tab watchlist changes** - RED `e53b86f` (test), GREEN `d3dba0b` (feat)
3. **Task 3: Real restart of the production container** - `fcce0bc` (test)

**Plan metadata:** the docs commit that adds this file.

## TDD record
- RED 1: 10 failing tests (4 in restart.test.ts, 6 in watchlist-sync.test.ts) against stubs, all on assertions of the planned behavior. GREEN: all pass.
- RED 2: 13 failing tests (shouldRefetch, otherTabChange, onStateVersion cases) against stubs. GREEN: all pass.
- No `workflow.tdd_mode`; the evidence classifier was not run, RED was verified by reading each failing assertion.

## Loop findings (orchestrator items), settled with evidence

1. **Restart with a lower state_version** (`highestSeen` not reset). With `restartWatchlist` written but without resetting `highestSeen`, the test "a lower state_version after the restart is applied once and does not start a GET loop" failed (`expected 4 to be 3` GET calls) and a run of the whole file never finished (vitest worker grew to 2.3 GB until killed). Fix: `restartWatchlist` resets `highestSeen` and `waiting`.
2. **Mutation answered after a restart** (coordinator's extra case). Tests "an add / a remove answered after the restart with an old, higher version only refetches and does not loop" failed with `expected 4 to be 3`. Fix: `addTicker`/`removeTicker` capture the generation when sent; `track()` skips `highestSeen` and the pending list when it changed, the refetch still runs, and the outcome message rules are unchanged.
3. **Tab-sync trigger can loop**: yes, in one case. `onStateVersion` records the seen version in `highestSeen`; if the server never serves that version (test: feed says 5, server answers 1) the tail `if (state_version < highestSeen) refetch()` repeated without end (`expected 3 to be 2`, and a hang). With healthy servers the committed version is monotonic so it cannot happen, but the loop was unthrottled. Fix: the tail refetches only when the applied version advanced (or was null); otherwise it stops and the next feed_status or retry tick decides. A healthy higher version still costs exactly one GET (tested).

## Unit-test coverage of the UI-SPEC "Pure logic that needs unit tests" list
formatChange (format.test.ts), ticker normalisation and regex (ticker.test.ts), appendPoint and keepBuffer (series.test.ts), selection resolution, mutation outcome to message mapping, version and generation guards, message-line derivation, Remove tabindex rule, focusAfterRemoval (watchlist-state.test.ts), restart decision (restart.test.ts), refetch trigger decision `shouldRefetch` and watchlist diff `otherTabChange` (watchlist-state.test.ts), watchlist-sync generation and stale behaviour (watchlist-sync.test.ts), frame filter by displayed tickers and session (frame.test.ts).

## Verification results (observed)
- `npm --prefix frontend test`: 234 passed (baseline 197), 13 files. `npm --prefix frontend run typecheck`: clean.
- `bash test/run-local.sh` (full): 133 passed, 1 skipped (resilience.spec.ts under E2E_LOCAL, expected); baseline was 117 passed, 1 skipped.
- Fixture specs (`E2E_LOCAL=1 E2E_FIXTURE=1`): 3 passed (the logged scripted RuntimeError is the fixture's own).
- `bash test/run-container.sh restart.spec.ts resilience.spec.ts`: 2 passed, 0 skipped; no finally-e2e container or volume left; the image was built from the unmodified Dockerfile (`finally:latest` was re-tagged by the build, as run-container.sh always does).
- Backend tests and ruff were not run: no backend file was touched.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Mutation answered after a restart re-created the GET loop**
- **Found during:** Task 1 (coordinator-supplied case), test first
- **Fix:** generation captured at send time; `track()` drops version bookkeeping of an older generation
- **Files:** frontend/lib/watchlist-sync.ts, watchlist-sync.test.ts
- **Committed in:** 342f2b6 (tests were added in the same commit as the fix, after the failing run was observed and recorded above)

**2. [Rule 1 - Bug] Tail refetch could loop when the server never reaches a seen version**
- **Found during:** Task 2 (a first draft of my own test hung)
- **Fix:** refetch from the tail only while the applied version advances
- **Files:** frontend/lib/watchlist-sync.ts, watchlist-sync.test.ts
- **Committed in:** d3dba0b (test and fix together, see the TDD ordering note)

**3. [Rule 3 - Blocking] Test-only flash assumption**
- **Found during:** Task 1 browser spec: `data-flash` set by the pre-restart frames never expires on the paused fake clock. The spec now advances the clock by 1 s before the restart. No product change.

**Note on TDD ordering:** for deviations 1 and 2 the failing tests were run and observed failing before the fix, but they were committed together with the fix, not in a separate RED commit.

---

**Total deviations:** 3 auto-fixed (2 bugs, 1 test-only blocker)
**Impact on plan:** The bug fixes were required by the plan's own findings (T-02-31). No scope creep.

## Issues Encountered
- A full `vitest run` hung twice because of the loops above; stray worker killed by PID (only my own 2.3 GB node process).
- The first execution was cut off by a usage limit and resumed from a clean `git status`.

## Known Stubs
None.

## Threat Flags
None. T-02-30 (generation guard, session filter), T-02-31 (single retry loop, refetch only on a higher advancing version) and T-02-32 (two fixed texts, asserted literally in unit and browser tests) are mitigated; no new dependency.

## Next Phase Readiness
Phase 6 can extend `onStateVersion` with the portfolio, trades and chat legs (`chat_revision` is already in the event). Phase 3 must pass held tickers into the single `keepBuffer` call site.

## Self-Check: PASSED
