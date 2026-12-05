---
phase: 01-live-watchlist
plan: 09
subsystem: ui
tags: [nextjs, react, eventsource, sse, vitest, playwright, connection-state]

requires:
  - phase: 01-live-watchlist
    provides: "01-07 quote and clock stores, rows, fake-stream helper; 01-08 backend feed_status event"
provides:
  - "Pure connection state machine and source age rules (connection.ts, age.ts), unit-tested"
  - "stream-client.ts: the single EventSource owner with backoff reopen on CLOSED and the shared tick"
  - "Header with separate Connection, Feed and Source age segments; 48px Banner for Reconnecting and Disconnected"
  - "header.spec.ts: 19 browser checks of states, timers, recovery, source age and the 1024 x 768 layout backstops"
affects: [01-10, phase-02]

actuals:
  tokens: 9000
  tasks: 2
  commits: 3
plan_head_before: 8296e83221c8ebf3bf9eb1f4e49124abae34627a
plan_head_after: ba320cb1557c74aa92f21a2d49fd885543717001

tech-stack:
  added: []
  patterns:
    - "One module owns the EventSource and writes connection, feed and quote stores; components only read stores"
    - "Connection state changes only on the shared one-second clock tick (onTick), so Disconnected shows on the first tick at or after 15 s"
    - "The held feed event is cleared on every stream open, so the feed is Unknown until this connection's first feed_status"

key-files:
  created:
    - frontend/lib/connection.ts
    - frontend/lib/connection.test.ts
    - frontend/lib/age.ts
    - frontend/lib/age.test.ts
    - frontend/lib/stream-client.ts
    - frontend/components/Banner.tsx
    - test/tests/header.spec.ts
  modified:
    - frontend/lib/market-store.ts
    - frontend/components/Header.tsx
    - frontend/components/WatchlistPanel.tsx
    - test/tests/fake-stream.ts

key-decisions:
  - "feedStore is cleared in the EventSource open handler: after a reconnect the backend may have restarted and be starting or degraded, so the previous connection's event must not read as Healthy (UI-SPEC: Unknown before the first feed_status; PLAN 6: feed_status is the first event on every connection)"
  - "Disconnected is reached on the first one-second tick at or after 15 s from the first error, so it shows between 15 and 16 s; the exact 14999/15000 ms rule stays fixed by unit tests of onTick"

requirements-completed: [UI-02, MKT-04]

coverage:
  - id: D1
    description: "Connection state machine, backoff, shown feed and source age rules fixed by unit tests"
    requirement: UI-02
    verification:
      - kind: unit
        ref: "frontend/lib/connection.test.ts, frontend/lib/age.test.ts (19 tests)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Header shows Connection, Feed with market mode and Source age as separate segments with shape and word; feed Unknown until the current connection's first feed_status"
    requirement: UI-02
    verification:
      - kind: e2e
        ref: "test/tests/header.spec.ts (states, feed words, live regions, held-feed test)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Reconnecting after an error, Disconnected after 15 s without an open despite per-second errors, recovery without reload, new source after backoff on CLOSED, one live EventSource"
    requirement: MKT-04
    verification:
      - kind: e2e
        ref: "test/tests/header.spec.ts (timer, recovery, CLOSED backoff and live-instance tests)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Source age counts on the shared clock, also while disconnected, and is -- without quotes; rows age to Stale without flashing"
    requirement: UI-02
    verification:
      - kind: e2e
        ref: "test/tests/header.spec.ts (source age and stale-row tests)"
        status: pass
    human_judgment: false
  - id: D5
    description: "1024 x 768 backstops: 40px single-line header for (Reconnecting, Unknown) and (Connected, Degraded, Simulator); 48px banner with both messages unclipped and all ten rows in view"
    requirement: UI-02
    verification:
      - kind: e2e
        ref: "test/tests/header.spec.ts (three 1024 x 768 tests)"
        status: pass
    human_judgment: false
  - id: D6
    description: "How the status segments and banner look and feel in a real browser against a real outage"
    verification: []
    human_judgment: true
    rationale: "Visual density and the experience of a real backend outage are judgments; plan 01-10 carries the human check"

duration: continuation after an interrupted run
completed: 2026-11-30
status: complete
---

# Phase 1 Plan 09: Header Status and Disconnected Experience Summary

**Header with separate Connection, Feed and Source age segments, a single EventSource owner with 15 s disconnect rule and backoff reopen, and a 48px banner, fixed by 19 unit tests and 19 browser checks.**

