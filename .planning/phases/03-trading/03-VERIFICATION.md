---
phase: 03-trading
verified: 2026-12-03T16:40:00Z
status: human_needed
score: 5/5 must-haves verified
covered_files:
  - ".planning/phases/03-trading/03-01-PLAN.md"
  - ".planning/phases/03-trading/03-01-SUMMARY.md"
  - ".planning/phases/03-trading/03-02-PLAN.md"
  - ".planning/phases/03-trading/03-02-SUMMARY.md"
  - ".planning/phases/03-trading/03-03-PLAN.md"
  - ".planning/phases/03-trading/03-03-SUMMARY.md"
  - ".planning/phases/03-trading/03-04-PLAN.md"
  - ".planning/phases/03-trading/03-04-SUMMARY.md"
  - ".planning/phases/03-trading/03-05-PLAN.md"
  - ".planning/phases/03-trading/03-05-SUMMARY.md"
  - ".planning/phases/03-trading/03-06-PLAN.md"
  - ".planning/phases/03-trading/03-06-SUMMARY.md"
  - ".planning/phases/03-trading/03-07-PLAN.md"
  - ".planning/phases/03-trading/03-07-SUMMARY.md"
  - ".planning/phases/03-trading/03-08-PLAN.md"
  - ".planning/phases/03-trading/03-08-SUMMARY.md"
  - ".planning/phases/03-trading/03-09-PLAN.md"
  - ".planning/phases/03-trading/03-09-SUMMARY.md"
  - ".planning/phases/03-trading/03-10-PLAN.md"
  - ".planning/phases/03-trading/03-10-SUMMARY.md"
  - "backend/app/api/errors.py"
  - "backend/app/api/portfolio.py"
  - "backend/app/db/mutations.py"
  - "backend/app/portfolio/trading.py"
  - "backend/app/portfolio/valuation.py"
  - "frontend/components/Header.tsx"
  - "frontend/components/PositionRow.tsx"
  - "frontend/components/PositionsPanel.tsx"
  - "frontend/components/TradePanel.tsx"
  - "frontend/lib/portfolio-state.ts"
  - "frontend/lib/portfolio-sync.ts"
  - "frontend/lib/request.ts"
  - "frontend/lib/trade.ts"
  - "frontend/lib/valuation.ts"
  - "frontend/lib/watchlist-state.ts"
  - "frontend/lib/watchlist-sync.ts"
covered_digest: "v4:sha256:c1c7b7dca7a3d189b84aef7e582f50aeb833dbe76ffe95a7fe29c692a299c233"
behavior_unverified: 0
overrides_applied: 0
human_verification:
  - test: "Open http://localhost:8004 (container finally-review-03) at 1440 x 900 and at 1024 x 768. Buy and sell fractional shares by mouse and by keyboard only, use Sell all, remove a held ticker from the watchlist and buy it again, then stop the container for 70 seconds and start it again."
    expected: "Trade panel, message region, Positions table, Profit and header values look as in 03-UI-SPEC.md; nothing overlaps, wraps or jumps; stale holdings say so and pause trading while the stream is down; after the restart holdings show Unavailable until prices return, then everything is current again."
    why_human: "Appearance and feel, and a 70 second stop/start of a real container, are a judgment that tests do not assert (harvested from the 03-08 human-check; not yet performed)."
  - test: "At 1024 x 768 with at least three holdings, find and use the Positions table."
    expected: "Positions is reachable by scrolling the center column (layout.spec.ts asserts the column scrolls at 1024 x 768) and its rows, Sell all buttons and sticky header are usable there."
    why_human: "03-UI-REVIEW.md scored this 2/4 because Positions starts at y=632 in a 768px viewport and the page itself does not scroll; the review ran with no holdings and did not exercise the scrolling column. Whether the scroll is discoverable enough is a UX judgment."
---

# Phase 3: Trading Verification Report

**Phase Goal:** As a trader, I want to buy and sell at live prices, so that I can run a simulated portfolio.
**Verified:** 2026-12-03T16:40:00Z
**Status:** human_needed
**Re-verification:** No, initial verification
**Mode:** mvp (goal is a well-formed user story)

