---
phase: 01-live-watchlist
plan: 05
subsystem: ui
tags: [nextjs, tailwind, playwright, layout, grid]

requires:
  - phase: 01-live-watchlist
    provides: "01-02 walking skeleton: live watchlist page, fresh-start spec, run-local.sh"
provides:
  - "Final eight-panel dark terminal grid (D-01 to D-05) with the live watchlist in its panel"
  - "Shared Panel and NotAvailableYet components, Header with Total and Cash slots"
  - "PLAN section 8 contract types in frontend/lib/types.ts"
  - "test/tests/fake-stream.ts helper and layout.spec.ts browser checks at both supported sizes"
affects: [01-07, 01-09, phase-02, phase-03, phase-05]

actuals:
  tokens: 9000
  tasks: 2
  commits: 2
plan_head_before: 14708fddd6d6088bea7ee79fd26ca39389253307
plan_head_after: 83352960cebbc47de5661538fb3783888a936965

tech-stack:
  added: []
  patterns:
    - "Tailwind custom variant `full` = (min-width 1440px and min-height 900px) switches full and compact mode"
    - "Panel with aria-labelledby and h2 title; NotAvailableYet is the only source of the empty-panel line"
    - "Playwright fake EventSource (EventTarget subclass on window) so layout specs need no live feed"

key-files:
  created:
    - frontend/components/Panel.tsx
    - frontend/components/NotAvailableYet.tsx
    - frontend/components/Header.tsx
    - frontend/components/WatchlistPanel.tsx
    - frontend/lib/types.ts
    - frontend/app/icon.svg
    - test/tests/fake-stream.ts
    - test/tests/layout.spec.ts
  modified:
    - frontend/app/page.tsx
    - frontend/app/globals.css

key-decisions:
  - "AI Chat panel keeps its NotAvailableYet line in the DOM but display:none below full size, so the rail shows only its vertical title while seven shared lines exist in both modes"
  - "Center column carries data-testid center-column; it is the only scroll container in compact mode"

requirements-completed: []

coverage:
  - id: D1
    description: "Full eight-panel grid, each panel framed with an h2 title, shared Not available yet line in seven of them"
    requirement: WATCH-01
    verification:
      - kind: e2e
        ref: "test/tests/layout.spec.ts#1440 x 900: full grid fits without scroll"
        status: pass
      - kind: e2e
        ref: "test/tests/layout.spec.ts#1024 x 768: chat rail, scrolling center, header and watchlist stay in view"
        status: pass
    human_judgment: false
  - id: D2
    description: "Live watchlist still streams ten tickers inside the new Watchlist panel"
    requirement: WATCH-01
    verification:
      - kind: e2e
        ref: "test/tests/fresh-start.spec.ts#fresh start shows ten live tickers in order from one origin"
        status: pass
    human_judgment: false
  - id: D3
    description: "Visual quality of the dark terminal look (spacing, contrast, focal point)"
    verification: []
    human_judgment: true
    rationale: "Geometry is asserted by browser tests; whether the result looks right needs a human eye"

duration: ~50min
completed: 2026-11-30
status: complete
---

# Phase 1 Plan 05: Final Grid and Theme Summary

**Dark terminal with the final eight-panel grid: live watchlist and seven "Not available yet" panels, Total/Cash slots showing `--`, and a 40px chat rail below 1440 x 900, all asserted in a real browser.**

## Performance

- **Duration:** about 50 min (start time was not recorded; `npm ci` of the frontend alone took 10 min on this FAT32 drive)
- **Completed:** 2026-11-30T02:27Z
- **Tasks:** 2
- **Files:** 10 (8 created, 2 modified)

## Accomplishments
- Page grid per UI-SPEC: header 40px; left column Watchlist (flex) over Trade (112px); center Chart, Heatmap and P&L, Positions and Trades; right AI Chat 320px at full size or a 40px rail otherwise.
- `full` Tailwind variant switches modes; in compact mode the center column scrolls and Positions and Trades stack full width.
- Header with wordmark and `Total --` / `Cash --` slots with accessible texts; no money amount anywhere.
- Contract types for PLAN section 8 in `frontend/lib/types.ts` (not ignored by `.gitignore` any more).
- `fake-stream.ts` (`TEN`, `quote`, `installFakeStream`, `emit`) and `layout.spec.ts` with three viewport checks.

## Task Commits

1. **Task 1: Dark terminal grid with live watchlist and eight panels** - `de5b93d` (feat)
2. **Task 2: Prove the grid in a real browser at both supported sizes** - `8335296` (test)

## Verification (real results)

- `npm --prefix frontend run typecheck`: exit 0, "Types generated successfully", no TS errors.
- `npm --prefix frontend run build`: "Compiled successfully in 4.5s", routes `/`, `/_not-found`, `/icon.svg` prerendered.
- `bash test/run-local.sh fresh-start.spec.ts`: `2 passed (20.7s)`.
- `bash test/run-local.sh layout.spec.ts`: `3 passed (5.3s)`.
- `bash test/run-local.sh fresh-start.spec.ts layout.spec.ts`: `5 passed (6.3s)`.
- Acceptance: `Not available yet` occurs only in `frontend/components/NotAvailableYet.tsx`; no money amount in `frontend/app`, `frontend/components`, `frontend/lib` (only rgb alpha decimals in globals.css); eight `h2` titles asserted in order by the spec; no listener left on port 8010.
- Installs were from the approved locks only (`npm ci --ignore-scripts` for frontend and test, `uv sync --frozen`); no manifest or lock changed (`git status` clean of them).

## Decisions Made
- The AI Chat shared line stays in the DOM but is hidden in compact mode so the rail shows only the vertical title (UI-SPEC) while the plan's "exactly seven lines" holds at both sizes.
- WATCH-01 is not marked complete: `requirements.ready-ids` reports it blocked because other plans still declare it.

## Deviations from Plan

None - plan executed exactly as written. All three specs passed on the first run, so no page.tsx or globals.css fixes were needed in task 2.

## Issues Encountered
- Frontend `npm ci` took 10 minutes (slow FAT32 drive); no failure.
- The tool sandbox refused compound git commands, so the plan commit ledger was written with plain commands.

## Known Stubs
- `frontend/components/WatchlistPanel.tsx` rows are the skeleton's minimal row (ticker and price); plan 01-07 replaces the row content by design.
- Seven panels show "Not available yet" by design (D-02); later phases fill them.

## Threat Flags
None. No new network surface; system font stack, inline SVG and same-origin icon only; the fresh-start spec still asserts same-origin requests.

## Next Phase Readiness
- Plans 01-07 and 01-09 can reuse `fake-stream.ts` and fill the Watchlist panel and header status segments in place.

## Self-Check: PASSED
- Created files exist (Panel, NotAvailableYet, Header, WatchlistPanel, types, icon.svg, fake-stream.ts, layout.spec.ts).
- Commits `de5b93d` and `8335296` are on the branch.

---
*Phase: 01-live-watchlist*
*Completed: 2026-11-30*
