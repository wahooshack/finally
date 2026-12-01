---
phase: 02-interactive-terminal
plan: 09
subsystem: frontend-sparkline
tags: [lightweight-charts, react, vitest, playwright, tailwind-theme-static]

requires:
  - phase: 02-interactive-terminal
    provides: "watchlistStore.selected, RemoveButton overlay, 72 x 40 sparkline slot, approved lightweight-charts 5.3.0 lock (02-02, 02-08)"
provides:
  - "series.ts: bounded per-ticker buffers outside React (appendPoint, pushFrame, pruneSeries, clearSeries, keepBuffer, subscribeSeries)"
  - "frame.ts: filterFrame by displayed tickers and applied session"
  - "chart-theme.ts: chart colours read once from CSS custom properties; @theme static so JS can read them"
  - "Sparkline.tsx: one Lightweight Charts line per watchlist row with data-point-count and data-status hooks"
  - "sessionStore (applied session_id, survives reconnect) and isDisplayed (the one call site of keepBuffer, Phase 3 hand-over point)"
affects: [02-10, 02-11, phase-03-held-tickers, phase-06-bounds]

actuals:
  tokens: 10000
  tasks: 2
  commits: 3
plan_head_before: 222d1945f236e786814f46c2f9d8b60e7a105bbc
plan_head_after: a68d531ab85e7a212d86b24f26054f9196d9f4a1

tech-stack:
  added: [lightweight-charts 5.3.0, fancy-canvas 2.1.0 (installed from the approved lock with npm ci --ignore-scripts; no manifest or lock change)]
  patterns:
    - "Buffers are a module-level Map with per-ticker listener sets; components write DOM attributes imperatively, never per-tick React state"
    - "Every append goes through appendPoint, so an older point never reaches series.update"
    - "Chart colours come from getComputedStyle once, and every token JS reads is declared in @theme static"

key-files:
  created:
    - frontend/lib/series.ts
    - frontend/lib/series.test.ts
    - frontend/lib/frame.ts
    - frontend/lib/frame.test.ts
    - frontend/lib/chart-theme.ts
    - frontend/lib/live-quote.ts
    - frontend/components/Sparkline.tsx
    - test/tests/sparkline.spec.ts
  modified:
    - frontend/lib/market-store.ts
    - frontend/lib/stream-client.ts
    - frontend/lib/watchlist-sync.ts
    - frontend/components/WatchlistRow.tsx
    - frontend/components/quote-cells.ts
    - frontend/app/globals.css
    - test/run-local.sh

key-decisions:
  - "Points come from the numeric timestamp alias (floor of Unix seconds), so Date.parse still appears exactly once in the app"
  - "The sparkline wrapper takes no pointer events: the chart has no interaction, and its canvas otherwise swallowed clicks on the Remove button and touch taps on the row"
  - "A replace with an identical value in the same second notifies nobody, so a repeated quote never redraws"
  - "The sparkline is created in an effect with a symmetric cleanup; colour switches by applyOptions only when fresh turns not fresh or back"
  - "pruneSeries(isDisplayed) runs after every applied list; HELD is one named empty set that Phase 3 replaces"

patterns-established:
  - "Frame path: onmessage -> filterFrame(isDisplayed, sessionStore) -> quotesStore.set -> pushFrame"
  - "Canvas pixel probes in Playwright (alpha above 60, mean blue minus red) prove drawn, empty and muted states without a visual diff"

requirements-completed: [WATCH-05]

coverage:
  - id: D1
    description: "Buffer and frame rules: monotonic guard, same-second replace, 1,000 cap, discard of undisplayed tickers, session filter"
    requirement: WATCH-05
    verification:
      - kind: unit
        ref: "frontend/lib/series.test.ts and frontend/lib/frame.test.ts (29 tests)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Each row draws a blue line from streamed points since page load; empty below two points, muted when not fresh, frozen without frames"
    requirement: WATCH-05
    verification:
      - kind: e2e
        ref: "test/tests/sparkline.spec.ts#fake stream (8 tests, canvas pixel probes)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Chart tokens read as non-empty strings in the built page"
    verification:
      - kind: e2e
        ref: "test/tests/sparkline.spec.ts#every chart token reads as a non-empty string"
        status: pass
    human_judgment: false
  - id: D4
    description: "Against the real backend all ten rows reach three points within 15 s and gain at least 8 points in the next 10 s"
    requirement: WATCH-05
    verification:
      - kind: e2e
        ref: "test/tests/sparkline.spec.ts#real backend"
        status: pass
    human_judgment: false
  - id: D5
    description: "How the 72 x 40 line looks in the 48px row (contrast with the row, remove button overlay)"
    verification: []
    human_judgment: true
    rationale: "Pixel probes prove drawn, empty and muted; whether the line reads well is a visual judgment for the phase UAT"

