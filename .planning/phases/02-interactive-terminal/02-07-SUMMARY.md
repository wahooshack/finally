---
phase: 02-interactive-terminal
plan: 07
subsystem: market-data-and-watchlist-ui
tags: [simulator, session-baseline, watchlist, formatChange, playwright, vitest]

requires:
  - phase: 02-interactive-terminal
    provides: "Plans 02-04 and 02-05: watchlist rows, quotesStore, add-a-ticker UI"
provides:
  - "GBMSimulator._last: a re-added ticker continues from its last simulated price (WR-04 fixed)"
  - "formatChange: signed session change text, at most 7 characters"
  - "quote-cells.ts: usePriceCell (moved), useChangeCell, statusOf"
  - "Chg % column in the final row layout with a reserved 72 x 40 sparkline slot"
affects: [02-08, 02-09, watchlist, chart]

actuals:
  tokens: 6500
  tasks: 2
  commits: 4
plan_head_before: 1861532d8bc60de1407ac5fd2e34eb48cfc06fc7
plan_head_after: d0027b8af58f4544ae5c2ae9141c7813cb513835

tech-stack:
  added: []
  patterns:
    - "Imperative DOM cells (text, title, data-sign) subscribed to quotesStore, never React state"
    - "Decimal range of formatChange chosen from the rounded value"

key-files:
  created:
    - frontend/components/quote-cells.ts
    - backend/tests/api/test_session_baseline.py
    - test/tests/session-change.spec.ts
  modified:
    - backend/app/market/simulator.py
    - backend/tests/market/test_simulator.py
    - backend/tests/market/test_simulator_source.py
    - frontend/lib/format.ts
    - frontend/lib/format.test.ts
    - frontend/components/WatchlistRow.tsx
    - frontend/app/globals.css
    - test/tests/rows.spec.ts

key-decisions:
  - "formatChange takes its decimals from the rounded value (99.996 gives +100.0%, 999.96 gives +1000%), so the text never exceeds 7 characters"
  - "The sign colour is derived from the formatted text, so a value that rounds to zero is muted; the null placeholder is excluded by matching a minus followed by a digit"
  - "The baseline in the title uses formatPrice"
  - "statusOf moved to quote-cells.ts and is exported, since both cells and the row need it"

patterns-established:
  - "Cells that follow the 2 Hz stream live in quote-cells.ts and write to the DOM in an effect with symmetric cleanup"

requirements-completed: [MKT-02]

duration: about 60min
completed: 2026-12-01
status: complete

coverage:
  - id: D1
    description: "A re-added ticker continues from its last simulated price while its baseline is kept (seeded and unknown tickers, three cycles)"
    requirement: MKT-02
    verification:
      - kind: unit
        ref: "backend/tests/market/test_simulator.py#TestReAdd"
        status: pass
      - kind: integration
        ref: "backend/tests/market/test_simulator_source.py#TestReAddKeepsSessionChange"
        status: pass
    human_judgment: false
  - id: D2
    description: "Two readers at different times, over REST and SSE, get the same session_id and session_baseline per ticker"
    requirement: MKT-02
    verification:
      - kind: integration
        ref: "backend/tests/api/test_session_baseline.py#test_two_readers_at_different_times_share_session_and_baseline"
        status: pass
      - kind: e2e
        ref: "test/tests/session-change.spec.ts#a page opened 3 s later shows the same session baseline"
        status: pass
    human_judgment: false
  - id: D3
    description: "formatChange text rules and the 7 character bound"
    requirement: MKT-02
    verification:
      - kind: unit
        ref: "frontend/lib/format.test.ts#formatChange"
        status: pass
    human_judgment: false
  - id: D4
    description: "Every row shows the signed session change with colour, title and muted state when not fresh; Waiting rows show --; layout stays 48px with aligned columns and no wrapping"
    requirement: MKT-02
    verification:
      - kind: e2e
        ref: "test/tests/session-change.spec.ts (5 fake-stream cases)"
        status: pass
      - kind: e2e
        ref: "test/tests/rows.spec.ts and header.spec.ts via bash test/run-local.sh"
        status: pass
    human_judgment: false
---

# Phase 2 Plan 07: Session change per ticker and the re-add fix Summary

**Last-price memory in the GBM simulator fixes WR-04 (a re-added ticker no longer jumps from a random reseed), and every watchlist row now shows the backend session change as signed text from a DOM-written Chg % cell.**

## Performance

- **Duration:** about 60 min
- **Tasks:** 2 (both TDD)
- **Files modified:** 11

## Accomplishments

- WR-04 fixed: `GBMSimulator` stores the price of a removed ticker in `_last` and reuses it on re-add. The cache keeps the baseline, so the session change continues from the original baseline instead of showing a gain out of nowhere.
- `formatChange` produces `+1.23%`, `-0.45%`, `0.00%`, `+123.5%`, `+1234%` and `--`, never more than 7 characters, ASCII minus.
- `quote-cells.ts` holds `usePriceCell` (moved unchanged), the new `useChangeCell` and the exported `statusOf`. The change cell writes text, `title` and `data-sign` imperatively and reads only `session_change_percent` and `session_baseline`.
- `WatchlistRow` has the final layout: 222px flexible left block (ticker, price group, 64px Chg % on line 1; status and source time on line 2) and a reserved 72 x 40 `row-sparkline-{T}` slot, still 48px.
- Browser proof: a page opened 3 s later shows the same baseline title as the first page, and REST gives identical `session_baseline` and `session_id` for all ten tickers on two calls.

