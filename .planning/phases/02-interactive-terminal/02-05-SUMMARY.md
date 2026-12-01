---
phase: 02-interactive-terminal
plan: 05
subsystem: ui
tags: [react, nextjs, vitest, playwright, watchlist, request-identity]

requires:
  - phase: 02-interactive-terminal
    provides: "02-01 add-a-ticker tracer (watchlist-sync store, AddForm, POST /api/watchlist); 02-03 origin guard"
provides:
  - "Pure rules: normalizeTicker, tickerError, outcomeMessage, messageLine, reduceList (version and generation guards), settle"
  - "Guarded refetch loop: one 3 s retry timer, mount cleanup, answers tied to the mutation's state_version"
  - "addTicker result 'ok' | 'invalid' | 'failed' with one UUID per action and one same-ID resend after a network failure"
  - "MessageLine, watchlist-announce status region, data-state-version and data-stale hooks"
  - "installFakeServer: scripted watchlist API for browser specs"
affects: [02-07, 02-08, phase-06-sync]

actuals:
  tokens: 15300
  tasks: 3
  commits: 5
plan_head_before: 58ef8990c71dc1dc4dabe762d2567bf59d8249a2
plan_head_after: 2e015c8f7efdde53f57a022fec474e042b1124c8

tech-stack:
  added: []
  patterns:
    - "Every GET result passes through a pure reducer that returns the same object when it discards the event"
    - "Deferred UI work (announcement, scroll, select) is queued with the mutation answer's state_version and released by the list that covers it"
    - "Message text lives only in outcomeMessage, tickerError and messageLine; components hold none"

key-files:
  created:
    - frontend/lib/ticker.ts
    - frontend/lib/ticker.test.ts
    - frontend/lib/watchlist-state.ts
    - frontend/lib/watchlist-state.test.ts
    - frontend/lib/watchlist-sync.test.ts
    - frontend/components/MessageLine.tsx
    - test/tests/fake-server.ts
    - test/tests/watchlist-add.spec.ts
  modified:
    - frontend/lib/watchlist-sync.ts
    - frontend/lib/market-store.ts
    - frontend/components/AddForm.tsx
    - frontend/components/Header.tsx
    - frontend/components/WatchlistPanel.tsx
    - frontend/app/globals.css

key-decisions:
  - "reduceList is generic over the state type so WatchlistState keeps its extra fields without casts"
  - "addTicker resolves right after the mutation answer; the follow-up GET is not awaited, so a stale list never blocks the form"
  - "startWatchlist resets the store, the pending queue and the highest seen version, so a StrictMode remount starts clean"

patterns-established:
  - "installFakeServer(page, tickers): mutable list plus recorded calls plus one-shot scripted replies (status/json, abort, hold)"
  - "Held fake answers snapshot the list at request time, so a released answer is an old one"

requirements-completed: [WATCH-02, PLAT-05]

coverage:
  - id: D1
    description: "Every add outcome (empty, format, pending, 422, 409, 503, other status, network after one same-ID resend, unchanged) shows its message, keeps the text and focuses the input"
    requirement: WATCH-02
    verification:
      - kind: e2e
        ref: "test/tests/watchlist-add.spec.ts (19 tests)"
        status: pass
      - kind: unit
        ref: "frontend/lib/watchlist-state.test.ts#outcomeMessage add"
        status: pass
    human_judgment: false
  - id: D2
    description: "One request ID per user action, resent at most once and only after a network failure"
    requirement: PLAT-05
    verification:
      - kind: unit
        ref: "frontend/lib/watchlist-sync.test.ts#add request identity"
        status: pass
      - kind: e2e
        ref: "test/tests/watchlist-add.spec.ts#a network failure is sent once more with the same ID"
        status: pass
    human_judgment: false
  - id: D3
    description: "The list on screen only moves forward: older versions and answers issued before a generation change are discarded, a failed refetch keeps the list and is retried every 3 s"
    requirement: WATCH-02
    verification:
      - kind: unit
        ref: "frontend/lib/watchlist-state.test.ts#reduceList response"
        status: pass
      - kind: e2e
        ref: "test/tests/watchlist-add.spec.ts#a slow older list that arrives last is ignored"
        status: pass
    human_judgment: false
  - id: D4
    description: "The screen-reader announcement and the scroll wait until the list shows the added row"
    requirement: WATCH-02
    verification:
      - kind: e2e
        ref: "test/tests/watchlist-add.spec.ts#the announcement and the scroll wait until the list shows the added row"
        status: pass
    human_judgment: true
    rationale: "The browser test proves the status region text timing; whether a screen reader speaks it once is not asserted by any test"

