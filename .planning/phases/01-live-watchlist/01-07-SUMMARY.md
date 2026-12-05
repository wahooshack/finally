---
phase: 01-live-watchlist
plan: 07
subsystem: ui
tags: [nextjs, react, useSyncExternalStore, vitest, playwright, sse, flash]

requires:
  - phase: 01-live-watchlist
    provides: "01-04 contract types, 01-05 final grid, Panel and fake-stream test helper"
provides:
  - "Pure, unit-tested row rules: toMillis, effectiveStatus, flashDirection, formatPrice, formatSourceTime"
  - "External quote and one-second clock stores (createStore, useStore, useStores, quotesStore, clockStore, seedQuotes)"
  - "48px WatchlistRow with imperative price flash, status word and shape, source time"
  - "WatchlistPanel with loading, 3-second retry, empty and populated states"
  - "rows.spec.ts: 15 browser checks of every E1 state, aging, flash rules, reduced motion"
affects: [01-08, 01-09, 01-10, phase-02]

actuals:
  tokens: 9300
  tasks: 2
  commits: 3
plan_head_before: 91f0a16be258d373d15cdc62638c3fbb99b957db
plan_head_after: ca152ea20e718de110f3d1c3e633146a81f1da40

tech-stack:
  added: []
  patterns:
    - "Quote frames live in a module-level store; rows subscribe with useSyncExternalStore on primitives, price text and flash are written to the DOM through a ref"
    - "Flash: set data-flash and class snap, force reflow, remove snap so a CSS transition fades tint and triangle over 500 ms; the triangle follows through :has()"
    - "Effective row status is the worse of server status and a local age check on a shared one-second clock"

key-files:
  created:
    - frontend/vitest.config.ts
    - frontend/lib/quote-status.ts
    - frontend/lib/quote-status.test.ts
    - frontend/lib/format.ts
    - frontend/lib/format.test.ts
    - frontend/lib/flash.ts
    - frontend/lib/flash.test.ts
    - frontend/lib/market-store.ts
    - frontend/lib/market-store.test.ts
    - frontend/components/StatusShape.tsx
    - frontend/components/WatchlistRow.tsx
    - test/tests/rows.spec.ts
  modified:
    - frontend/components/WatchlistPanel.tsx
    - frontend/app/globals.css

key-decisions:
  - "The row-level hook useStores(stores, select) subscribes to both the quote and clock stores, so a row re-renders only when its status word, time string or title changes, not every second"
  - "data-status on the price cell drives the muted colour from CSS, so React never rewrites the className that the flash script toggles (snap)"
  - "A listed ticker whose stream entry is missing renders as Waiting and Unavailable, because stream frames replace the whole frame and omit tickers without a quote"

requirements-completed: [WATCH-04, MKT-01, WATCH-01]

coverage:
  - id: D1
    description: "Status, flash and format rules fixed by unit tests"
    requirement: WATCH-04
    verification:
      - kind: unit
        ref: "frontend/lib/quote-status.test.ts, flash.test.ts, format.test.ts (25 tests)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Quote store: REST seeding never overwrites a stream quote, frames replace the whole value"
    requirement: MKT-01
    verification:
      - kind: unit
        ref: "frontend/lib/market-store.test.ts (6 tests)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Rows show price, status word and shape and source time; Waiting, Fresh and Stale coexist; aging to Stale with no message"
    requirement: MKT-01
    verification:
      - kind: e2e
        ref: "test/tests/rows.spec.ts#waiting, fresh, stale and over-age rows coexist, each in its own state"
        status: pass
      - kind: e2e
        ref: "test/tests/rows.spec.ts#a fresh quote turns Stale after 60 s without any message"
        status: pass
    human_judgment: false
  - id: D4
    description: "Price flash: green or red tint with triangle fading over 500 ms on fresh changes; none for first quote, unchanged or stale; reduced motion without fade"
    requirement: WATCH-04
    verification:
      - kind: e2e
        ref: "test/tests/rows.spec.ts#an uptick on a fresh quote flashes green with an up triangle and fades over 500 ms"
        status: pass
      - kind: e2e
        ref: "test/tests/rows.spec.ts#the first quote, an unchanged price and a stale quote do not flash"
        status: pass
      - kind: e2e
        ref: "test/tests/rows.spec.ts#with reduced motion the tint and triangle show for 500 ms and vanish without fading"
        status: pass
    human_judgment: false
  - id: D5
    description: "Panel states: Loading watchlist, retry every 3 s on failure, empty line, overflow scrolls only the list, long ticker, one row top-aligned"
    requirement: WATCH-01
    verification:
      - kind: e2e
        ref: "test/tests/rows.spec.ts (loading, failed load, zero tickers, ten rows, 30 rows, 10-character ticker, one row)"
        status: pass
    human_judgment: false
  - id: D6
    description: "How the flash feels and whether the row looks right"
    verification: []
    human_judgment: true
    rationale: "Timing, fade quality and density are visual judgments; plan 01-10 carries the human check"

