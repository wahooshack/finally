# Phase 3 — UI Review

**Audited:** 2026-12-03
**Baseline:** `03-UI-SPEC.md` (approved 2026-12-02), with P1 and P2 contracts for locked tokens
**Screenshots:** captured (3 of 3 standard sizes plus a 1024 x 768 baseline capture) from the running build at http://localhost:8004. Captures are in `D:/projects/finally/.planning/ui-reviews/03-20261203-160723/` (git-ignored). Screens: `desktop.png` (1440 x 900), `landscape-1024.png` (1024 x 768, the acceptance baseline), `tablet.png` (768 x 1024, portrait, outside the baseline), `mobile.png` (375 x 812, outside the baseline). The running build had no holdings, so the populated Positions table, Sell all, and the stale and unavailable sub-rows were audited from code only, not from screenshots.
**Interaction captures:** off (`workflow.ui_interaction_capture` is false)

---

## Pillar Scores

| Pillar | Score | Key Finding |
|--------|-------|-------------|
| 1. Copywriting | 3/4 | Every contract string is present in the source; verb-only Buy, Sell and Sell all labels remain (recorded checker FLAG) |
| 2. Visuals | 2/4 | At the 1024 x 768 baseline the Positions panel runs about 104px past the viewport and its body is mostly off-screen |
| 3. Color | 3/4 | Palette and 60/30/10 split match the contract; paused Sell all differs from ready only by text colour |
| 4. Typography | 4/4 | Exactly 12, 14 and 20px and 400 and 600 weights in Phase 3 code; no drift |
| 5. Spacing | 3/4 | Trade bar and table widths match the spec; the 240px Positions height budget does not fit a 768px-high centre column |
| 6. Experience Design | 3/4 | Trade pending, retry, paused and held-removal states are complete; no app-level error boundary exists |

**Overall: 18/24**

---

## Top 3 Priority Fixes

1. **Positions panel clipped at the 1024 x 768 baseline** — the centre column stacks chart, heatmap/P&L, and Positions at fixed heights; Positions starts at y=632 and ends at y=872 in a 768px viewport (measured with Playwright). The empty line sits at y=661 to 871 and the document does not scroll (`scrollHeight` 768). Users at the acceptance baseline cannot see the lower part of the holdings table, and holdings past the second row are effectively unreachable with a pointer. Fix: make the centre column scroll (`overflow-y-auto` on the column, with Positions keeping its 240px minimum), or add a short-height breakpoint (for example `max-height: 800px`) that shrinks the chart row so Positions ends inside 768px.
2. **Sell all has no `aria-describedby` for its paused reason** — the spec (Accessibility and semantics; Trade panel) says paused buttons "keep their reason in `aria-describedby`". `PositionRow.tsx` `SellAllButton` sets `aria-disabled` with no `aria-describedby`; the reason lives only in the sibling `<tr>` sub-row (`position-status-{T}`), which a screen reader does not associate with the button. Fix: give the sub-row text an id (`position-status-text-{T}`) and set `aria-describedby` to it on the Sell all button when blocked.
3. **No application-level error boundary** — `grep` for `ErrorBoundary`, `error.tsx`, and `componentDidCatch` in `frontend/app`, `components`, and `lib` returns nothing. A render exception in any Phase 3 panel (for example a bad quote or a valuation edge case) blanks the whole page with no recovery text. Fix: add one `error.tsx`-style client boundary around the page content in `frontend/app/layout.tsx` (or `page.tsx`) that shows a short text line and a reload control.

---

## Detailed Findings

### Pillar 1: Copywriting (3/4)

Contract strings verified against source (`frontend/lib/trade.ts`, `frontend/lib/watchlist-state.ts`, `frontend/lib/valuation.ts`, `frontend/lib/ticker.ts`, `frontend/components/PositionsPanel.tsx`, `frontend/components/PositionRow.tsx`) and the backend 400 `detail` strings (`backend/app/portfolio/trading.py`):

- Paused reasons: `No {T} quote yet. Trading paused.` and `{T} quote is stale, {age} old. Trading paused.` (trade.ts 55 to 56).
- Pending: `Buying {T}`, `Selling {T}`. Outcomes: `Bought ...`, `Sold ... Position closed.`, `Added to watchlist.`, `Trade status unknown. Check Positions before retrying.`, `Trade not placed: busy. Try again.`
- Backend 400 details present verbatim: `is not on the watchlist`, `You hold no`, `No quote for`, `quote is stale`, `Not enough cash`, `Not enough ... Sell fewer or use Sell all.`, `Quantity too small`.
- Empty and loading: `No open positions. Use the Trade panel to buy.`, `Loading positions`, `Could not load positions. Retrying.`
- Held removal: `{T} removed. You still hold it.` and `Chart switched to {T}.` (watchlist-state.ts).
- Header hidden text: `not available yet`, `not available, a holding has no fresh quote` (valuation.ts).

Deductions:
- Buy, Sell and Sell all are verb-only labels. The contract records this as a deliberate choice and the checker flagged it. It is kept as a noted deviation, not a defect, but it is the reason this pillar is not 4.
- No generic copy patterns found by grep for `Submit`, `Click Here`, `OK`, `Cancel`, `Save` in the Phase 3 trade and positions files.

### Pillar 2: Visuals (2/4)

