# Phase 2 — UI Review

**Audited:** 2026-12-01
**Baseline:** `02-UI-SPEC.md` (approved, extends P1 contract)
**Screenshots:** captured from the phase 2 review container at http://localhost:8003 (`finally-review-02`, image `finally-review-02:phase2`, built 2026-12-01). Desktop 1440 x 900 and tablet 1024 x 768. Files: `.planning/ui-reviews/02-20261201-223708/p2-desktop.png`, `.planning/ui-reviews/02-20261201-223708/p2-tablet.png`. No 375-wide capture (the contract's floor is 1024).
**Interaction captures:** off (`workflow.ui_interaction_capture` is false). Interaction findings below are code-derived.

**Stale container note:** the container on http://localhost:8000 (`finally`, created 2026-11-30 03:35) serves an older build with no Add form, no sparklines and no chart. It does not match HEAD. This audit used 8003. The orchestrator should recreate the 8000 container from HEAD before relying on it.

---

## Pillar Scores

| Pillar | Score | Key Finding |
|--------|-------|-------------|
| 1. Copywriting | 3/4 | Contract strings are present (`Add`, `Add ticker`, `Waiting`, chart empty and waiting copy, `Not available yet`). Header slot hints are not announced (see Experience Design). |
| 2. Visuals | 3/4 | Remove X sits on top of the selected row's sparkline. Chart attribution logo overlaps the start of the line. |
| 3. Color | 3/4 | Tokens are used consistently and no hex literal appears outside `globals.css`. Fresh status is muted grey text with a dot, while stale is accent, so the healthy state has the weakest colour cue. |
| 4. Typography | 4/4 | Only 12, 14 and 20 px and weights 400 and 600 are used, matching the contract. |
| 5. Spacing | 3/4 | At 1024 x 768 the watchlist list clips its last row (ZEPP) with no scroll cue. Several one-off arbitrary values are used (`min-w-22`, `grid-rows-[320px_240px_240px_240px]`). |
| 6. Experience Design | 3/4 | Add, remove, pending, banner and degraded states are implemented. Header Total/Cash and the source-age hints use `aria-label` on non-interactive spans, which screen readers do not reliably announce. The known WR-03 buffer bound is deferred to Phase 6. |

**Overall: 19/24**

No pillar scored 1. No BLOCKER findings. All findings are WARNING.

---

## Top 3 Priority Fixes

1. **Remove X covers the selected row's sparkline** — the X (`row-remove`, `absolute right-2 top-3`) sits on the top-right of the 72 x 40 sparkline and overlaps the line, so the chart and the control compete on the selected row (desktop screenshot, AAPL). User impact: the sparkline peak is hidden and a mis-click can remove a ticker. Fix: move the X to the title line (beside the ticker's price, outside the sparkline slot) or shift the sparkline left inside its slot so the X has its own 24 px column.
2. **Watchlist clips its last row at 1024 x 768 with no scroll cue** — at 12 rows the list body scrolls (`WatchlistPanel.tsx:92`, `overflow-y-auto`), but the ZEPP row is cut at the panel edge with no scrollbar visible in the capture. User impact: a user may think the list ends at NFLX. Fix: show the scrollbar (`scrollbar-gutter: stable` or a visible thumb in `globals.css`), or fit the Compact budget from the spec.
3. **Header slot hints are on non-interactive spans** — `Header.tsx` `Slot` puts `aria-label` on a plain `<span>` with no role (`Total --`, `Cash --`), and the source-age wrapper uses only `title`. Screen readers ignore `aria-label` on generic elements. User impact: a keyboard or screen-reader user gets no value or meaning for the header figures. Fix: use visible text plus a `sr-only` label, or give the value a role such as `role="status"` / `role="img"` with the label.

---

## Detailed Findings

### Pillar 1: Copywriting (3/4)
- Contract strings present: Add button `Add` / `Adding` (`AddForm.tsx`), input `Add ticker` with label `Ticker to add`, chart copy `Add a ticker to see its chart`, `Waiting for the first quote`, `Collecting prices since page load` (`chart-view.ts`), row `Waiting`, and `Not available yet` for deferred panels.
- Message line and banner copy follows the contract (`MessageLine.tsx`, `Banner.tsx`).
- Gap: the header hints (`Total value not available yet`, `Cash not available yet`) are only in `aria-label`, so they are not read (see Pillar 6).
- Gap: the `Dismiss` button in the restart strip is a contract label; the strip itself was not visible in the captures (no restart state) so its copy was checked in code only.