duration: ~70min
completed: 2026-11-30
status: complete
---

# Phase 1 Plan 07: Watchlist Rows Summary

**Live watchlist rows: 48px rows with an imperative 500 ms green/red price flash plus triangle, Fresh/Stale/Unavailable status that ages locally without messages, source time, and loading, retry and empty states, fixed by 31 unit tests and 15 browser checks.**

## Performance

- **Duration:** about 70 min, most of it the `npm ci` and build waits on the FAT32 drive
- **Started:** 2026-11-30T02:55Z (approx.)
- **Completed:** 2026-11-30T04:07Z
- **Tasks:** 2 (Task 1 as RED, GREEN)
- **Files:** 14 (12 created, 2 modified)

## Accomplishments
- Pure rules in `frontend/lib`: `effectiveStatus` never upgrades a server status and turns a fresh quote Stale past 60 s of fetch age or 24 h of source age; `flashDirection` flashes only a changed price on a fresh quote; `toMillis` is the single `Date.parse`.
- Quote and clock stores outside React with `useSyncExternalStore`; `seedQuotes` fills tickers the stream has not delivered, so a late REST answer never overwrites a newer stream quote.
- `WatchlistRow` is the UI-SPEC 48px row; price text and flash are written through a ref (`data-flash` up or down, 500 ms fade, triangle in a reserved 8px slot), reduced motion shows tint and triangle for 500 ms without fading.
- `WatchlistPanel` shows `Loading watchlist`, `Could not load the watchlist. Retrying.` (retry every 3000 ms, non-200 counts as failure), `No tickers on the watchlist`, or the list; only the list body scrolls.

## Task Commits

1. **Task 1 RED: failing tests for row status, flash and format rules** - `36ca15a` (test)
2. **Task 1 GREEN: implement row status, flash and format rules** - `49a8e5e` (feat)
3. **Task 2: watchlist rows with status, source time and imperative flash** - `ca152ea` (feat)

**Plan metadata:** the docs commit that adds this file.

## TDD Gate Compliance

- **RED:** stubs in `quote-status.ts`, `flash.ts` and `format.ts` returned a wrong constant so every test ran and failed on its planned assertion. Command `npx vitest run --reporter=tap lib/quote-status lib/flash lib/format`, exit 1, 25 of 25 failing, for example `expected 'not implemented' to be '190.50'`. `gsd-tools check tdd-red-evidence` returned `RED_EVIDENCE_OK`, reason `target_test_failed`. Semantic assessment: no load, syntax or fixture fault; each failure is the assertion for the named behavior.
- **GREEN:** `npm --prefix frontend test -- quote-status flash format` gave `Test Files 3 passed (3)`, `Tests 25 passed (25)`.
- **REFACTOR:** none needed.
- Task 2 is `type="auto"` without `tdd`; its unit tests (`market-store.test.ts`) and browser spec were written with the implementation in one commit.

## Verification (real results)

