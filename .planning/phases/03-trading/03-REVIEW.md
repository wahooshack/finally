---
phase: 03-trading
reviewed: 2026-12-03T00:00:00Z
depth: standard
files_reviewed: 50
files_reviewed_list:
  - backend/CLAUDE.md
  - backend/app/api/portfolio.py
  - backend/app/db/core.py
  - backend/app/db/mutations.py
  - backend/app/main.py
  - backend/app/market/service.py
  - backend/app/portfolio/__init__.py
  - backend/app/portfolio/trading.py
  - backend/app/portfolio/valuation.py
  - backend/tests/api/test_error_contract.py
  - backend/tests/api/test_portfolio.py
  - backend/tests/api/test_trade.py
  - backend/tests/portfolio/__init__.py
  - backend/tests/portfolio/test_trading.py
  - backend/tests/portfolio/test_valuation.py
  - backend/tests/portfolio/valuation_cases.json
  - frontend/app/globals.css
  - frontend/app/page.tsx
  - frontend/components/Header.tsx
  - frontend/components/PositionRow.tsx
  - frontend/components/PositionsPanel.tsx
  - frontend/components/TradePanel.tsx
  - frontend/components/WatchlistPanel.tsx
  - frontend/lib/format.test.ts
  - frontend/lib/format.ts
  - frontend/lib/market-store.ts
  - frontend/lib/portfolio-state.test.ts
  - frontend/lib/portfolio-state.ts
  - frontend/lib/portfolio-sync.ts
  - frontend/lib/request.test.ts
  - frontend/lib/request.ts
  - frontend/lib/stream-client.ts
  - frontend/lib/trade.test.ts
  - frontend/lib/trade.ts
  - frontend/lib/types.ts
  - frontend/lib/valuation.test.ts
  - frontend/lib/valuation.ts
  - frontend/lib/watchlist-state.test.ts
  - frontend/lib/watchlist-state.ts
  - frontend/lib/watchlist-sync.test.ts
  - frontend/lib/watchlist-sync.ts
  - test/playwright.config.ts
  - test/tests/held.fixture.spec.ts
  - test/tests/layout.spec.ts
  - test/tests/portfolio-header.fixture.spec.ts
  - test/tests/positions.fixture.spec.ts
  - test/tests/positions.spec.ts
  - test/tests/trade-layout.spec.ts
  - test/tests/trade.fixture.spec.ts
  - test/tests/trade.spec.ts
findings:
  critical: 0
  warning: 3
  info: 4
  total: 7
  necessity: 0
status: issues_found
---

# Phase 3: Code Review Report

**Reviewed:** 2026-12-03
**Depth:** standard
**Files Reviewed:** 50
**Status:** issues_found

## Summary

I read the trade path end to end: `apply_trade`, `run_mutation`, the route, `value_portfolio`, and the frontend trade, portfolio-sync and valuation modules. I also read the trade, positions, header and held-ticker components and the backend and E2E tests that cover them. I did not open every line of the frontend unit tests, `layout.spec.ts`, `positions.spec.ts`, `trade-layout.spec.ts` or `globals.css`. I judged these files from the production code they exercise.

I traced these properties and found no defect:
- **Check order:** ticker state, then quote freshness, then cash or shares, then precision. This matches PLAN section 6.
- **Write atomicity:** every write happens after all checks, inside one `BEGIN IMMEDIATE` transaction that also stores the response.
- **Quote capture:** it is memory-only and happens inside the lock, so no provider call sits in the transaction.
- **Exact comparisons:** there is no tolerance. Residual positions survive, and full liquidation requires `quantity == held` exactly.
- **Idempotent replay:** request identity is checked before business state, and rejections are stored and replayed.
- **Quantity validation:** the frontend and backend rules agree. `1e5`, hex values, booleans and numeric strings are all rejected.

I found no security vulnerability and no data-loss or money-math bug. The three warnings are a missing test the PLAN requires, a post-trade refresh that is deferred and does not use the trade response, and an assertive live region. The info items are dead parameters, the stale quantity behind Sell all, the Playwright browser channel and fixed sleeps in the E2E specs.

## Warnings

### WR-01: Missing concurrency tests for overlapping buys and sells

**File:** `backend/tests/api/test_trade.py:1-289`, `backend/tests/portfolio/test_trading.py:1-261`
**Issue:** PLAN section 12 requires atomicity tests that use "separate database connections and synchronized competing requests to prove overlapping buys cannot overspend and sells cannot oversell, including manual/chat overlap". Neither trade test file has one. The only thread-based test in `tests/db/test_mutations.py` (line 198) exercises watchlist adds, not trades. The guarantee rests on `BEGIN IMMEDIATE` plus reading cash and position inside `apply_trade`. That design is sound, but the claim is unproven. A later refactor could move the cash read outside the lock and no test would fail.
**Fix:** Add a test that starts two threads behind a `threading.Barrier`. Each thread calls `run_mutation` with its own request ID and a `mutate` that calls `apply_trade`. Use buys that individually fit the cash but together exceed it, for example 2 x 6,000 USD against 10,000 USD. Assert exactly one 200, one 400 `insufficient_cash`, and `cash_balance >= 0`. Add the mirror test for two sells of the same holding.

