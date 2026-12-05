---
phase: 03-trading
reviewed: 2026-12-04T00:00:00Z
depth: standard
files_reviewed: 21
files_reviewed_list:
  - backend/app/portfolio/valuation.py
  - backend/tests/conftest.py
  - backend/tests/portfolio/test_trade_atomicity.py
  - backend/tests/portfolio/test_valuation.py
  - frontend/components/PositionRow.tsx
  - frontend/components/TradePanel.tsx
  - frontend/lib/portfolio-state.ts
  - frontend/lib/portfolio-state.test.ts
  - frontend/lib/portfolio-sync.ts
  - frontend/lib/portfolio-sync.test.ts
  - frontend/lib/trade.ts
  - frontend/lib/trade.test.ts
  - frontend/lib/watchlist-load.ts
  - frontend/lib/watchlist-mutations.ts
  - frontend/lib/watchlist-selection.ts
  - frontend/lib/watchlist-store.ts
  - frontend/lib/watchlist-sync.ts
  - test/tests/positions.fixture.spec.ts
  - test/tests/positions.spec.ts
  - test/tests/trade.fixture.spec.ts
  - test/tests/trade.spec.ts
findings:
  critical: 0
  warning: 1
  info: 6
  total: 7
  necessity: 0
status: issues_found
---

# Phase 3: Code Review Report

**Reviewed:** 2026-12-04
**Depth:** standard
**Files Reviewed:** 21
**Status:** issues_found

## Summary

I reviewed the post-review changes of 2026-12-03, using the diff since `6a38d9c`. They come from four tasks: apply the trade response (vdu), live regions and the Sell all description (w05), atomicity tests, `fsum` and the asyncio loop hook (w06), and the watchlist-sync split (wmb).

I ran the suites. Backend: 551 passed, and `test_trade_atomicity.py` passed 6 of 6 repeated runs. Frontend vitest: 379 passed.

**Prior findings.** WR-01 (missing concurrency tests), WR-02 (post-trade refresh ignored the response) and WR-03 (assertive live region) are fixed. The evidence is `test_trade_atomicity.py`, `applyTrade` in `portfolio-state.ts`, and `liveRole` plus the split `alert`/`status` spans in `TradePanel.tsx`. IN-01 to IN-04 still apply and are carried forward below.

**What I checked and found sound:**
- **Watchlist split.** I compared the new `watchlist-load`, `-mutations`, `-store` and `-selection` modules with the old 328-line `watchlist-sync.ts`. They are moves only. Function bodies, mutable state ownership and the generation, restart and retry behaviour are identical. There are no import cycles. The facade still exports the same public names.
- **Sell all `aria-describedby`.** The target id exists exactly when `status !== "fresh"`, because `StatusLine` renders in that case, so there is no dangling reference. The pending case points at `#trade-message`.
- **Live regions.** The `alert` and `status` spans are always mounted, so changes are announced. The ticking age is outside the live text.
- **`math.fsum([cash, ...])`.** It is correct and only reached when every row is fresh. All market values are non-null at that point.
- **Atomicity tests.** The hold-inside-the-lock design is sound, and the rollback test proves the retry fills once.
- **Trade response application.** The generation guard and the lower-version guard hold.

**One new warning.** A trade response is stamped with its full `state_version` although it carries only one position. This can show a wrong total and suppress the SSE-driven refetch.

## Warnings

### WR-01: Applied trade response stamps a one-position patch with the full state_version

**File:** `frontend/lib/portfolio-state.ts:50-59`, `frontend/lib/portfolio-sync.ts:96-100, 207-209`
**Issue:** `applyTrade` merges `body.position` into the last applied holdings. It then calls `reducePortfolio` with `version: body.state_version`. The response only describes the traded ticker plus cash. If another tab committed a mutation between the applied version V and this trade (V+1 is theirs, V+2 is ours), the result is:
- **Wrong holdings stamped V+2.** Cash is the V+2 value, but the other tab's change to a different ticker is missing from the holdings.
- **Wrong total.** The header total is `cash + valued holdings`, so it can be wrong, for example a sold ticker still counted, or a bought one missing.
- **No SSE refetch.** `onPortfolioVersion` calls `shouldRefetch(V+2, V+2)`, which is false, so a `feed_status` carrying V+2 no longer triggers the refetch that would repair it.
- **Delayed reconcile.** The only repair is the `reload()` after the trade. `refetchPortfolio` returns early while `retryTimer` is set, so the repair can wait up to 3 s.
- **Premature stale clear.** The reducer also sets `stale: false`. That removes "Positions not refreshed. Retrying." while other holdings may still be out of date. A failing retry GET restores the flag later.