### Pillar 2: Visuals (3/4)
- Clear focal point: the chart header price (`175.37`, Display size) and the blue area series. The watchlist and chart read as the primary zones at both sizes.
- Remove X overlaps the sparkline on the selected row (desktop capture). Priority fix 1.
- The TradingView attribution logo (`PriceChart.tsx:43`, `attributionLogo: true`) sits over the start of the price line at the bottom-left of the chart in both captures. It is required by the Apache-2.0 licence and should stay, but the line's first segment is partly obscured. Fix: keep the logo and reserve a bottom margin, or move it with the chart's layout option.
- Icon-only controls: the remove button has `aria-label` and `title`; the status shapes are `aria-hidden`. Good.

### Pillar 3: Color (3/4)
- Tokens from `globals.css` are used throughout (`text-up`, `text-down`, `text-accent`, `text-muted`, `bg-submit`, `border-line`). No hex or `rgb()` literal appears in components (grep over `app/` and `components/`).
- Session change % uses green and red text with an explicit sign (`+5.33%`, `-7.70%`). Colour is not the only cue.
- Gap: the fresh status word (`Fresh`) uses `text-muted` while the dot is green. The healthy state therefore relies on a 6 px dot for colour. Stale and unavailable are distinguishable by shape (half, ring) and word, so this is minor.
- Purple `#753991` appears only on the Add button, as the spec's submit-only rule requires.

### Pillar 4: Typography (4/4)
- Font size classes in use: `text-xs` (17), `text-sm` (8), `text-xl` (2). No other size classes.
- Weights in use: `font-semibold` (10) and `font-normal` (1). Matches the two-weight rule.
- Number formatting in the capture: prices at 2 decimals, session change with a sign and `%`, and times in `HH:MM:SS`. Matches the contract's formats.

### Pillar 5: Spacing (3/4)
- Desktop 1440 x 900: the watchlist panel has 12 rows with room to spare. The 48 px row height holds.
- Tablet 1024 x 768: the list clips at the panel bottom (Priority fix 2). The spec's budget allows 10 rows at Compact height, so the scroll body is by design, but the cue is missing.
- Arbitrary values in use: `min-w-22`, `grid-rows-[320px_240px_240px_240px]`, `min-w-[1024px]` on the root, `shadow-[inset_4px_0_0_...]` on the selected row. They follow the layout budgets in the spec but are one-offs rather than scale tokens.
- The chat rail at 1024 is the 40 px collapsed strip with vertical `AI CHAT` text, as specified.

### Pillar 6: Experience Design (3/4)
- Implemented and checked in code: add form with inline errors and the pending state (`aria-busy`, `readOnly`), remove without confirmation (U-02), `aria-disabled` during pending removal, reconnecting and disconnected banners, `Connection`, `Feed` and `Source age` segments with `role="status"` on the connection and feed values, and `prefers-reduced-motion` handling for the price flash (`globals.css`).
- Keyboard: the row select is a real `<button>` with focus-visible styling, and the remove button is focusable and revealed on `:focus-within`.
- Gap (Priority fix 3): header `Total` and `Cash` and the `Source age` value use `aria-label` or `title` on non-interactive elements.
- Gap: the watchlist row `<li>` has an `onClick` (mouse selection). The keyboard path through the row's select button covers the behaviour, so this is not a defect, but the `li` should not gain its own handlers.
- Known and deferred: 02-REVIEW WR-03 (chart buffer bound) was reverted in `1f6260f` and deferred to UI-07 (Phase 6). The series remains bounded by `MAX_POINTS = 1000` in `lib/series.ts`, but the chart's own series is not trimmed on each tick. Not re-scored here.
- Out-of-phase placeholders (Trade, Heatmap, P&L, Positions, Trades, AI Chat show `Not available yet`) and the header `Total`/`Cash` `--` slots are intentional per the spec (D-02, D-03). They are not scored against Phase 2.

---

## Interaction capture status

Off. Points that depend on interaction (add flow, removal, keyboard focus, sync) were checked by code reading and by the existing E2E suite evidence in `02-UAT.md` (5 passed). Nothing here was re-run.

## Files Audited

- `frontend/app/page.tsx`, `frontend/app/globals.css`
- `frontend/components/WatchlistRow.tsx`, `WatchlistPanel.tsx`, `AddForm.tsx`, `RemoveButton.tsx`, `Header.tsx`, `ChartPanel.tsx`, `ChartHeader.tsx`, `PriceChart.tsx`, `QuoteState.tsx`, `status-words.ts`, `quote-cells.ts`, `NotAvailableYet.tsx`, `Banner.tsx`, `MessageLine.tsx`
- `frontend/lib/chart-view.ts`, `lib/series.ts`, `lib/chart-theme.ts`
- `.planning/phases/02-interactive-terminal/02-UI-SPEC.md`, `02-REVIEW-DISPOSITION.md`, `02-REVIEW-FIX.md`, `02-UAT.md`
- Screenshots: `.planning/ui-reviews/02-20261201-223708/` (gitignored)
