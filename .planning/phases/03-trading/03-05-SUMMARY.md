---
phase: 03-trading
plan: 05
subsystem: ui
tags: [react, typescript, playwright, portfolio, positions, sse]

requires:
  - phase: 03-trading
    provides: "03-04 portfolioStore, valuePortfolio, restartPortfolio, onPortfolioVersion; 03-09 formats and reducer"
provides:
  - "Positions panel: title-bar Profit and valuation status, loading, failure and empty states, sticky-header table"
  - "Positions row: 40px two-line holding, per-cell store subscriptions, stale and unavailable sub-rows, row click selects the chart ticker"
  - "Portfolio refetch on a backend restart and on a higher feed_status state_version"
affects: [03-06, 03-10]

actuals:
  tokens: 14000
  tasks: 2
  commits: 2

tech-stack:
  added: []
  patterns:
    - "Per-cell useStores primitive selectors over [quotesStore, clockStore]; reuse of the .change-cell sign and muted CSS"
    - "Scroll container is position: relative so sr-only labels cannot stretch the page"

key-files:
  created:
    - frontend/components/PositionsPanel.tsx
    - frontend/components/PositionRow.tsx
    - test/tests/positions.fixture.spec.ts
    - test/tests/positions.spec.ts
  modified:
    - frontend/app/page.tsx
    - frontend/app/globals.css
    - frontend/lib/stream-client.ts
    - test/tests/layout.spec.ts

key-decisions:
  - "Only the ticker column is a fixed 64px; the other three columns share the remaining width, so the ellipsis rule for a 10-character ticker holds at 1440 x 900 with four columns"
  - "Table has four columns; the Action column with Sell all is the 03-10 slice"
  - "position-status-{T} and data-status sit on the sub-row td, whose text is the status sentence"

requirements-completed: [PORT-02, PORT-01, UI-05, WATCH-06]

plan_head_before: cef8c1b4d281b7374073e4bbc602a212a1a2e758
plan_head_after: 7eb94e3b7406b060fd946d8583fe8782aa5d9b91

coverage:
  - id: D1
    description: "Positions rows live from the quote store, two-line 40px, sorted by ticker, row and ticker button select the chart"
    requirement: PORT-02
    verification:
      - kind: e2e
        ref: "test/tests/positions.fixture.spec.ts#holdings show live values, profit, and select the chart ticker"
        status: pass
    human_judgment: false
  - id: D2
    description: "Profit in the title bar with the valuation status; empty state reads $0.00 and Fresh"
    requirement: PORT-01
    verification:
      - kind: e2e
        ref: "test/tests/positions.fixture.spec.ts#a fresh start shows the empty line, zero profit and a fresh valuation"
        status: pass
    human_judgment: false
  - id: D3
    description: "Stale and unavailable holdings stay listed with sub-rows; Profit and Total blank; ageing works with the stream closed"
    requirement: UI-05
    verification:
      - kind: e2e
        ref: "test/tests/positions.spec.ts#an unavailable holding stays listed with dashes, a sub-row and a blank total"
        status: pass
      - kind: e2e
        ref: "test/tests/positions.spec.ts#a holding ages into Stale on the local clock while the stream is closed"
        status: pass
      - kind: e2e
        ref: "test/tests/positions.fixture.spec.ts#aged quotes turn stale with a sub-row, indicative values and a blank profit"
        status: pass
    human_judgment: false
  - id: D4
    description: "Loading, failed first load with 3 s retry, failed refetch keeps rows and sets data-stale"
    requirement: PORT-02
    verification:
      - kind: e2e
        ref: "test/tests/positions.spec.ts (loading and failure, failed refetch)"
        status: pass
    human_judgment: false
  - id: D5
    description: "Restart and a higher state_version refetch the portfolio once; holdings go Unavailable until frames refill"
    requirement: PORT-01
    verification:
      - kind: e2e
        ref: "test/tests/positions.spec.ts (new session, higher state_version)"
        status: pass
    human_judgment: false
  - id: D6
    description: "Long ticker ellipsis, tiny quantity cue, six-row body scroll with sticky header and no page scroll, 40px rows"
    requirement: PORT-02
    verification:
      - kind: e2e
        ref: "test/tests/positions.spec.ts#long text, tiny quantities and many rows at 1440 x 900"
        status: pass
    human_judgment: false
  - id: D7
    description: "Visual polish of the Positions panel (spacing, colour, focus ring on a table row)"
    requirement: PORT-02
    human_judgment: true
    rationale: "No test asserts the visual result; a person should look at the panel at 1024 x 768 and 1440 x 900"