All five roadmap success criteria are backed by code I read and by tests I ran myself. No gap blocks the goal. The status is `human_needed` only because the end-of-phase human check from 03-08 has not been performed.

## User Flow Coverage

User story: "As a trader, I want to buy and sell at live prices, so that I can run a simulated portfolio."

| Step | Expected | Evidence | Status |
|------|----------|----------|--------|
| Enter ticker and quantity, press Buy | Instant fill at the fresh quote; inline outcome "Bought N T at P." | `frontend/components/TradePanel.tsx:55-58` calls `submitTrade`, which calls `executeTrade` (`portfolio-sync.ts:185`), then `POST /api/portfolio/trade` (`backend/app/api/portfolio.py:49`), then `apply_trade` (`backend/app/portfolio/trading.py:101`). Ran `trade.fixture.spec.ts` "buys and sells from the trade bar and reads each outcome": pass | ✓ |
| See cash, Total, Profit, positions update | Header Total/Cash and Positions rows follow the portfolio store and live quotes | `portfolio-sync.ts:49` reloads `GET /api/portfolio` after a trade; `Header.tsx` `TotalSlot`/`CashSlot`; `PositionsPanel.tsx` Summary. Ran `portfolio-header.fixture.spec.ts` and `positions.fixture.spec.ts` "holdings show live values, profit...": pass | ✓ |
| Sell part, then Sell all | Partial sell keeps the row; Sell all closes it exactly | `portfolio-sync.ts:203` `sellAll` posts the stored double unformatted; `trading.py:91` closes only on `quantity == held`. Ran "a partial sell keeps the row in place" and "Sell all after buying 0.1 and 0.2 closes the position exactly": pass | ✓ |
| Rejected trade | Specific inline reason, nothing changed | `trading.py:46-74` check order; `trade.ts:79` shows the backend `detail`. `test_trade.py` and `trade.fixture.spec.ts` "an untracked ticker ... gets the server's reason": pass | ✓ |
| Outcome: run a simulated portfolio | A user can open positions, hold them, remove/re-buy tickers, close them, with correct cash and P&L at live prices | All of the above end to end; 546 backend and 365 frontend tests pass, 8 + 19 + 3 E2E specs re-run by me pass | ✓ |

## Goal Achievement

### Observable Truths (ROADMAP success criteria, the contract)

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | User buys fractional shares from the trade bar with an instant fill at the fresh price; cash, total value, profit and the positions table update, and keep updating live | ✓ VERIFIED | `apply_trade` fills one captured quote (`route: market.capture_quote(body.ticker)` inside `mutate`, memory only); `_fill` handles fractional quantity, weighted avg on buys only. Frontend: `valuePortfolio` computes Total from live `quotesStore` prices; `PositionRow` cells subscribe to `quotesStore`/`clockStore`. `StrictFloat` accepts fractions. E2E "buys and sells..." and "total follows the streamed price" pass. |
| 2 | User sells part of a holding, and Sell all closes the position exactly | ✓ VERIFIED | `trading.py:91` `new_quantity = 0.0 if quantity == held else held - quantity`; `trading.py:122` deletes the row only at exactly 0; residuals kept. `sellAll` sends `holding.quantity` unformatted. E2E "Sell all after buying 0.1 and 0.2 closes the position exactly" (0.1+0.2 = 0.30000000000000004) pass; `test_trade.py::test_full_sell_answers_position_null` in the 153 targeted backend tests pass. |
| 3 | A rejected trade shows its specific reason inline in the PLAN check order and changes nothing; every API error is JSON `{"detail": "<string>"}` with the PLAN status code | ✓ VERIFIED | Order in `_check`: sell of unheld then buy of untracked (ticker state), then `unavailable`/`stale`, then cash/shares, then precision (`_fill`), all before the first write. Matrix test in `test_trading.py` asserts the four tables are unchanged on every rejection. `app/api/errors.py` installs JSON handlers for HTTP, validation (422), SQLite busy (503) and any exception (500); `create_not_found_router()` is included last (`main.py:59`) so unknown `/api` paths are JSON 404. `test_error_contract.py` 26 cases pass. |
| 4 | User removes a held ticker from the watchlist and its price and selected chart keep going; buying it again puts it back on the watchlist in the same transaction; an unheld selected ticker falls back as PLAN says | ✓ VERIFIED | `trading.py:133-139` inserts the watch row via `insert_watch_row` in the same transaction with one `state_version` bump; `heldStore` feeds `isDisplayed` and `resolveSelection(selected, tickers, held)` (`watchlist-sync.ts:66,156`), with a `heldStore` subscription (`:175`). `test_portfolio.py` held-removal test and `held.fixture.spec.ts` (3 tests) pass. |
| 5 | When a held quote goes stale or unavailable, even while disconnected, the holding stays in the table labeled, total and profit go blank, and trading that ticker is disabled | ✓ VERIFIED (behavior exercised) | Backend: `value_portfolio` keeps every holding, nulls totals unless fresh. Frontend: `statusOf` = `effectiveStatus` of server status and local age on the shared clock (`quote-status.ts`, never upgrades); `PositionRow` sub-row for stale/unavailable; `valuePortfolio` returns null total/profit; `tradeGate` pauses Buy/Sell with `aria-disabled`; Sell all paused. I ran `positions.spec.ts` "a holding ages into Stale on the local clock while the stream is closed", "an unavailable holding stays listed...", `trade.spec.ts` "a quote that ages past 60 s pauses trading while the stream is down", and `trade.fixture.spec.ts` stale/no-quote pause: all pass. |

