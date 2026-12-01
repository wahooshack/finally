---
phase: 02-interactive-terminal
plan: 08
subsystem: watchlist-remove-and-selection
tags: [fastapi, sqlite, idempotency, react, playwright, vitest, touch, focus]

requires:
  - phase: 02-interactive-terminal
    provides: "run_mutation, outcomeMessage, Pending/settle, installFakeServer, quote-cells, 72 x 40 sparkline slot (02-01, 02-04, 02-05, 02-07)"
provides:
  - "DELETE /api/watchlist/{ticker}?request_id= with replay, 409, 404 stored, 503 and the origin guard"
  - "remove_from_watchlist(con, ticker) -> new state_version or None"
  - "resolveSelection, focusAfterRemoval, removeTabIndex (pure, no DOM or React)"
  - "removeTicker and select in watchlist-sync; every applied list resolves the selection"
  - "Row select button, RemoveButton, data-selected row, touch-safe visibility rules"
affects: [02-09, 02-10, chart, phase-03-held-tickers, phase-06-sync]

actuals:
  tokens: 21000
  tasks: 3
  commits: 5
plan_head_before: 67e0969f216cfa4cd2929203ae253156ac2e7605
plan_head_after: 4827554af647be9ff64530ee62ce92b7806bea21

tech-stack:
  added: []
  patterns:
    - "Hidden controls take no pointer events (opacity 0 plus pointer-events none), re-enabled by hover, focus-within or selection; hover: none keeps only the selected row"
    - "Focus after a row leaves the list is decided from a remembered focused ticker plus the before and after lists, not from blur"
    - "One twice() helper owns the one-ID, one-same-ID-resend rule for add and remove"

key-files:
  created:
    - frontend/components/RemoveButton.tsx
    - test/tests/watchlist-remove.spec.ts
  modified:
    - backend/app/db/mutations.py
    - backend/app/api/watchlist.py
    - backend/tests/api/test_watchlist_mutations.py
    - frontend/lib/watchlist-state.ts
    - frontend/lib/watchlist-state.test.ts
    - frontend/lib/watchlist-sync.ts
    - frontend/lib/watchlist-sync.test.ts
    - frontend/components/WatchlistRow.tsx
    - frontend/components/WatchlistPanel.tsx
    - frontend/app/globals.css
    - test/tests/rows.spec.ts
    - test/tests/watchlist-edit.spec.ts

key-decisions:
  - "Operation string of DELETE is the route template, so the ticker lives only in the hashed fields and reuse for another ticker or for an add is 409"
  - "A 404 is stored as the final response, so the same ID answers 404 again after the ticker was re-added"
  - "The route never checks positions: the reconcile loop reads watchlist united with positions, so a held ticker keeps its subscription"
  - "removeTicker resolves right after the mutation answer; the follow-up GET is not awaited (as for add)"
  - "A 404 or a network failure queues a Pending with version 0 and no announcement; only a 200 announces"
  - "On mobile emulation the hover: none block hides focus-within and hover reveals, only the selected row shows its control"

patterns-established:
  - "Mutation tests on the fake server hold an answer with gate() and release it to prove ordering"

requirements-completed: [PLAT-05, PLAT-06, MKT-02, WATCH-02]

