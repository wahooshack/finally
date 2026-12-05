---
phase: 02-interactive-terminal
plan: 10
subsystem: frontend-chart
tags: [lightweight-charts, react, vitest, playwright, area-series]

requires:
  - phase: 02-interactive-terminal
    provides: "pointsOf, subscribeSeries, chartTheme, sessionStore, statusOf in lib/live-quote.ts, watchlistStore.selected (02-08, 02-09)"
provides:
  - "chart-view.ts: chartState, CHART_TEXT, axisTime, FIT_POINTS (pure, unit-tested)"
  - "status-words.ts and QuoteState.tsx: the quote and connection words, shapes and colours defined once, used by the row and the chart header"
  - "ChartPanel, ChartHeader, PriceChart: the Chart panel with header, four canvas states and the live blue AreaSeries of the selected ticker"
  - "usePriceText: price text without flash, for the chart header"
affects: [02-11, phase-03-held-tickers, phase-06-bounds]

actuals:
  tokens: 10600
  tasks: 2
  commits: 4
plan_head_before: 6d88c7b28eac7a017acc958ed17b25b51c4f5462
plan_head_after: 288c49807985664da454f81288b71fbddc37c734

tech-stack:
  added: []
  patterns:
    - "The main chart reads the same buffer as the row sparkline: setData on selection or reset, update per accepted point, never a rebuild per tick"
    - "React state of the chart panel changes only with the selection, the status word, the one-second age text and the chart-state value; prices and counts are written to the DOM"
    - "Status words live once in components/status-words.ts"

key-files:
  created:
    - frontend/lib/chart-view.ts
    - frontend/lib/chart-view.test.ts
    - frontend/components/status-words.ts
    - frontend/components/QuoteState.tsx
    - frontend/components/ChartPanel.tsx
    - frontend/components/ChartHeader.tsx
    - frontend/components/PriceChart.tsx
    - test/tests/chart.spec.ts
  modified:
    - frontend/components/Header.tsx
    - frontend/components/WatchlistRow.tsx
    - frontend/components/quote-cells.ts
    - frontend/app/page.tsx
    - test/tests/layout.spec.ts

key-decisions:
  - "chart-state text lives in ChartPanel.tsx (one hook, re-renders only when the state value changes) and PriceChart.tsx owns only the canvas, so the state copy needs no second subscription path"
  - "The stale age text is the source age (quoted_at on the shared clock), matching the header's Source age cue"
  - "chart-connection is the test id of the connection word itself, not of the group, so its text is exactly Reconnecting or Disconnected"
  - "At the 1,000-point cap the main chart keeps using update (plan decision); the drawn area may exceed 1,000 points until the next selection and UI-07 in Phase 6 owns that bound"

patterns-established:
  - "Canvas pixel probe for the main chart: count pixels with alpha at least 60 and blue minus red above 100; above 300 when fresh and ready, below 30 when muted"
  - "Specs that look at canvas pixels run without the fake clock, because the Playwright fake clock also freezes requestAnimationFrame and the library paints from it"

requirements-completed: [WATCH-05, MKT-02]

coverage:
  - id: D1
    description: "chartState, CHART_TEXT, axisTime (local HH:MM:SS, no shift) and FIT_POINTS"
    requirement: WATCH-05
    verification:
      - kind: unit
        ref: "frontend/lib/chart-view.test.ts (12 tests)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Chart header: ticker, price, session change and status for every row of the Header state table; no flash; stale mutes and shows Quote age old; Reconnecting and Disconnected only in those states; 32px one line at 1024 x 768 with a 10-character ticker"
    requirement: MKT-02
    verification:
      - kind: e2e
        ref: "test/tests/chart.spec.ts#chart header (9 tests)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Canvas states empty, waiting, collecting and ready; live point growth; switching tickers and back keeps the count; out-of-order frames and the stale switch raise no page error; muted line and fill when not fresh"
    requirement: WATCH-05
    verification:
      - kind: e2e
        ref: "test/tests/chart.spec.ts#chart canvas (6 tests, canvas pixel probes)"
        status: pass
    human_judgment: false
  - id: D4
    description: "TradingView attribution inside the canvas, visible and not covered; canvas follows its container between 1440 x 900 and 1024 x 768 and stays at least 210px high"
    verification:
      - kind: e2e
        ref: "test/tests/chart.spec.ts#chart canvas (attribution and resize tests)"
        status: pass
    human_judgment: false
  - id: D5
    description: "Against the real backend the selected ticker reaches ready within 10 s and its count grows"
    requirement: WATCH-05
    verification:
      - kind: e2e
        ref: "test/tests/chart.spec.ts#real backend"
        status: pass
    human_judgment: false
  - id: D6
    description: "How the blue area, header and axis look over two minutes of live ticks, panning and zooming, and that nothing flickers"
    verification: []
    human_judgment: true
    rationale: "Smoothness and appearance of canvas drawing cannot be asserted from the DOM; the plan's human-check is left for the phase UAT. Screenshots at 1440 x 900 and 1024 x 768 were looked at once by the executor and showed the blue area under a one-line header, local HH:MM:SS axis times and the TradingView logo at the bottom left."