- **Measured defect (baseline 1024 x 768):** `positions-empty` box at y=661 height 210; its panel at y=632 height 240; viewport height 768; `scrollHeight` 768. The bottom 104px of the Positions panel is outside the viewport. Confirmed in `landscape-1024.png`: the Positions body is blank in the capture, and the empty line is not visible.
- At 1440 x 900 the same panel is fully on screen (panel y=652 height 240, bottom at 892). The defect is specific to the baseline height.
- Focal point is correct at 1440 x 900 and 1024 x 768: the watchlist price column flashes, the chart price is secondary, Positions is quiet 12px text. Profit `$0.00` with `Fresh` is visible in the title bar.
- Header at 1024 x 768 fits on one 40px line with Total, Cash, Connection, Feed and Source age visible (`landscape-1024.png`).
- Trade panel is complete and visible at 1024 x 768: Ticker, Quantity, Buy and Sell, with the message region below.

### Pillar 3: Color (3/4)

- Palette matches the contract tokens in `frontend/app/globals.css`: `#0d1117` dominant, `#161b22` and `#1c2128` panels, `#ecad0a` accent, `#209dd7` primary, `#753991` submit, `#3fb950` and `#f85149` for up and down.
- Purple submit reserved for Add, Buy and Sell as specified. Sell all uses the neutral raised fill with a border.
- P&L sign colour applies through `.change-cell[data-sign]`; non-fresh rows are muted by CSS (`.change-cell[data-status]:not([data-status="fresh"])`), so stale values never look authoritative. Sign text is present, so colour is not the only cue.
- Deduction: a paused Sell all differs from a ready one only by text colour (`text-muted` on `bg-raised` versus `text-text` on `bg-raised`, plus a hover change when ready). The row's sub-row text carries the reason, so this is not a colour-only failure, but the button itself has the weakest state difference in the table.

### Pillar 4: Typography (4/4)

- Font sizes in Phase 3 components and app: `text-xs` (12px), `text-sm` (14px), `text-xl` (20px, chart price and wordmark only). No `text-base`, `text-lg`, or other sizes.
- Weights: `font-normal` and `font-semibold` only.
- Line heights follow the spec (`leading-5` for 20px rows, `leading-[1.2]` for 14px headings).

### Pillar 5: Spacing (3/4)

- Trade frame is `h-28` (112px) with `h-8` control row (32px) and `h-10` message region (40px), matching the height budget in the spec.
- Trade inputs `w-[88px]`, Buy and Sell `w-14` (56px), Sell all `w-16` (64px) match the spec's width budget. The Action column is flush so the 64px Sell all fits the 378px Positions body (fixed in 03-08).
- Positions rows `h-10` (40px), table header `h-6` (24px), sub-row `h-6`, all on the 4px grid.
- Deduction: the Positions panel is 240px in both modes, but at 768px viewport height the centre column (chart, heatmap/P&L, Positions) does not fit. This is the same defect as Visuals fix 1; the spacing budget assumed more height than the baseline provides.
- Arbitrary widths (`w-[88px]`) are contract values, not drift.

### Pillar 6: Experience Design (3/4)

Covered:
- Trade pending: `aria-busy`, `readOnly` inputs, `aria-disabled` buttons, pending text, and a single-attempt resend for network failure (`submitTrade` in `portfolio-sync.ts`, per 03-06).
- Paused for watched or held tickers with unavailable or stale quotes, with the reason in the message region (`tradeGate`, `tradeRegion`). Untracked tickers stay enabled so `not_tracked` is reachable.
- Message region is always mounted with `role="alert"`, 40px high, clamped to two lines, full text in `title`.
- Positions: loading, load failure with 3-second retry, empty state, not-refreshed derived state, stale and unavailable sub-rows (never hidden), row-removal focus rule.
- Held-but-unwatched removal keeps the chart; selection fallback via `resolveSelection`.
- No destructive confirmation (per PLAN 2), and the Sell all result is shown in the trade region with the row disappearing.

Deductions:
- No application-level error boundary (see Priority Fix 3).
- Sell all reason not linked to the button via `aria-describedby` (see Priority Fix 2).
- Populated states (stale and unavailable rows, Sell all pending) were audited from code only; the running build had no holdings to capture.

---

## Coverage and Evidence Notes

- Audited at 1440 x 900 (desktop, populated left column, empty Positions), 1024 x 768 (baseline, Positions clipped), 768 x 1024 (portrait, layout overflows to the right since the page has `min-w-[1024px]`; outside the baseline and not scored), 375 x 812 (mobile, same overflow; outside the baseline and not scored).
- Probe measurements came from a short Playwright script in the scratchpad (not in the repository). It read `positions-empty` and panel bounding boxes at 1024 x 768 and 1440 x 900.
- Layout backstops in the spec (1024 x 768 trade message fit, 1440 x 900 Positions column fit, 1024 x 768 header fit) are proven by 03-08's `trade-layout.spec.ts`, which was not re-run for this review. The 1024 x 768 Positions clipping is not covered by that spec, because its checks measure columns and text, not the vertical position of the panel.

---

## Files Audited

- `frontend/components/TradePanel.tsx`
- `frontend/components/PositionsPanel.tsx`
- `frontend/components/PositionRow.tsx`
- `frontend/components/Header.tsx`
- `frontend/components/Panel.tsx`
- `frontend/components/AddForm.tsx`
- `frontend/components/StatusShape.tsx` (referenced)
- `frontend/app/globals.css`
- `frontend/app/page.tsx`
- `frontend/lib/trade.ts`
- `frontend/lib/valuation.ts`
- `frontend/lib/format.ts` (referenced via grep)
- `frontend/lib/watchlist-state.ts` (copy grep)
- `frontend/lib/ticker.ts` (copy grep)
- `backend/app/portfolio/trading.py` (400 detail strings, grep)
- Phase summaries `03-01-SUMMARY.md` to `03-10-SUMMARY.md` and plans `03-01-PLAN.md` to `03-10-PLAN.md` (objectives and deviation sections)
- `.planning/phases/03-trading/03-UI-SPEC.md` (contract)