duration: 75min
completed: 2026-12-01
status: complete
---

# Phase 2 Plan 05: Add-a-ticker UI contract (U-01) Summary

**Add form with every outcome shown, announced and recoverable: pure outcome and list-version rules, a guarded refetch loop with one 3 s retry timer, a 24px message line, and a scripted fake server driving 19 browser cases**

## Performance

- **Duration:** about 75 min (about 25 min of it waiting for `npm ci` and the first `uv sync` in the fresh worktree)
- **Tasks:** 3 (Tasks 1 and 2 as RED then GREEN commits)
- **Files modified:** 14

## Accomplishments

- `ticker.ts` and `watchlist-state.ts` hold every message text and every accept-or-discard decision as pure functions; 61 new unit tests fix them (no `fetch`, `document`, `setTimeout` or React in either file).
- `watchlist-sync.ts` sends each GET result through `reduceList`, keeps one retry timer, drops answers of an old mount, and releases the announcement, scroll and select work only when a list at least as new as the mutation answer's `state_version` is applied (one more GET is issued when the applied list is older).
- `AddForm` has the pending (`Adding`, `aria-disabled`, read-only input, `aria-busy`), invalid (`aria-invalid`, `aria-describedby`, text selected) and failed (text kept, input focused) states; both title-bar controls use the unlayered `.focus-inset` class so the 2px ring is drawn inside.
- `MessageLine` is an always-mounted `role="alert"` line (24px or 0), `WatchlistPanel` adds `watchlist-announce`, `data-state-version` and `data-stale`; `tickersStore` is gone and the header reads the list from `watchlistStore`.
- `test/tests/fake-server.ts` and `watchlist-add.spec.ts` cover each row of the outcome table, ordering races, the stale warning (hidden behind a message, back on the next keystroke, cleared by an applied GET), the 1024 x 768 layout, focus ring and tab order, and a live foreign-Origin 403.

## Task Commits

1. **Task 1: rules for outcomes, messages, versions and generations**
   - RED `aa47d10` (test): 32 of 42 tests failed on their assertions against neutral placeholder modules
   - GREEN `67ab515` (feat)
2. **Task 2: the list only moves forward and says when it is stale**
   - RED `7bdb600` (test): 17 of 19 tests failed against the 02-01 `watchlist-sync.ts`
   - GREEN `d78f1cf` (feat)
3. **Task 3: form states and every add outcome in the browser** - `2e015c8` (feat)

**Plan metadata:** the SUMMARY commit that follows this file.

## Files Created/Modified

- `frontend/lib/ticker.ts`, `ticker.test.ts` - ticker normalisation and the format and empty-input messages
- `frontend/lib/watchlist-state.ts`, `watchlist-state.test.ts` - outcome messages, message line, list reducer, settle
- `frontend/lib/watchlist-sync.ts`, `watchlist-sync.test.ts` - guarded refetch loop and add flow, tested with stubbed fetch and fake timers
- `frontend/components/MessageLine.tsx` - the 24px alert line
- `frontend/components/AddForm.tsx`, `WatchlistPanel.tsx`, `Header.tsx`, `frontend/lib/market-store.ts`, `frontend/app/globals.css` - states, hooks, single list store, `.focus-inset`
- `test/tests/fake-server.ts`, `watchlist-add.spec.ts` - scripted watchlist API and the browser cases

## Decisions Made