## Performance

- **Tasks:** 2 (Task 1 as RED, GREEN)
- **Files:** 11 (7 created, 4 modified)
- **Provenance:** Task 1 and the uncommitted Task 2 code were written by a predecessor executor whose process died. This run root-caused the two failing browser tests, fixed the held-feed finding, reviewed the code, verified and committed Task 2, and wrote this file.

## Accomplishments
- `connection.ts`: `onOpen`, `onError`, `onTick`, `backoffMs`, `shownFeed`. An error never restarts the 15 s limit, an open cancels it, a CLOSED stream is Disconnected at once, the feed is Unknown unless the connection is Connected and a feed event is held.
- `age.ts`: `formatAge` and `oldestSourceAge` over RFC 3339 strings via the one `toMillis`.
- `stream-client.ts`: the only `new EventSource` in the frontend; handles open, error, unnamed message and the named `feed_status`; reopens after `backoffMs(attempt)` on CLOSED and resets the attempt on open; runs the shared clock and feeds `onTick`. `WatchlistPanel` calls `connectStream` in one effect.
- `Header.tsx`: Connection and Feed segments (`role="status"`, shape plus word, Feed adds muted Simulator or Massive when connected and known) and a plain-text Source age segment with the UI-SPEC title, all one line in the 40px header.
- `Banner.tsx`: fixed 48px, two fixed messages, 2px accent or down left border, directly under the Watchlist title only while Reconnecting or Disconnected.

## Task Commits

1. **Task 1 RED: failing tests for connection and source age rules** - `fd6d9fc` (test, predecessor)
2. **Task 1 GREEN: implement connection and source age rules** - `f0c94e9` (feat, predecessor)
3. **Task 2: stream owner, header status segments and banner** - `ba320cb` (feat)

**Plan metadata:** the docs commit that adds this file (not counted in `commits:`, which was measured before it).

## TDD Gate Compliance

- **RED (Task 1):** I read the predecessor's evidence file `.gsd/tdd-evidence/01-09/red.json` (gitignored). It records `npx vitest run --reporter=tap-flat lib/connection lib/age`, exit 1, 19 tests of which 17 failed on their planned assertions (for example `expected 'connected' to be 'reconnecting'`, `expected 'not implemented' to be '5m'`) and 2 stub-identity tests passed. Its semantic assessment: stubs return constants, no import, syntax or fixture fault. I did not re-run the RED state myself.
- **GREEN (Task 1):** verified in this run: `npm --prefix frontend test` gives `Test Files 6 passed (6)`, `Tests 50 passed (50)`, which includes the 19 connection and age tests.
- **REFACTOR:** none.
- Task 2 is `type="auto"` without `tdd`. The held-feed change was made test first: the spec was changed, run, seen failing (`Expected: "Unknown"`, `Received: "Healthy Simulator"`), then the one-line source change made it pass.

## Verification (real results)

- `npm --prefix frontend test`: `Test Files 6 passed (6)`, `Tests 50 passed (50)`.
- `npm --prefix frontend run typecheck`: exit 0.
- `npm --prefix frontend run build`: exit 0, static route `/` prerendered.
- `bash test/run-local.sh header.spec.ts rows.spec.ts layout.spec.ts`: `37 passed (14.6s)`.
- `bash test/run-local.sh header.spec.ts` rerun twice more: `19 passed (7.6s)`, `19 passed (6.9s)`. Including the combined run, header.spec.ts passed in three consecutive runs after the fixes.
- `bash test/run-local.sh fresh-start.spec.ts`: `2 passed (4.3s)` against the real backend with the real header.
- Acceptance: `new EventSource` occurs only at `frontend/lib/stream-client.ts:26`; `connection.ts` and `age.ts` contain no `Date.now`, `setTimeout` or `EventSource`; `git status` shows no change to `package.json` or any lock file; header and banner strings are the Copywriting Contract words (checked by grep); no listener on port 8010 afterwards (`netstat` shows only TIME_WAIT).

## Root cause of the two failing browser tests

Baseline (orchestrator, unedited code): `header.spec.ts:110` expected Disconnected but received Reconnecting, and `:130` expected Disconnected but received Connecting, both at exactly 15.000 s after the first error.