coverage:
  - id: D1
    description: "DELETE removes a listed ticker with version plus one; absent gives a stored 404; same-ID replay (also across re-add), 409 for another ticker or an add's ID, 422 without a row, 503 when locked, 403 for a foreign Origin"
    requirement: PLAT-05
    verification:
      - kind: integration
        ref: "backend/tests/api/test_watchlist_mutations.py#TestRemove"
        status: pass
    human_judgment: false
  - id: D2
    description: "A held ticker keeps its subscription after removal, an unheld one is dropped by reconcile within 2 s"
    requirement: PLAT-06
    verification:
      - kind: integration
        ref: "backend/tests/api/test_watchlist_mutations.py#TestRemoveSubscription"
        status: pass
    human_judgment: false
  - id: D3
    description: "Remove and re-add puts the ticker last with the same session_baseline, in the API and in the browser"
    requirement: MKT-02
    verification:
      - kind: integration
        ref: "backend/tests/api/test_watchlist_mutations.py#test_remove_and_re_add_keep_the_session_baseline"
        status: pass
      - kind: e2e
        ref: "test/tests/watchlist-edit.spec.ts#a removed and re-added ticker goes to the end and keeps its session baseline"
        status: pass
    human_judgment: false
  - id: D4
    description: "Selection, focus and tab-order rules and the removeTicker flow (identity, outcomes, announcement timing)"
    requirement: WATCH-02
    verification:
      - kind: unit
        ref: "frontend/lib/watchlist-state.test.ts#resolveSelection, #focusAfterRemoval, #removeTabIndex"
        status: pass
      - kind: unit
        ref: "frontend/lib/watchlist-sync.test.ts#remove request identity, #remove results, #selection"
        status: pass
    human_judgment: false
  - id: D5
    description: "Every remove outcome in the browser (message, focus, row presence), keyboard path with 13 and 14 tab stops, touch case with zero DELETE on the first tap, one selected row, rows 48px"
    requirement: WATCH-02
    verification:
      - kind: e2e
        ref: "test/tests/watchlist-remove.spec.ts (23 tests)"
        status: pass
    human_judgment: false
  - id: D6
    description: "The control looks like the UI-SPEC (24px button, 8px glyph, selected bar, inset ring) and feels right to use"
    requirement: WATCH-02
    verification: []
    human_judgment: true
    rationale: "Dimensions, visibility and rings are asserted, but whether the placement over the sparkline end and the selected-row bar read well is a visual judgment no test makes"

duration: about 100min (about 40 min of it waiting for npm ci)
completed: 2026-12-01
status: complete
---

# Phase 2 Plan 08: Remove a ticker and choose one (U-02) Summary

**DELETE /api/watchlist/{ticker} with the same replay, 409, 503 and origin guarantees as add, and a row UI where a click selects, a hover/focus/selected-only 24px control removes, and a touch tap never removes by accident.**

## Performance

- **Duration:** about 100 min wall clock
- **Tasks:** 3 (Tasks 1 and 2 as RED then GREEN commits, Task 3 as one feat commit)
- **Files modified:** 14 (2 created)

## Accomplishments

- `remove_from_watchlist` deletes the row and bumps `state_version` with RETURNING, or returns None; the route stores a 404 as the final response, so a replay after a re-add still answers 404 and removes nothing.
- A removed ticker that is held stays subscribed (reconcile unites watchlist and positions); an unheld one is dropped within 2 s. A remove then re-add through the simulator app lands last with the same `session_baseline`.
- `resolveSelection`, `focusAfterRemoval` and `removeTabIndex` are pure; `watchlist-sync` runs `resolveSelection` after every applied list and exposes `select` and `removeTicker`.
- Row: ticker is a `row-select-{T}` button (`title`, `aria-current`, hidden " chart"), selected row has `data-selected` with the 4px blue bar, `RemoveButton` is 24px at 8px/12px with the 8px cross or the accent half circle while pending.
- Visibility: opacity 0 and `pointer-events: none` until row hover, focus-within or selection; under `hover: none` only the selected row shows it. Proven by mutation: with `pointer-events` forced to `auto` the touch spec fails at the first tap.

## Task Commits

1. **Task 1: remove route**
   - RED `9fc95ef` (test): 14 of 39 tests in `test_watchlist_mutations.py` failed on their assertions (the unknown DELETE path answered the 404 JSON of the not-found router); 25 passed, among them the replay-of-404 and 403 cases, which already held by accident of that router.
   - GREEN `9e6ffff` (feat)
2. **Task 2: selection, focus, tab-order rules and removeTicker**
   - RED `f1ffc58` (test): 29 of 156 tests failed, all `resolveSelection/focusAfterRemoval/removeTabIndex/removeTicker/select is not a function`; the 127 earlier tests passed.
   - GREEN `78568cc` (feat)
3. **Task 3: row controls and browser scenarios** - `4827554` (feat)

**Plan metadata:** the docs commit following this file.

## TDD evidence