**Score:** 5/5 truths verified, 0 present but behavior-unverified.

Truth 5 is behavior-dependent (local ageing while the stream is closed). It is not accepted on symbol presence: the named specs above exercise it and pass.

### Deferred Items

Items not part of Phase 3 but seen during verification, each addressed later in the roadmap.

| # | Item | Addressed In | Evidence |
|---|------|--------------|----------|
| 1 | Concurrent overspend/oversell proof, injected write failure rollback (WR-01) | Phase 6 | ROADMAP Phase 3 "Also builds": "TRADE-05, Phase 6"; REQUIREMENTS maps TRADE-05 to Phase 6 |
| 2 | Heatmap, P&L chart, Trades panel, AI Chat are placeholders in `frontend/app/page.tsx` | Phases 4, 5 | REQUIREMENTS traceability: PORT-03/04/05, TRADE-06 (Phases 4, 5), CHAT-* (5, 6) |
| 3 | Trade/watchlist sync between tabs | Phase 6 | UI-03 mapped to Phase 6 |

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `backend/app/portfolio/trading.py` | `apply_trade`, check order, precision guards | ✓ VERIFIED | 162 lines, substantive, called from the route |
| `backend/app/portfolio/valuation.py` | Pure `value_portfolio` | ✓ VERIFIED | 54 lines, used by `GET /api/portfolio` |
| `backend/app/api/portfolio.py` | `GET /api/portfolio`, `POST /api/portfolio/trade` | ✓ VERIFIED | Included in `create_app` before the not-found router |
| `backend/app/api/errors.py` | JSON error contract | ✓ VERIFIED | Installed and ordered correctly in `main.py:53-59` |
| `frontend/lib/valuation.ts`, `portfolio-state.ts`, `portfolio-sync.ts`, `trade.ts`, `request.ts` | Pure rules, guarded store, resend | ✓ VERIFIED | Imported by components; tests pass |
| `frontend/components/TradePanel.tsx`, `PositionsPanel.tsx`, `PositionRow.tsx`, `Header.tsx` | UI | ✓ VERIFIED | Mounted in `frontend/app/page.tsx` (TradePanel, PositionsPanel); Header slots call `headerTotal`/`headerCash` |

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `TradePanel` | `POST /api/portfolio/trade` | `submitTrade` then `executeTrade` then `placeTrade` fetch | WIRED | `portfolio-sync.ts:138` |
| Trade route | `apply_trade` | `run_mutation` callback with `capture_quote` | WIRED | `portfolio.py:55-70`, no await inside the transaction |
| `apply_trade` | watchlist | `insert_watch_row` same connection | WIRED | `trading.py:138` |
| `GET /api/portfolio` | frontend store | `get()` then `reducePortfolio`, `seedPositionQuotes`, `heldStore` | WIRED | `portfolio-sync.ts:49-88` |
| `stream-client` | portfolio store | `restartPortfolio()` on new session, `onPortfolioVersion()` on each `feed_status` | WIRED | `stream-client.ts:64,69` |
| `PositionRow` Sell all | trade path | `sellAll` then `executeTrade` | WIRED | `PositionRow.tsx:103` |
| `heldStore` | selection and series pruning | `resolveSelection`, `isDisplayed` | WIRED | `watchlist-sync.ts:66,156,175` |

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
|----------|---------------|--------|--------------------|--------|
| `PositionsPanel` rows | `positions` | `GET /api/portfolio`, `read_portfolio` SQL | Yes | ✓ FLOWING |
| `PositionRow` price/P&L | `quotesStore` | SSE frames + `seedPositionQuotes` | Yes | ✓ FLOWING |
| Header Total/Cash | `portfolioStore.cash/positions` + `quotesStore` | same | Yes | ✓ FLOWING |
| Trade message | `tradeStore.message` | backend response `detail` or trade body | Yes | ✓ FLOWING |