The backend increments `state_version` exactly once per mutation (`mutations.py:94,108`, `trading.py:159`). A contiguity test is therefore exact.
**Fix:** Apply the response only when it directly follows the applied state. Otherwise skip it and let the existing refetch reconcile.
```ts
export function applyTrade(state: PortfolioState, body: TradeResponse, generation: number): PortfolioState {
  if (state.positions === null || state.version === null || body.state_version !== state.version + 1) return state;
  return reducePortfolio(state, { /* unchanged */ });
}
```
Add tests for a gap (applied 1, response 3 gives the same object), for `version === null` after a restart, and for the equal-version replay that is now skipped.

## Info

### IN-01: `tradeOutcomeMessage` has two unused parameters (carried forward)

**File:** `frontend/lib/trade.ts:75`, `frontend/lib/portfolio-sync.ts:210`
**Issue:** `_side` and `_ticker` are still never read. The text is built from `body.trade`. The call site and `trade.test.ts` still pass them.
**Fix:** Drop both parameters and update the call sites and tests.

### IN-02: Sell all sends the last applied quantity (carried forward, narrowed)

**File:** `frontend/lib/portfolio-sync.ts:219-223`
**Issue:** The quantity comes from the last applied portfolio. After this week's change, a committed trade in this tab updates it at once. Only the case where another tab changed the same holding remains. That leaves a residual and the only cue is the missing "Position closed." suffix. Fixing WR-01 as suggested keeps this case honest, because a gapped response is no longer stamped as current.
**Fix:** No change is required. Optionally show "N still held." when a sell answer carries a non-null `position`.

### IN-03: Playwright config uses the system Chrome channel (carried forward)

**File:** `test/playwright.config.ts:24`
**Issue:** `channel: "chrome"` still requires an installed Google Chrome. Project guidance says Chromium only, installed through `npx playwright install chromium`.
**Fix:** Remove `channel`, or gate it on an env var.

### IN-04: Negative assertions rely on fixed sleeps (carried forward)

**File:** `test/tests/trade.fixture.spec.ts:78, 123, 153, 196`, `test/tests/trade.spec.ts:80, 95, 163`, `test/tests/positions.fixture.spec.ts:216`
**Issue:** "Nothing was sent" is still asserted after `waitForTimeout(300-500)`. The checks can pass vacuously and add dead time.
**Fix:** Assert after a deterministic barrier, such as two `requestAnimationFrame` ticks or a follow-up positive action.

### IN-05: Frontend total still uses `cash + stableSum(...)`, so it no longer matches the backend's single `fsum`

**File:** `frontend/lib/valuation.ts:61` (against `backend/app/portfolio/valuation.py:47`)
**Issue:** The backend now sums cash and market values in one `math.fsum`. The browser adds cash to a separately compensated sum. The `stableSum` docstring calls it "the browser counterpart of the backend's math.fsum". I ran 200,000 random cases: 24,385 differ by 1 ulp between `cash + stableSum(rows)` and `stableSum([cash, ...rows])`. The 2-decimal display hides it, and `formatSignedUsd` drops the sign of a rounded zero. The shared `valuation_cases.json` parity test does not cover it. The new `test_cash_and_market_values_share_one_stable_sum` has no frontend twin.
**Fix:** Use `stableSum([cash, ...rows.map((row) => row.marketValue as number)])` at line 61. Add the 0.3, 0.1, 0.2 case to the frontend test.

### IN-06: Contention helper asserts "second order not inside" after a fixed 50 ms sleep

**File:** `backend/tests/portfolio/test_trade_atomicity.py:80-82`
**Issue:** `time.sleep(0.05)` followed by `len(while_held) == 1` can pass vacuously. This happens if the second thread has not yet reached `BEGIN IMMEDIATE`, for example under CI load. A regression that lets two orders into `mutate` together would then be missed intermittently. The final outcome assertions would still catch an actual overspend. Thread exceptions, such as a busy timeout, are also swallowed and surface only as missing `results`.
**Fix:** Have the second thread signal just before it calls `run_mutation`, and wait for that event before the sleep. Collect thread exceptions into a list and assert it is empty.

---

_Reviewed: 2026-12-04_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