duration: 35min
completed: 2026-12-01
status: complete
---

# Phase 02 Plan 09: Row sparklines Summary

**Every watchlist row now draws a Lightweight Charts price line that fills in from the SSE stream since page load, fed by bounded per-ticker buffers with a monotonic guard, a displayed-ticker and applied-session frame filter, and chart colours read from `@theme static` tokens.**

## Performance

- **Duration:** about 35 min
- **Started:** 2026-12-01T11:10Z (approximate)
- **Completed:** 2026-12-01T11:45Z
- **Tasks:** 2
- **Files modified:** 15 (8 created, 7 modified)

## Accomplishments

- Pure `series.ts` and `frame.ts` with 29 unit tests: older points are dropped, the same second is replaced, a 1,001st point trims the oldest, unchanged repeats notify nobody, pruning and clearing reset only affected listeners.
- `Sparkline.tsx`: 72 x 40, hidden scales and crosshair, `minBarSpacing: 0.05`, `fitContent()` per update, `setData` at the cap, empty below two points, colour switch on fresh versus not fresh only. `data-point-count` and `data-status` are written to the DOM.
- Stream path wired: `filterFrame(frame, isDisplayed, sessionStore.get())`, then `quotesStore.set` and `pushFrame`; `sessionStore` is set from `feed_status` and survives a reconnect; buffers are pruned after every applied list.
- Browser proof (`sparkline.spec.ts`, 9 tests): counts 0, 1, 2, 3; same second, older time and null price add nothing with no page error; stale frame mutes the line (pixel probe); undisplayed ticker and foreign session add nothing; re-added ticker starts at 0; all nine chart tokens non-empty; rows stay 48px and the list fits at 1024 x 768; live backend growth.

## RESEARCH A4 measurement (ten sparklines at 2 Hz)

Chrome (system, via Playwright), real simulator backend, 10 s window after all rows had at least 3 points: **0 long tasks, total 0 ms, longest 0 ms** (the `longtask` observer reports tasks over 50 ms). This held in all three runs of the live case. Page load to ten visible rows measured 126 to 192 ms on the fake clock with sparklines against 130 to 160 ms without. No `requestAnimationFrame` coalescing is needed before 02-10.

## Task Commits

1. **Task 1: Buffer and frame rules (TDD)**
   - RED `9e23ce7` (test): 29 tests plus compiling stub modules
   - GREEN `af3870f` (feat): series.ts and frame.ts
2. **Task 2: A sparkline in every row** - `a68d531` (feat)

**Plan metadata:** the commit of this SUMMARY (docs).

## Files Created/Modified

- `frontend/lib/series.ts`, `frontend/lib/frame.ts` and their tests - buffer and frame rules
- `frontend/lib/chart-theme.ts` - colours read once from custom properties
- `frontend/lib/live-quote.ts` - `statusOf` (moved)
- `frontend/components/Sparkline.tsx` - the chart per row
- `frontend/lib/market-store.ts` - `sessionStore`
- `frontend/lib/stream-client.ts` - filter, `pushFrame`, session from `feed_status`
- `frontend/lib/watchlist-sync.ts` - `isDisplayed`, `HELD`, `pruneSeries` after each applied list
- `frontend/components/WatchlistRow.tsx`, `frontend/components/quote-cells.ts` - use `Sparkline` and `live-quote`
- `frontend/app/globals.css` - `@theme static` plus the two chart fill tokens
- `test/run-local.sh` - install guard checks `frontend/node_modules/lightweight-charts`
- `test/tests/sparkline.spec.ts` - browser proof

## Decisions Made

See `key-decisions` above. No manifest or lock changed; the first install ran from the approved lock with `npm --prefix frontend ci --ignore-scripts` only.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] The chart canvas swallowed pointer input over the row's right end**
- **Found during:** Task 2 (own spec, then the full suite)
- **Issue:** Playwright reported `<canvas> subtree intercepts pointer events` on the Remove button, and the touch spec in `watchlist-remove.spec.ts` failed: a tap on the sparkline did not select the row (Lightweight Charts handles touch on its canvas).
- **Fix:** `pointer-events-none` on the sparkline wrapper (the chart has no interaction by design, so nothing is lost); the Remove button and the row's click handler work as before.
- **Files modified:** `frontend/components/Sparkline.tsx`
- **Verification:** `watchlist-remove.spec.ts` (22 tests including touch) and full run-local pass.
- **Committed in:** `a68d531`