duration: 55min
completed: 2026-12-03
status: complete
---

# Phase 3 Plan 05: Positions Panel Summary

**A live Positions panel with Profit and valuation status in its title bar, two-line 40px rows that label stale and unavailable holdings instead of hiding them, and portfolio refetch on backend restart and on a higher state_version.**

## Performance

- **Duration:** about 55 min, most of it waiting for the first `npm ci` in the fresh worktree
- **Tasks:** 2
- **Files:** 8 (4 created, 4 modified)

## Accomplishments
- `PositionsPanel` shows `Loading positions`, `Could not load positions. Retrying.`, the empty line, or the table (`data-state-version`, `data-stale`); Profit is `formatSignedUsd(total - 10000)` coloured by sign, `--` unless every holding is fresh, with the valuation as shape plus word.
- `PositionRow` renders each holding as a 40px row; price, P&L and P&L % subscribe individually to quotes and the shared clock, so a tick re-renders only changed cells. A stale holding shows muted indicative values and `Stale, {age} old. Indicative. Trading paused.`; an unavailable one shows `--` and its sub-row. No holding is hidden or valued at zero.
- `stream-client` calls `restartPortfolio()` on a new session and `onPortfolioVersion()` on every `feed_status`.
- Scrollbar thumb is now `--color-muted` on `--color-raised`; table rows get the same inset focus outline as watchlist rows.
- `layout.spec.ts` now expects four placeholder lines.

## Task Commits

1. **Task 1: Positions panel, rows, Profit and valuation** - `473e4fe` (feat)
2. **Task 2: Restart and state_version refetch, degraded-state specs** - `7eb94e3` (feat)

## Decisions Made
See key-decisions. The colgroup deviation is recorded below.

## Deviations from Plan

**1. [Rule 1 - Bug] sr-only labels stretched the page when the table scrolled**
- **Found during:** Task 2 (the 1440 x 900 many-rows test)
- **Issue:** the visually hidden cell labels are `position: absolute` and had no positioned ancestor, so rows below the fold pushed the document scroll height past the viewport.
- **Fix:** the table's scroll container is `relative`, making it their containing block and clipping them.
- **Files modified:** `frontend/components/PositionsPanel.tsx`
- **Commit:** `7eb94e3`

**2. [Rule 1 - Spec conflict] Column widths**
- **Found during:** Task 1 design
- **Issue:** a fixed-layout table at `width: 100%` shares extra width in proportion, so a 64px ticker column grows to about 84px at 1440 x 900 with four columns, and a 10-character ticker would no longer be cut with an ellipsis as the plan requires.
- **Fix:** only the ticker column has a width (64px); the other three share the rest, with a 288px table minimum.
- **Files modified:** `frontend/components/PositionsPanel.tsx`
- **Commit:** `473e4fe`

**3. [Test setup] Fresh worktree dependencies** - `uv sync` and `npm ci` ran first; no code change.

**Total deviations:** 2 auto-fixed (both Rule 1). **Impact:** none on scope; the column change is a layout detail.

## Issues Encountered
- Two of my own spec expectations were wrong on the first run (profit arithmetic with a 9,000 cash fixture); the fixture cash is now 9,800. Not a product bug.

## Verification Results
- `npm --prefix frontend test`: 15 files, 300 tests passed; `npm --prefix frontend run typecheck` clean.
- `E2E_FIXTURE=1 bash test/run-local.sh positions.fixture.spec.ts`: 4 passed.
- `bash test/run-local.sh positions.spec.ts restart-notice.spec.ts tab-sync.spec.ts layout.spec.ts`: 26 passed (3 layout, 7 positions, 10 restart-notice, 6 tab-sync).
- Full non-fixture suite: 140 passed, 2 skipped (pre-existing). Full fixture suite: 14 passed.
- All acceptance greps pass; nothing listens on 8010 or 8011.

## Known Stubs
None. The Action column and Sell all are intentionally the 03-10 slice.

## Threat Flags
None. T-03-14 mitigated: every holding renders a row, values are `--` without a price and muted when stale, the sub-row states why, and positions.spec.ts asserts each state.

## Next Phase Readiness
Ready for 03-10 (Sell all column on the table) and 03-06 (trade bar). The `position-row-{T}` and `position-select-{T}` ids are in place.

## Self-Check: PASSED