```python
def test_overlapping_buys_cannot_overspend(path):
    barrier = threading.Barrier(2)
    results = []
    def worker(rid):
        barrier.wait()
        results.append(run_mutation(path, request_id=rid, operation="POST /api/portfolio/trade",
            fields={"ticker": "AAPL", "side": "buy", "quantity": 60.0},
            mutate=lambda con: to_response(apply_trade(con, fresh(100.0), "AAPL", "buy", 60.0, rid, "trade")),
            now_ms=0))
    ...
    assert sorted(s for s, _ in results) == [200, 400]
```

### WR-02: Post-trade refresh can be deferred up to 3 s and never uses the trade response

**File:** `frontend/lib/portfolio-sync.ts:107-110, 132-135, 185-197`
**Issue:** After a committed trade, `executeTrade` shows the success text and calls `reload()`. The trade response already carries `state_version`, `cash_balance` and `position`, but they are discarded. The new state arrives only through `refetchPortfolio()`, which returns immediately when `retryTimer !== undefined`. That happens whenever an earlier GET failed. The refresh is then deferred to the next 3 s retry tick. If the backend keeps failing the GET, the header Cash, Total and the Positions table stay at pre-trade values next to a "Bought 1 AAPL" message. `tradeRegion` shows the message ahead of the "Positions not refreshed" warning, so the warning is hidden until the message clears. Sell all can then act on a stale quantity (see IN-02).
**Fix:** Apply the 200 response through the existing reducer, then refetch to reconcile. Build the new holdings list from the previous list plus `body.position`, or from `null` when the position closed.

```ts
// in executeTrade, after a 200
if (outcome.kind === "answer" && outcome.code === 200 && outcome.body && "trade" in outcome.body) {
  applyTradeResponse(outcome.body); // reducePortfolio(..., {type:"response", version: body.state_version, cash: body.cash_balance, positions})
}
```

### WR-03: Trade message region is `role="alert"` and carries info-level, time-varying text

**File:** `frontend/components/TradePanel.tsx:116-134`
**Issue:** The single region is `role="alert"`, which is assertive. It also renders the "paused" reason for tracked tickers: "No MSFT quote yet. Trading paused." and "AAPL quote is stale, 1m old. Trading paused." These are tone `info`. Two things follow:
- Typing a watched ticker with no quote interrupts a screen-reader user.
- The stale text embeds `formatAge` output from `clockStore`, so it is rewritten as the age rolls over, and each rewrite is re-announced.

PLAN section 2 requires accessible labels and text cues for action outcomes, not repeated interruptions.
**Fix:** Use `role="status"` (polite) for `pending`, `info` and the paused reason. Reserve `role="alert"` for `tone === "error"`. Keep the live text stable, for example "AAPL quote is stale. Trading paused." in the live region and the age in a non-live `title` or sibling element.

## Info

### IN-01: `tradeOutcomeMessage` has two unused parameters

**File:** `frontend/lib/trade.ts:75`
**Issue:** `_side` and `_ticker` are never read. The text is built from `body.trade`. Callers at `portfolio-sync.ts:194` and the tests thread them through for nothing, and the extra arguments suggest the message depends on them.
**Fix:** Drop both parameters and update the call sites and `trade.test.ts`.

### IN-02: Sell all sends the last applied quantity, which can be stale relative to the server

**File:** `frontend/lib/portfolio-sync.ts:203-207`
**Issue:** `sellAll` sends `holding.quantity` from the last applied GET. If another tab bought more, or the GET is stale (WR-02), the sell succeeds for the old quantity and leaves a residual. The only difference in the UI is that the "Position closed." suffix is absent. The quantity is not wrong by the PLAN's definition ("full returned quantity"), so this is a UX risk and not a defect.
**Fix:** No change is required. The residual could be flagged when the answer arrives with a non-null `position`, for example "Sold X. N still held."

### IN-03: Playwright config uses the system Chrome channel, not the Chromium the stack specifies

**File:** `test/playwright.config.ts:24`
**Issue:** `use: { channel: "chrome" }` requires an installed Google Chrome. Project guidance says "Chromium only", installed through `npx playwright install chromium`. A clean CI image or a fresh clone that follows the documented install fails on every spec.
**Fix:** Remove `channel: "chrome"`, or gate it on an env var.

### IN-04: Negative assertions rely on fixed sleeps

**File:** `test/tests/trade.fixture.spec.ts:76, 121, 151, 195`, `test/tests/trade.spec.ts:80, 95, 151`, `test/tests/positions.fixture.spec.ts:213`
**Issue:** "Nothing was sent" is asserted after `waitForTimeout(300-500)`. These pass vacuously if the handler is slow, and they add dead time. The fake-clock specs are partly protected because the clock is controlled.
**Fix:** Keep the request counter and assert after a deterministic barrier. One option is `await page.evaluate(() => new Promise(requestAnimationFrame))` twice. Another is a follow-up positive action whose completion proves the earlier event loop drained.

---

_Reviewed: 2026-12-03_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