- `npm --prefix frontend test`: `Test Files 4 passed (4)`, `Tests 31 passed (31)`.
- `npm --prefix frontend run typecheck`: exit 0, `Types generated successfully`, no TypeScript errors.
- `bash test/run-local.sh rows.spec.ts layout.spec.ts` (first run, includes `next build`): 17 passed, 1 failed. The failure was my test, not the app: `locator('svg')` matched three svgs (strict mode). Fixed in the spec.
- `bash test/run-local.sh rows.spec.ts layout.spec.ts fresh-start.spec.ts`: exit 0, `20 passed (13.6s)`. This run also built the static export (`next build`) successfully and ran fresh-start against the real backend.
- Acceptance: `Date.parse` appears once under `frontend/lib` and `frontend/components` (`quote-status.ts`); `Date.now` appears only in `market-store.ts` (clock store); price text and flash use a ref; no manifest or lock changed; no listener left on port 8010.

## Files Created/Modified
- `frontend/lib/quote-status.ts`, `flash.ts`, `format.ts` and their tests: pure row rules.
- `frontend/lib/market-store.ts` and test: stores, hooks, clock, `seedQuotes`.
- `frontend/components/StatusShape.tsx`: seven 8px aria-hidden SVG shapes (circle, half, ring, diamond, cross, up, down).
- `frontend/components/WatchlistRow.tsx`: the row.
- `frontend/components/WatchlistPanel.tsx`: states, fetch with retry, the single EventSource, clock.
- `frontend/app/globals.css`: flash classes and reduced-motion block.
- `frontend/vitest.config.ts`, `test/tests/rows.spec.ts`.

## Decisions Made
- See key-decisions. Playwright specs run on a fake clock installed before load and paused one second after `2026-11-16T15:00:00.000Z`, so ages and the 500 ms flash timer are driven by `page.clock.runFor`.
- Stream frames replace the whole quote frame as the plan says; a ticker missing from a frame therefore shows Waiting. This matches the backend, which omits tickers without a quote.

## Deviations from Plan

None - plan executed exactly as written. One note on tooling, not a deviation: the plan's `files_modified` lists no `package.json` change and none was made, but vitest prints a Vite warning that `vitest.config.ts` uses ESM in a CommonJS package (`configLoader: 'native'`). It is a warning only; silencing it needs `"type": "module"` or a `.mjs` config, which the plan's file list and manifest rule exclude.

**Files changed outside `files_modified`:** none.

## Issues Encountered
- First browser run failed one assertion that was a spec bug (ambiguous `svg` locator); fixed and rerun green.
- On the base commit `GET /api/watchlist` returns only ticker, added_at and price, so REST seeds have no status until plan 01-06 lands; the row shows the price immediately and takes its status from the first stream frame, which on the base already carries the full quote fields. The routed responses in rows.spec.ts use the complete contract.

## User Setup Required

None - no external service configuration required.

## Known Stubs

None. No empty placeholders flow to the UI; the sparkline and Chg % columns are out of scope (phase 2).

## Threat Flags

None. T-01-17: price, time and title are written through `textContent`, a `title` attribute and React text; no HTML parsing of payload strings. T-01-18: `effectiveStatus` never upgrades a server status; both age limits are unit-tested at the boundary and the 60 s limit in a browser.

## Next Phase Readiness
- Plan 01-09 can move the EventSource to the connection owner: `WatchlistPanel` currently owns the single stream and the clock (`startClock`), and the store entry points (`quotesStore`, `clockStore`) are ready for the header source age.
- Requirement IDs WATCH-04, MKT-01 and WATCH-01 are declared by sibling plans, so `requirements.ready-ids` reported all three as blocked; REQUIREMENTS.md was left untouched for the orchestrator.

## Self-Check: PASSED

- Created files exist on disk (all 12 listed under key-files.created, checked with `[ -f ]`).
- Commits `36ca15a`, `49a8e5e`, `ca152ea` are ancestors of HEAD.

---
*Phase: 01-live-watchlist*
*Completed: 2026-11-30*
