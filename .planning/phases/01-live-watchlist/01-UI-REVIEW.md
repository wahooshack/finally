# Phase 1 — UI Review

**Audited:** 2026-11-30
**Baseline:** 01-UI-SPEC.md (approved 2026-11-29)
**Screenshots:** not captured (Bash was denied by the auto-mode classifier, so no `curl` probe or `npx playwright screenshot` ran). Visual pillars are scored from code and Tailwind class analysis, not from rendered output. Layout widths were estimated from the class values.
**Interaction captures:** off (`workflow.ui_interaction_capture` is false)

---

## Pillar Scores

| Pillar | Score | Key Finding |
|--------|-------|-------------|
| 1. Copywriting | 4/4 | Every fixed string in the Copywriting Contract matches the source exactly |
| 2. Visuals | 3/4 | Total and Cash slots expose no accessible text (aria-label on a generic span) |
| 3. Color | 4/4 | Tokens match the contract exactly; accent is limited to attention states; no hardcoded colors in components |
| 4. Typography | 4/4 | Exactly 12, 14 and 20px with weights 400 and 600, verified by grep |
| 5. Spacing | 4/4 | Fixed dimensions (40, 28, 48, 112px) and the 8px grid match the contract |
| 6. Experience Design | 3/4 | Same Total and Cash accessible-name gap; all states, banners and timers are implemented |

**Overall: 22/24**

---

## Top 3 Priority Fixes

1. **Total and Cash header values have no accessible name** — a screen reader announces a bare "--" with no meaning, which misses the contract's accessible text "Total value not available yet" and "Cash not available yet". Fix in `frontend/components/Header.tsx:26-31`: remove `aria-label` from the generic `<span>` (ARIA 1.2 prohibits naming a generic element, so browsers drop it) and add visually hidden text inside the value, for example `<span className="sr-only">{hint}</span><span aria-hidden="true">--</span>`.
2. **Layout and visual pillars were not rendered** — the 1024 x 768 header fit, the 1440 x 900 no-scroll grid, and the flash fade are derived from class values, not seen. Fix: run `/gsd-ui-review` again with Bash allowed so the three Playwright captures (desktop, tablet, mobile) and `header.spec.ts` can run against the live container, then check the header at 1024 px and the chat rail at 40 px.
3. **Stream frames are stored unfiltered** — `frontend/lib/stream-client.ts:38` writes every SSE frame into `quotesStore`, including tickers that are held but not watched. The contract (PLAN 6) says the frontend ignores entries for tickers it does not display. No row shows them today, and source age reads only `tickersStore`, so there is no visible defect in Phase 1. Fix before Phase 2 adds held-only tickers: filter the frame against `tickersStore` in `stream-client.ts`.

---

## Detailed Findings

### Pillar 1: Copywriting (4/4)

Checked against UI-SPEC Copywriting Contract:
- Connection words `Connecting`, `Connected`, `Reconnecting`, `Disconnected` (`Header.tsx:39-44`) match.
- Feed words `Starting`, `Healthy`, `Degraded`, `Unknown` and mode words `Simulator`, `Massive` (`Header.tsx:46-51`, `:94`) match.
- Banner strings (`Banner.tsx:6-7`) match exactly, including the trailing "Retrying.".
- Watchlist strings `Loading watchlist`, `Could not load the watchlist. Retrying.` and `No tickers on the watchlist` (`WatchlistPanel.tsx:54-56`) match.
- Row words `Waiting`, `Fresh`, `Stale`, `Unavailable` (`WatchlistRow.tsx:13-17`, `:55`) match.
- Placeholder line `Not available yet` (`NotAvailableYet.tsx:5`) matches D-02.
- Source-time tooltip `Source time {quoted_at}; received {fetched_at}` (`WatchlistRow.tsx:34`) matches.
- No exclamation marks, emoji or ellipsis characters in the component strings.

Minor: no finding.

### Pillar 2: Visuals (3/4)

Passing:
- Focal point is the watchlist price column: right-aligned 14px prices with a flash tint and tick triangle (`WatchlistRow.tsx:92-104`). Other panels are muted placeholders.
- Icon-only shapes are `aria-hidden` (`StatusShape.tsx:21-22`), and each carries a visible or sr-only word.
- Panel chrome matches the spec: 28px title bar, `border-line`, `bg-panel`, title in 12px 600 uppercase muted (`Panel.tsx:12`, `:27`).
- Favicon exists at `frontend/app/icon.svg`.

Finding (WARNING):
- `frontend/components/Header.tsx:26-31`: the `aria-label` on the value `<span>` (`hint`) is ignored on a generic element, so the Total and Cash values announce only "--". Expected per UI-SPEC section "Accessibility": "Total value not available yet" and "Cash not available yet".

Not scored as defects, but unverified: the header fit at 1024 px was estimated at about 742 to 795 px of 1008 px available. The header carries `overflow-hidden`, so any overflow would be clipped silently. A rendered check is needed (see Top 3 fix 2).

### Pillar 3: Color (4/4)