- The follow-up GET after a mutation answer is not awaited by `addTicker`; the form returns to `Add` as soon as the answer is known, as the UI-SPEC pending rule says.
- `reduceList` is generic (`<S extends ListState>`) instead of returning `ListState`; the plan's interface text says `ListState`, a generic with the same behavior also satisfies it.
- Reveal `select` stores `selected` in `watchlistStore` only. No row shows a selected state until 02-08, so the browser spec asserts the scroll to the existing row and the unit tests assert `selected`.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Type error from `reduceList` narrowing `WatchlistState` to `ListState`**
- **Found during:** Task 2 typecheck
- **Issue:** a non-generic `reduceList` dropped the extra store fields from the result type
- **Fix:** made it generic; `settleWaiting` takes and returns a whole `WatchlistState`
- **Files modified:** `frontend/lib/watchlist-state.ts`, `frontend/lib/watchlist-sync.ts`
- **Committed in:** `d78f1cf`

**2. [Rule 1 - Bug] Two bugs in my own spec data**
- **Found during:** Task 3 first browser run
- **Issue:** the 30-ticker fixture used `T0..T29` (digits fail the ticker rule) and the network-retry cases added `MSFT`, which is already in the default ten
- **Fix:** letter-only fixture tickers (`AA`..`BD`) and `PYPL`/`QQQ` for new tickers
- **Files modified:** `test/tests/watchlist-add.spec.ts`
- **Committed in:** `2e015c8`

**3. [Rule 1 - Bug] The "announcement waits" unit test did not hold the second GET**
- **Found during:** Task 2 GREEN run
- **Issue:** the refetch after the answer returned the new list at once, so the announcement was set before the test looked
- **Fix:** three gated GETs (older, older, newer) so the test releases them in an order that proves the wait
- **Files modified:** `frontend/lib/watchlist-sync.test.ts`
- **Committed in:** `d78f1cf`

**4. Process note on TDD**
- RED for Task 2 was shown against the previous committed `watchlist-sync.ts` (the new implementation was kept aside and restored after the RED commit). The RED runs were read from the Vitest console output; `gsd_run check tdd-red-evidence` was not run (the plan is `type: execute`, not `type: tdd`).

---

**Total deviations:** 3 auto-fixed (3 Rule 1), 1 process note
**Impact on plan:** none on scope; no file outside `files_modified` (plus the `watchlist-sync.test.ts` the artifacts list names) changed.

## Issues Encountered

- The first `bash test/run-local.sh` timed out twice at the 60 s webServer limit because the worktree's `backend/.venv` did not exist yet. `uv sync --frozen` (with `UV_LINK_MODE=copy`) once, then the runs passed. No lock or dependency changed.

## Test Results

- `npm --prefix frontend test`: 9 files, 111 tests passed (baseline 50, 61 new)
- `npm --prefix frontend run typecheck`: clean
- `bash test/run-local.sh` (all specs): 61 passed, 1 skipped (`resilience.spec.ts`, skipped when `E2E_LOCAL=1` by Phase 1 design), 0 failed
- `rows.spec.ts`, `header.spec.ts`, `watchlist-edit.spec.ts` unchanged and passing, including the banner 29px below the panel top
- Nothing started by this plan still listens on 8010

## Known Stubs

None.

## Threat Flags

None. T-02-16 (text nodes only, letters and dots only), T-02-17 (pending state, one UUID, aria-disabled) and T-02-18 (version and generation guards with out-of-order tests) are mitigated as planned.

## Next Phase Readiness

- 02-07 can call `reduceList` with `{ type: "restart" }`; `watchlist-sync.ts` has no restart entry point yet (it was not in this plan's exports), so the retry-loop cancel on restart still has to be added there.
- 02-08 can reuse `outcomeMessage("remove", ...)`, `Pending`/`settle` and the `selected` and `reveal` fields.

## Self-Check: PASSED

All created files exist; commits `aa47d10`, `67ab515`, `7bdb600`, `d78f1cf`, `2e015c8` are in the branch history.

---
*Phase: 02-interactive-terminal*
*Completed: 2026-12-01*