## TDD evidence (RED before GREEN)

**WR-04, RED run on the unfixed simulator** (commit `f223b91`, assertion failures, not errors):

- `TestReAdd::test_unknown_ticker_keeps_its_price_over_three_cycles`: `assert 215.47892423056362 == 125.94608478064555`. The unknown ticker ZZZ was reseeded at random on re-add; this is the root cause shown in RESEARCH Q1.
- `TestReAdd::test_seeded_ticker_keeps_its_price_over_three_cycles`: `assert 190.0 == 190.16602599468519`. A seeded ticker snapped back to its seed price.
- `TestReAddKeepsSessionChange::test_baseline_and_last_price_survive_remove_and_re_add`: `assert 190.0 == 190.02382740819942` at source level, with the cache baseline unchanged, which is exactly the defect: price reset, baseline kept.
- Semantic assessment: each target test executed and failed on the planned assertion (price after re-add differs from the last price) for the intended reason. The remaining new tests (never-seen tickers, removed ticker not stepped, new cache is a new session, app-level shared baseline) already passed on the unfixed code, as they pin existing behaviour. 4 failed, 39 passed in that run.
- Not run through `gsd_run check tdd-red-evidence`: `workflow.tdd_mode` is not enabled in this project and the pytest console format is not one of the classifier's adapters.

**formatChange, RED** (commit `7c58f9d`): 16 failed, 6 passed, all failures `formatChange is not a function`.

**GREEN:** `fix` commit `97516b2` (backend 353 passed) and `feat` commit `d0027b8` (frontend 127 passed).

## Task Commits

1. **Task 1: re-added ticker continues from its last price (WR-04)**
   - `f223b91` test(02-07): failing tests for last-price memory
   - `97516b2` fix(02-07): continue a re-added ticker from its last simulated price
2. **Task 2: signed session change in every row**
   - `7c58f9d` test(02-07): failing tests for formatChange
   - `d0027b8` feat(02-07): show the signed session change in every watchlist row

## Decisions Made

See `key-decisions`. No decision outside the plan's own list.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] "--" was classified as a negative change**
- **Found during:** Task 2, first `bash test/run-local.sh` run (session-change.spec.ts, null case)
- **Issue:** `useChangeCell` derived `data-sign` with `text.startsWith("-")`, and the null placeholder `--` starts with a hyphen, so a null change got `data-sign="down"` and rendered red.
- **Fix:** `down` now requires `/^-\d/`.
- **Files modified:** `frontend/components/quote-cells.ts`
- **Verification:** the spec passes on the rerun (67 passed, 1 skipped).
- **Committed in:** `d0027b8` (the failing run happened before the task commit)

**2. [Test adjustment] Own test assumptions corrected before the RED commit**
- `test_session_baseline.py` first asserted baseline equals price and a +10% change. The simulator loop steps once immediately and the second reading was 1.1 times the first price, not the baseline, so the test now computes the expected change from the baseline and the second price. Test-only, fixed before any commit.

---

**Total deviations:** 1 auto-fixed bug (Rule 1), 1 test correction. **Impact:** none on scope.

## Issues Encountered

- The first `npm ci` in the fresh worktree took about 3 minutes; no effect on results.
- `rows.spec.ts` needed only the screen-reader test extended with the `Session change` label; no other adaptation was required.

## Verification run (observed counts)

- `uv run pytest` in backend: 353 passed (baseline 346 plus 7 new); `ruff check app tests`: clean.
- `npm --prefix frontend test`: 127 passed in 9 files (baseline 111 plus 16 new); `npm --prefix frontend run typecheck`: clean.
- `bash test/run-local.sh`: 67 passed, 1 skipped (resilience.spec.ts under E2E_LOCAL, expected; baseline was 61 passed, 1 skipped). Includes header.spec.ts (ten rows in view at 1024 x 768) and the 6 new session-change cases.
- Fixture specs (`E2E_LOCAL=1 E2E_FIXTURE=1`): 3 passed.
- `grep -c "_last" backend/app/market/simulator.py`: 4 (needs at least 3). The only `formatChange(` call under `frontend/components` takes `q?.session_change_percent`.
- No listener remains on ports 8010 or 8011 (only TIME_WAIT sockets).

## Known Stubs

`row-sparkline-{T}` is an empty reserved 72 x 40 `aria-hidden` slot. This is the UI-SPEC state for fewer than two points; 02-09 draws the line. Not a defect for this plan's goal.

## Threat Flags

None. T-02-19 mitigated (last-price memory, reproduce-first tests, display reads only the backend field); T-02-20 accepted; T-02-SC: no dependency added.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

02-08 can add the Remove control and the browser remove-and-re-add scenario on top of the backend guarantee; 02-09 can mount sparklines in the existing `row-sparkline-{T}` slot.

---
*Phase: 02-interactive-terminal*
*Completed: 2026-12-01*

## Self-Check: PASSED

Created files exist (`frontend/components/quote-cells.ts`, `backend/tests/api/test_session_baseline.py`, `test/tests/session-change.spec.ts`); commits `f223b91`, `97516b2`, `7c58f9d`, `d0027b8` are ancestors of HEAD.