Passing:
- `globals.css:5-21` defines the exact tokens from the contract.
- Grep over `frontend/components` and `frontend/app` finds no hex or `rgb()` literal outside the `@theme` block. The only other hex is the scrollbar color (`globals.css:29`), which the spec also prescribes.
- Accent `#ecad0a` is used only for attention states: Connecting/Reconnecting (`Header.tsx:40`, `:42`), Starting/Degraded (`:48-49`), Stale (`WatchlistRow.tsx:18-20`) and the Reconnecting banner border (`Banner.tsx:9`). It is not used on panels, borders, buttons or links.
- Blue `#209dd7` is only the focus ring (`globals.css:39-42`).
- Each green, red and yellow state has a shape and a word (`StatusShape`, status vocabulary table).
- Contrast of the muted text was checked by hand: about 5.2:1 on `#161b22`, which passes 4.5:1.

Minor: none.

### Pillar 4: Typography (4/4)

- Grep for `text-(base|lg|2xl|\[)` and `font-(bold|medium)` over components and app found no matches.
- Sizes in use: `text-xl` (20px, wordmark only), `text-sm` (14px), `text-xs` (12px). That is three sizes.
- Weights in use: `font-semibold` (600) and the default 400. That is two weights.
- Row and banner use a fixed `leading-5` line box, as the spec's row exception requires.
- Monospace stack and `tabular-nums` are set in `globals.css:35-36`.

Minor: none.

### Pillar 5: Spacing (4/4)

- Header `h-10` (40px) with `gap-4` (16px) between segments and a 1px `h-4` divider (`Header.tsx:121-136`).
- Panel title bar `h-7` (28px), Trade panel `h-28` (112px), watchlist row `h-12` (48px) with `px-2 py-1` (8px and 4px), banner `h-12`.
- Price glyph `h-2 w-2` (8px) with `mr-1` (4px), price `min-w-22` (88px), status gap `gap-1` (4px).
- Page `p-2` and `gap-2` (8px), main columns `320px / minmax(0,1fr) / 40px` in compact and `320px / minmax(0,1fr) / 320px` in full (`page.tsx:18-20`). At 1024 px this gives 320 + 632 + 40 + 16 gaps = 1008 px, which is the 1024 px minimum less 16 px padding, as the spec computes.
- Center rows use `grid-rows-[320px_240px_240px_240px]` compact and `minmax(320px,5fr)_minmax(240px,3fr)_minmax(240px,3fr)` full (`page.tsx:26`), matching the spec.
- No arbitrary spacing outside the contract's fixed dimensions.

Minor: none in code. Not visually verified (see Visuals).

### Pillar 6: Experience Design (3/4)

Passing:
- Loading, error with 3-second automatic retry, and empty states are all implemented (`WatchlistPanel.tsx:15-66`).
- Connection state machine: Connecting, Connected, Reconnecting, Disconnected (`connection.ts`), with the 15-second rule, CLOSED-state backoff 1s/2s/4s capped at 10s (`stream-client.ts:36`, `connection.ts:41-43`), and a single EventSource owner.
- Feed shows Unknown until the current connection's first `feed_status` (`stream-client.ts:30`, `connection.ts:46-48`).
- Source age is computed on the shared one-second clock, so it keeps counting while disconnected (`market-store.ts:58-65`).
- Rows age to Stale through the local check (`quote-status.ts:16-25`). Stale and unavailable rows do not flash (`flash.ts:9`).
- Reduced-motion rules are in `globals.css:78-96`.
- Banner appears only for Reconnecting and Disconnected, at a fixed 48px height.
- Live regions on the Connection and Feed segments are polite and announce once (`Header.tsx:62`).

Finding (WARNING):
- `frontend/components/Header.tsx:26-31`: same accessible-name gap as Visuals. The header value is the only place a screen-reader user learns that no total or cash exists yet.

Minor recommendations (not scored):
- `WatchlistRow.tsx:89`: `title={ticker}` is always set. UI-SPEC asks for a title only when the ticker is truncated. Harmless, but it does not follow the spec.
- The spec allows the Disconnected state to appear between 15 and 16 seconds after the first error, because state changes only on the one-second tick. This is documented in `01-09-SUMMARY.md` and is within the contract.

---

## Files Audited

- `frontend/app/page.tsx`
- `frontend/app/layout.tsx`
- `frontend/app/globals.css`
- `frontend/app/icon.svg` (existence only)
- `frontend/components/Header.tsx`
- `frontend/components/WatchlistPanel.tsx`
- `frontend/components/WatchlistRow.tsx`
- `frontend/components/Banner.tsx`
- `frontend/components/Panel.tsx`
- `frontend/components/NotAvailableYet.tsx`
- `frontend/components/StatusShape.tsx`
- `frontend/lib/connection.ts`
- `frontend/lib/age.ts`
- `frontend/lib/quote-status.ts`
- `frontend/lib/flash.ts`
- `frontend/lib/format.ts`
- `frontend/lib/market-store.ts`
- `frontend/lib/stream-client.ts`
- `backend/app/market/stream.py`, `backend/app/market/service.py` (SSE frame contents only, to confirm whole-frame replacement is safe)
- `.planning/phases/01-live-watchlist/01-UI-SPEC.md`, `01-CONTEXT.md`, `01-09-SUMMARY.md`
- `.planning/ui-reviews/.gitignore` (created with the screenshot-safety patterns)