Evidence: temporary `console.log` in the tick and error handlers (since reverted) with a throwaway spec showed the clock-store value at each tick against the first error instant (times as `mm:ss.mmm` of the fake clock):

```
DBG error 00:01.000          first error
DBG tick  00:15.133 00:01.000 reconnecting      14.133 s after the first error
after +15s: Reconnecting     (clock at 00:16.000)
DBG tick  00:16.133 00:01.000 disconnected      15.133 s after the first error
after +16s: Disconnected
```

Every tick fell at `.133`, the phase of the page's `setInterval`, which was started somewhere in the clock-running window before `page.clock.pauseAt`. The errors landed on `.000`. There is no tick at 16.000, so the state could not change at exactly 15 s; it changed on the next tick one second later. The hypothesis was correct: a test-phase problem, not a defect in `onTick`, whose 14999/15000 ms boundary is fixed by unit tests. The 15 s rule is unchanged.

Fix (tests only): both tests now assert Reconnecting or Connecting at 14.999 s after the first error (still errors every second until then), then advance 1001 ms (to 16.000 s) and assert Disconnected. Any interval phase puts a tick in the (15, 16] s window, so this does not depend on the `.133` phase. It proves not Disconnected before 15 s, Disconnected within one tick after 15 s, and that per-second errors do not restart the limit. No long blind wait was added.

## Held feed finding

Decision: the orchestrator's reading is right, and I applied it. `feedStore` kept the previous connection's `feed_status`, so after a reconnect the header showed the old Healthy Simulator from the `open` event until the new event arrived, while the backend could be restarting. UI-SPEC says the feed is Unknown "before the first `feed_status`" and PLAN 6 makes `feed_status` the first event on every connection. The test "the feed reads Unknown while not Connected even though an older event is held" was changed first so that after the reconnect `open` the feed reads Unknown and then `Starting Simulator` after a new `starting` event; it failed with `Received: "Healthy Simulator"`. The one-line fix is `feedStore.set(null)` in the `open` handler of `stream-client.ts`. The reset at the start of `connectStream` became redundant (the connection starts Connecting, where the feed is Unknown) and was removed. I found no text in the plan, UI-SPEC or PLAN.md contradicting this reading.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Held feed shown as Healthy after reconnect**
- **Found during:** orchestrator review at resume, confirmed in Task 2
- **Issue:** the feed word came from the previous connection's event between `open` and the first new `feed_status`
- **Fix:** clear `feedStore` on open; test changed first and seen failing
- **Files modified:** `frontend/lib/stream-client.ts`, `test/tests/header.spec.ts`
- **Commit:** `ba320cb`

**2. [Rule 1 - Bug] Two timer tests assumed a tick at exactly 15 s**
- **Found during:** resume baseline run (see root cause above)
- **Fix:** tests assert the 14.999 s and 16 s instants instead of 15 s
- **Files modified:** `test/tests/header.spec.ts`
- **Commit:** `ba320cb`

**3. Naming:** the module constant `URL` in `stream-client.ts` shadowed the global; renamed `STREAM_URL`.

**Files changed outside `files_modified`:** none.

## Issues Encountered
- The Task 2 code was uncommitted when the predecessor died; it was reviewed against the Task 2 action text, the must_haves and the UI-SPEC Header, Connection, Feed, Source age, Banner and Accessibility sections. No further gaps were found, and no refactoring was done.
- Disconnected appears 15 to 16 s after the first error, not at exactly 15 s, because state only changes on the one-second tick as the plan specifies.

## User Setup Required

None - no external service configuration required.

## Known Stubs

None. The Total and Cash header slots still show `--`, by design until Phase 3 (plan 01-05, UI-SPEC D-03).

## Threat Flags

None. T-01-22: `shownFeed` returns unknown unless connected, now also unknown until this connection's first event, covered by unit and browser tests. T-01-23: backoff capped at 10 s and exactly one live EventSource asserted in `header.spec.ts`. T-01-SC: no dependency or lock change.

## Next Phase Readiness
- Plan 01-10 can carry the human check of the header and banner against a real backend outage.
- STATE.md, ROADMAP.md and REQUIREMENTS.md were left untouched for the orchestrator (UI-02, MKT-04).

## Self-Check: PASSED

- Created files exist on disk (the seven listed under key-files.created).
- Commits `fd6d9fc`, `f0c94e9`, `ba320cb` are ancestors of HEAD.

---
*Phase: 01-live-watchlist*
*Completed: 2026-11-30*