**2. [Rule 3 - Blocking] `statusOf` lived in `quote-cells.ts`, not `WatchlistRow.tsx`**
- **Found during:** Task 2 (read_first)
- **Issue:** The plan says to move it out of `WatchlistRow.tsx`; since 02-07 it is in `components/quote-cells.ts`, which is not in `files_modified`.
- **Fix:** Moved to `lib/live-quote.ts`; `quote-cells.ts` and `WatchlistRow.tsx` import it from there.
- **Files modified:** `frontend/components/quote-cells.ts`, `frontend/components/WatchlistRow.tsx`
- **Committed in:** `a68d531`

---

**Total deviations:** 2 auto-fixed (1 bug, 1 blocking). **Impact:** both necessary; no scope creep.

## TDD Gate Compliance

RED `9e23ce7` (test) precedes GREEN `af3870f` (feat). The RED commit also carries compiling stub modules, because a Vitest import of a missing file is a load failure, not an assertion failure.

- RED evidence: `npm --prefix frontend run --silent test -- --reporter=tap-flat series frame`, exit 1, 29 tests, 19 not ok, 10 ok. Target test `appends to an empty list`: expected action `append`, actual `drop` (the stub).
- Semantic assessment: every failing test failed on its planned assertion against the stub (actions, points, notifications, filter results). The 10 passing tests were the ones a no-op stub satisfies by coincidence (empty buffers, no notification, an empty or unchanged frame, `keepBuffer` false cases); none was a load, syntax or fixture failure.
- `gsd-tools check tdd-red-evidence` returned `INVALID_RED / invalid_record` with `report_errors: ["Non-TAP data in report", "Malformed TAP"]` for both `tap-flat` and `tap`: Vitest writes multi-line diagnostics (deep-equality diffs) into the YAML blocks, which the TAP adapter cannot parse. The classifier did not authorise GREEN here and I did not substitute self-attestation; the semantic assessment above is my own and `workflow.tdd_mode` is not enabled in this project. Evidence files are in the ignored `.gsd/tdd-evidence/02-09/`.

## Issues Encountered

- **Intermittent `clock.pauseAt: Cannot fast-forward to the past` in `header.spec.ts` and `rows.spec.ts`.** These `open()` helpers install a fake clock and pause it 1 s later; any stall in that window fails. Observed: first full run 3 failures, second 5, repeat-each=4 over both files 8 of 136 with sparklines, 2 of 136 with the sparkline effect disabled (so the flake pre-exists), 0 of 136 on a later repeat, and the final full run 0. Measured page load on the fake clock is 126 to 192 ms either way, so sparklines add about 30 ms and cannot explain a 1 s stall. Not fixed (specs outside this plan); a wider pause margin in those two helpers is a candidate follow-up. Logged for the verifier.
- The first full run also failed `watchlist-remove.spec.ts` touch case; that was real and is deviation 1.

## Verification Results

- `npm --prefix frontend test`: 11 files, 185 tests passed (baseline 156, +29). `npm --prefix frontend run typecheck`: clean. `npm --prefix frontend run build`: clean, no prerender error.
- `bash test/run-local.sh`: 100 passed, 1 skipped (resilience under E2E_LOCAL, expected). Baseline was 91 passed, 1 skipped; +9 new specs. Fixture specs (`E2E_FIXTURE=1`): 3 passed. Backend not touched and not re-run.
- Acceptance: `@theme static` count 1; `frontend/node_modules/lightweight-charts` in run-local.sh count 1; colour literals in `frontend/components/*.tsx` 0; `Date.parse` outside tests 1; fresh-start spec (one origin per request) passes; no listener left on ports 8010 or 8011.
- Plan-level: no manifest or lock changed; no file outside `files_modified` changed except `frontend/components/quote-cells.ts` (deviation 2).

## Known Stubs

None. `HELD` in `watchlist-sync.ts` is an intentional empty set and the named Phase 3 hand-over point (Phase 2 has no holdings); it is not a rendering stub.

## Next Phase Readiness

- 02-10 (main chart) can read `pointsOf`, `subscribeSeries`, `chartTheme` and `sessionStore` as they are.
- 02-11 (restart) calls `clearSeries()` and updates `sessionStore`; the Sparkline already redraws empty on `reset`.
- Known risk: the two `pauseAt` flake sites above.

---
*Phase: 02-interactive-terminal*
*Completed: 2026-12-01*

## Self-Check: PASSED

- Created files exist: series.ts, series.test.ts, frame.ts, frame.test.ts, chart-theme.ts, live-quote.ts, Sparkline.tsx, sparkline.spec.ts.
- Commits `9e23ce7`, `af3870f`, `a68d531` are ancestors of HEAD.