### Behavioral Spot-Checks (run by this verifier)

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Backend suite | `cd backend && uv run pytest -q` | 546 passed; `ruff check app tests` clean | ✓ PASS |
| Frontend suite | `npm --prefix frontend test`; `run typecheck` | 365 passed; types generated, no errors | ✓ PASS |
| Trading backend subset | `uv run pytest tests/portfolio tests/api/test_trade.py tests/api/test_portfolio.py tests/api/test_error_contract.py -q` | 153 passed | ✓ PASS |
| Positions, Sell all, stale (fixture) | `E2E_PORT=8015 E2E_FIXTURE=1 bash test/run-local.sh positions.fixture.spec.ts` | 8 passed | ✓ PASS |
| Held, trade, header (fixture) | `E2E_PORT=8015 E2E_LOCAL=1 E2E_FIXTURE=1 npm --prefix test test -- held.fixture.spec.ts trade.fixture.spec.ts portfolio-header.fixture.spec.ts` | 19 passed | ✓ PASS |
| Stale while stream closed | `positions.spec.ts` / `trade.spec.ts` `-g "ages|stream is down|stream is closed|unavailable holding"` | 3 passed | ✓ PASS |

My first attempt at the 19-test run omitted `E2E_LOCAL=1` and failed with ECONNREFUSED on port 8000. That was my invocation, not the product; the rerun with the flag passed. I did not re-run the full local, container and smoke suites; the 153/30/155 and `SMOKE OK` figures come from the 03-08 SUMMARY and the orchestrator and are not independently verified here.

### Probe Execution

Step 7c: SKIPPED. No probe scripts are declared by the plans or exist under `scripts/*/tests/`.

### Requirements Coverage

Every ID in the union of plan `requirements:` frontmatter is a ROADMAP Phase 3 requirement. REQUIREMENTS.md traceability lists exactly these ten for Phase 3, so there are no orphans.

| Requirement | Source Plans | Description | Status | Evidence |
|-------------|--------------|-------------|--------|----------|
| TRADE-01 | 03-01, 03-02, 03-06, 03-08 | Buy fractional shares at the fresh price, instant fill | ✓ SATISFIED | `apply_trade`, `TradePanel`; E2E buy path |
| TRADE-02 | 03-01, 03-03, 03-10, 03-08 | Sell held shares; Sell all closes exactly | ✓ SATISFIED | `trading.py:91,122`; Sell all 0.1+0.2 E2E |
| TRADE-03 | 03-01, 03-02, 03-06, 03-08 | Rejection shown inline, in order, nothing changed | ✓ SATISFIED | `_check` order; matrix test; `trade.ts:79` |
| TRADE-04 | 03-02, 03-07, 03-08 | Buy of held-but-unwatched relists in same transaction | ✓ SATISFIED | `trading.py:133-139`; `held.fixture.spec.ts` re-buy |
| PORT-01 | 03-03, 03-04, 03-05, 03-09, 03-08 | Live cash, total, profit; total/profit blank unless all fresh | ✓ SATISFIED | `valuation.py:47`, `valuation.ts:60`; header specs |
| PORT-02 | 03-03, 03-05, 03-09, 03-08 | Positions table; stale/unavailable kept and labeled | ✓ SATISFIED | `PositionRow` sub-row; `positions*.spec.ts` |
| PLAT-04 | 03-02, 03-08 | Every API error JSON `{"detail": string}` | ✓ SATISFIED | `errors.py`; `test_error_contract.py` 26 cases |
| WATCH-03 | 03-03, 03-04, 03-07, 03-08 | Remove a held ticker; price keeps streaming | ✓ SATISFIED | `test_portfolio.py` held removal; `held.fixture.spec.ts` |
| WATCH-06 | 03-05, 03-07, 03-08 | Select ticker; fallback when it leaves the list | ✓ SATISFIED | `resolveSelection` held-aware; held spec |
| UI-05 | 03-05, 03-06, 03-08 | Quotes go stale and trading disabled, even disconnected | ✓ SATISFIED | `effectiveStatus`, `tradeGate`; disconnected specs ran green |