- Plan type is `execute`, so `gsd_run check tdd-red-evidence` was not run (same as 02-05 and 02-07); RED output was read from the pytest and Vitest consoles.
- Semantic assessment, Task 1: the DELETE tests failed because the route did not exist (status 404 with another detail, 405-free), the intended reason. Semantic assessment, Task 2: failures are "is not a function" for the named new exports, the same RED shape 02-07 used for `formatChange`. The `selection` test that needs no new function (`first applied list selects the first ticker`) failed on `expected null to be "AAPL"`.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Own test assumptions in the first browser run**
- **Found during:** Task 3, first `run-local.sh tests/watchlist-remove.spec.ts` (21 of 23 passed)
- **Issue:** (a) Playwright treats `aria-disabled` as not enabled, so a second `.click()` on the pending button waited until timeout; (b) the Shift+Tab expectation forgot that a row's Remove leaves the tab order when focus leaves the row.
- **Fix:** the second click is a DOM `click()`; the Shift+Tab test asserts the Remove joins and leaves the order. Implementation unchanged.
- **Files modified:** `test/tests/watchlist-remove.spec.ts`
- **Committed in:** `4827554`

**2. [Rule 1 - Bug] Own test race in `watchlist-edit.spec.ts`**
- **Found during:** Task 3, full run (90 passed, 1 failed)
- **Issue:** the list was read before the refetch had added the re-added row.
- **Fix:** wait for the `PYPL` row before reading the order.
- **Files modified:** `test/tests/watchlist-edit.spec.ts`
- **Committed in:** `4827554`

**3. [Test design] "Focus outside the removed row is not moved" uses a DOM click**
- A mouse click on Remove focuses the button, which puts focus inside the row, so the rule correctly moves it; the focus-outside case therefore clicks programmatically.

---

**Total deviations:** 2 auto-fixed (2 Rule 1), 1 test-design note. **Impact:** none on scope or on production code; no file outside `files_modified` changed.

## Issues Encountered

- A fresh worktree needs `uv sync --frozen` and `npm ci --ignore-scripts` (about 40 min together); no lock or dependency changed.
- The watchlist-edit real-backend spec depends on the first test of the same file having added `PYPL` (one worker, file order); it ends by removing `PYPL` and `ZZZ` and asserts the API lists exactly the ten defaults.

## Verification run (observed counts)

- `uv run pytest tests/api -q`: 127 passed. `uv run pytest -q`: 369 passed (baseline 353, +16). `uv run ruff check app tests`: all checks passed.
- `npm --prefix frontend test`: 156 passed in 9 files (baseline 127, +29). `npm --prefix frontend run typecheck`: clean.
- `bash test/run-local.sh`: 91 passed, 1 skipped (`resilience.spec.ts` under `E2E_LOCAL`, expected), 0 failed (baseline 67 passed, 1 skipped; +23 remove specs, +1 edit spec).
- `E2E_LOCAL=1 E2E_FIXTURE=1 npm --prefix test test`: 3 passed.
- `grep -nE '\bfetch\(|\bdocument\.|from .react' frontend/lib/watchlist-state.ts` exits 1 (no match).
- No listener remains on 8010 or 8011. Docker containers and ports 8000 and 8002 were not touched.

## Known Stubs

`row-sparkline-{T}` is still the empty reserved 72 x 40 slot (02-09 draws it); not a defect for this plan.

## Threat Flags

None. T-02-21 (origin guard test on DELETE), T-02-22 (`Ticker` validation, bound parameter, 422 matrix) and T-02-23 (pointer-events rule, touch spec, mutation-checked) are mitigated; T-02-SC: no dependency added.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- 02-09 (sparkline, chart) can read `selected` from `watchlistStore` and mount into the existing slot; the Remove button overlays the right 24px of it.
- Held-ticker retention (Phase 3) still passes an empty held set; removal of a held ticker already keeps its subscription on the backend.

## Self-Check: PASSED

- `frontend/components/RemoveButton.tsx` and `test/tests/watchlist-remove.spec.ts` exist.
- Commits `9fc95ef`, `9e6ffff`, `f1ffc58`, `78568cc`, `4827554` are ancestors of HEAD.

---
*Phase: 02-interactive-terminal*
*Completed: 2026-12-01*