duration: 70min
completed: 2026-12-01
status: complete
---

# Phase 02 Plan 10: Main chart Summary

**Clicking a watchlist row now shows that ticker's live chart: a one-line header (ticker, 20px price, session change, quote state, stale age, connection word) over a single Lightweight Charts blue area fed from the same buffer as the sparkline, with empty, waiting and collecting copy, a muted stale state and the TradingView attribution kept visible.**

## Performance

- **Duration:** about 70 min (approximate; includes the first `uv sync` and `npm ci`)
- **Started:** 2026-12-01T11:10Z (approximate)
- **Completed:** 2026-12-01T12:20Z
- **Tasks:** 2
- **Files modified:** 13 (8 created, 5 modified)

## Accomplishments

- Pure `chart-view.ts` with 12 unit tests: four chart states, the three copy strings, local `HH:MM:SS` that does not shift the timestamp, `FIT_POINTS = 60`.
- The quote words and the connection words are defined once in `status-words.ts`; `QuoteState.tsx` renders the shape, hidden "Status" label and word for both the row (same test id) and the chart header.
- `ChartHeader`: 32px, one line; only React state for status and the age text, price and Chg % are written to the DOM (`usePriceText`, `useChangeCell`); no flash; the ticker is the only part that truncates.
- `PriceChart`: one chart created in an effect and removed in its cleanup, `AreaSeries` with the UI-SPEC options, `setData` on selection or reset, `update` per point, `fitContent` up to 60 points, colour switch by `applyOptions` only when fresh turns not fresh, `attributionLogo: true`, no colour literal except `transparent`.
- `layout.spec.ts` counts six placeholders and checks the Chart panel's place, width and 32px header at all three viewports.

## Task Commits

1. **Task 1: Chart header and states (TDD)**
   - RED `5df8441` (test): 12 tests plus a compiling stub module
   - GREEN `ce4661d` (feat): chart-view.ts
   - UI `1bc033f` (feat): status words, QuoteState, ChartHeader, ChartPanel, page, layout.spec, chart.spec header tests
2. **Task 2: The live blue area** - `288c498` (feat)

**Plan metadata:** the commit of this SUMMARY (docs).

## Files Created/Modified

- `frontend/lib/chart-view.ts`, `frontend/lib/chart-view.test.ts` - state, copy and axis time rules
- `frontend/components/status-words.ts`, `QuoteState.tsx` - words, shapes and colours once; the shared status markup
- `frontend/components/ChartPanel.tsx` - panel, restart-region placeholder for 02-11, header, canvas area and `chart-state` text
- `frontend/components/ChartHeader.tsx` - the 32px header
- `frontend/components/PriceChart.tsx` - the chart
- `frontend/components/quote-cells.ts` - `usePriceText`
- `frontend/components/Header.tsx`, `WatchlistRow.tsx` - use the moved maps
- `frontend/app/page.tsx` - `<ChartPanel />` replaces the placeholder
- `test/tests/chart.spec.ts` (17 tests), `test/tests/layout.spec.ts`

## Decisions Made

See `key-decisions`. No dependency or lock changed; the first install ran from the approved locks (`uv sync --frozen`, `npm ci --ignore-scripts`).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Own spec expectations**
- **Found during:** Task 1 and Task 2 (own spec runs)
- **Issue:** three of my first expectations were wrong, not the product: `chart-connection` text included the hidden "Connection" label (fixed by putting the test id on the word span, `ChartHeader.tsx`); `formatChange(-100)` is `-100.0%` per the format rule, not `-100.00%`; and a frame that lists only one ticker replaces the whole quote store (by design, each frame replaces the value, and the real backend sends all tracked tickers), so a one-ticker frame made the other ticker Waiting.
- **Fix:** spec expectations and frames corrected; one test-id placement in `ChartHeader.tsx`.
- **Committed in:** `1bc033f`, `288c498`