### Anti-Patterns Found

Debt-marker scan (`TBD|FIXME|XXX|TODO|HACK`) over `frontend/lib`, `frontend/components`, `frontend/app` and `backend/app`: no matches. No stub returns, `dangerouslySetInnerHTML`, or hollow props found in the files read. `page.tsx` still contains `Placeholder` panels for Heatmap, P&L, Trades and AI Chat; these belong to later phases and are not Phase 3 deliverables.

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| `frontend/lib/portfolio-sync.ts` | 107-110 | `refetchPortfolio` returns early while a retry timer is pending (WR-02, open) | ⚠️ Warning | After a trade the header/Positions can lag the "Bought" message by up to 3 s only when the portfolio load was already failing; self-heals via the retry loop. Not a goal blocker |
| `frontend/components/TradePanel.tsx` | 116-121 | `role="alert"` also announces the ticking "Trading paused" info text (WR-03, open) | ⚠️ Warning | Screen-reader noise; keyboard/a11y pass belongs to UI-06 (Phase 7) |
| `frontend/lib/portfolio-sync.ts` | 203-207 | Sell all uses the last applied quantity, stale after another tab's change (IN-02) | ℹ️ Info | The server rejects an oversell, and Sell all that leaves a residual is reported, so no money is misstated; tab sync is Phase 6 |
| `frontend/lib/trade.ts` | 75 | Two unused parameters (IN-01) | ℹ️ Info | Dead parameters only |

### Human Verification Required

#### 1. Review-container walk-through (from 03-08 human-check)

**Test:** Open http://localhost:8004 (container `finally-review-03`, confirmed running at 127.0.0.1:8004) at 1440 x 900 and 1024 x 768. Buy and sell fractional shares by mouse and by keyboard only, use Sell all, remove a held ticker and buy it again, then stop the container for 70 seconds and start it again.
**Expected:** Trade panel, message region, Positions table, Profit and header values look as in `03-UI-SPEC.md`; nothing overlaps, wraps or jumps; stale holdings say so and pause trading while the stream is down; after restart holdings show Unavailable until prices return, then recover.
**Why human:** Appearance and feel, and the stop/start of a real container. Not performed.

#### 2. Positions reachability at 1024 x 768

**Test:** With three or more holdings at 1024 x 768, locate and use the Positions table.
**Expected:** It is reachable by scrolling the center column and fully usable there.
**Why human:** 03-UI-REVIEW.md rated Visuals 2/4 because Positions starts at y=632 in a 768px viewport and the page does not scroll. I checked the code: the center column carries `overflow-y-auto` (`frontend/app/page.tsx`, since Phase 1) and `layout.spec.ts` asserts it scrolls at 1024 x 768, so the panel is reachable, not lost. The review ran with no holdings. Whether the scroll is discoverable is a UX call, so I am not treating it as a gap.

### Gaps Summary

No gaps. All five roadmap success criteria and all ten phase requirement IDs are satisfied by code I read and tests I ran. The remaining open items are the two human checks above and the non-blocking review warnings WR-02 and WR-03, which can be fixed at the developer's discretion. WR-01 (concurrency test) is correctly deferred to Phase 6 as TRADE-05.

---

_Verified: 2026-12-03T16:40:00Z_
_Verifier: Claude (gsd-verifier)_