**2. [Rule 3 - Blocking] `tickMarkFormatter: (time) => ...` did not type-check under TypeScript 7**
- **Found during:** Task 2 (`tsc` and `next build`: `time` implicitly any)
- **Fix:** pass the typed function `timeText(time: Time)` directly.
- **Committed in:** `288c498`

---

**Total deviations:** 2 auto-fixed (1 bug in own specs, 1 blocking type error). **Impact:** no scope change, no file outside `files_modified` touched.

## Issues Encountered

- A first background `uv sync` wrote its log to `../../scratch_uv.log`, which resolved one directory above the worktree (`.claude/worktrees/`). I deleted that file at once; nothing else outside the worktree was written.
- Fake clock versus canvas: the Playwright fake clock also fakes `requestAnimationFrame`, and Lightweight Charts paints from it, so pixel probes only work without `clock.install`. The header specs (fake clock, paused 10 s after install, a wide margin) never read pixels; the canvas specs run on the real clock with entries stamped at real time.
- The known `clock.pauseAt: Cannot fast-forward to the past` flake in `header.spec.ts` and `rows.spec.ts` did not appear: the two full `run-local.sh` runs and the four-spec run (46 tests, twice) had 0 failures of that kind. Not fixed; those helpers are not in this plan's files.

## Verification Results

- `npm --prefix frontend test`: 12 files, 197 tests passed (baseline 185, +12). `npm --prefix frontend run typecheck`: clean. `npm --prefix frontend run build`: clean, no prerender error.
- `bash test/run-local.sh layout.spec.ts chart.spec.ts rows.spec.ts header.spec.ts`: 46 passed (twice, after the last spec fix).
- `bash test/run-local.sh` (full): 117 passed, 1 skipped (resilience under E2E_LOCAL, expected). Baseline was 100 passed, 1 skipped; +17 new specs. Fixture specs (`E2E_FIXTURE=1 E2E_LOCAL=1`): 3 passed. Backend not touched and not re-run.
- Acceptance: the five status words are defined once, in `status-words.ts`; `createChart(` appears only in `PriceChart.tsx` and `Sparkline.tsx`, each inside an effect with `chart.remove()` in its cleanup; `PriceChart.tsx` contains `attributionLogo: true` and no colour literal except `transparent`; the layout spec asserts six placeholders at all three viewports; no listener remained on ports 8010 or 8011.
- Plan-level: no manifest or lock changed; only the files listed in `files_modified` changed.

## TDD Gate Compliance

RED `5df8441` (test) precedes GREEN `ce4661d` (feat). The RED commit also carries a compiling stub module, because a Vitest import of a missing file is a load failure, not an assertion failure.

- RED evidence: `npm --prefix frontend run --silent test -- --reporter=tap-flat chart-view`, exit 1, 12 tests, 10 not ok, 2 ok. Target test `is waiting while the selected ticker has no price`: expected `waiting`, actual `empty` (the stub). Evidence file in the ignored `.gsd/tdd-evidence/02-10/red.txt`.
- Semantic assessment: every failing test failed on its planned assertion against the stub; the 2 passing tests are the two null-ticker cases, which a stub returning `empty` satisfies by coincidence. No load, syntax or fixture failure.
- `gsd-tools check tdd-red-evidence` was not run: 02-09 found that it rejects Vitest TAP output (`invalid_record`) and `workflow.tdd_mode` is not enabled here; the semantic assessment is my own, not a classifier verdict.

## Known Stubs

None. `restart-region` in `ChartPanel.tsx` is an intentionally empty element that 02-11 fills with the restart strip.

## Next Phase Readiness

- 02-11 (restart notice) mounts into `data-testid="restart-region"` at the top of the Chart panel body and calls `clearSeries()`; `PriceChart` reloads empty on a `reset` and the state text returns to waiting by itself.
- The attribution link adds one tab stop to the page (flagged in the plan); the UI-SPEC's 13 and 14 stops are read as stops inside the Watchlist panel.
- Phase 3 only changes `HELD` in `watchlist-sync.ts`; the chart already keeps a buffer's points for any displayed ticker.
- Human check still open for the phase UAT: two minutes of live ticks, three tickers, pan and zoom at both sizes.

---
*Phase: 02-interactive-terminal*
*Completed: 2026-12-01*

## Self-Check: PASSED

- Created files exist: chart-view.ts, chart-view.test.ts, status-words.ts, QuoteState.tsx, ChartPanel.tsx, ChartHeader.tsx, PriceChart.tsx, chart.spec.ts.
- Commits `5df8441`, `ce4661d`, `1bc033f`, `288c498` are ancestors of HEAD.
