# Phase 3: Trading - Research

**Researched:** 2026-12-01
**Domain:** Transactional trade execution (FastAPI + stdlib sqlite3), pure portfolio valuation, and the trading UI (Next.js static export, external stores) on top of the Phase 1-2 quote lifecycle
**Confidence:** HIGH (the whole phase is composed from code that exists in this repo and was read this session; no new libraries; the few library behaviours that matter were run, not recalled)

<user_constraints>
## User Constraints (from CONTEXT.md)

No CONTEXT.md exists for this phase: the user chose to continue without discuss-phase. There are no phase-specific locked decisions. The binding sources are `planning/PLAN.md` (the contract), `.planning/REQUIREMENTS.md`, `.planning/ROADMAP.md`, `.planning/STATE.md`, `./CLAUDE.md`, `.claude/CLAUDE.md` and `backend/CLAUDE.md`.

### Locked Decisions
None from discuss-phase. Treat the PLAN.md rules (sections 6, 7, 8, 10, 12) and the ROADMAP "Planning notes" for Phase 3 as locked:
- One `apply_trade` function, shared later by chat; one immutable captured quote per trade.
- Valuation is pure and reused by snapshots (Phase 4) and chat context (Phase 5).
- Client staleness is the worse of server status and local age (B8); the header uses the live frontend total (B11).

### Claude's Discretion
Everything PLAN.md leaves open: module layout, rejection `detail` wording, the code for a precision rejection, the unrealized-P&L formula, where Profit is shown, how Sell all and trade-bar disabling are laid out, how the frontend portfolio store is built.

### Deferred Ideas (OUT OF SCOPE)
Per ROADMAP, not in this phase: competing-trade and failure-injection proof (TRADE-05, Phase 6), trade sync between tabs as a verified feature (UI-03, Phase 6), `GET /api/portfolio/trades` and the trade history panel (TRADE-06, Phase 5), treemap, history, snapshots (Phase 4), chat (Phases 5-6), bounded-buffer enforcement on the chart series (UI-07, Phase 6).
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| TRADE-01 | Buy fractional shares at the fresh price, instant fill | `apply_trade` buy path, one captured quote, `POST /api/portfolio/trade`, trade bar |
| TRADE-02 | Sell held shares; Sell all closes exactly | Exact-equality liquidation deletes the row; Sell all sends the returned quantity verbatim |
| TRADE-03 | Rejection shows its specific reason inline, in PLAN check order, changes nothing | Rejected value (not exception), stored 400 `{"detail"}`, order in "Check order" below, inline message line |
| TRADE-04 | Buying a held but unwatched ticker adds it to the watchlist in the same transaction | Row-insert helper factored out of `add_to_watchlist`; one `state_version` bump per trade |
| PORT-01 | Cash, total value, profit live; total/profit blank unless every holding fresh | Pure backend `valuation.py` plus a mirrored pure frontend `lib/valuation.ts` |
| PORT-02 | Positions table with stale/unavailable holdings kept and labeled | `GET /api/portfolio` contract, per-row live status via `effectiveStatus` |
| PLAT-04 | Every API error is JSON `{"detail": "<string>"}` with PLAN status | Handlers already installed; this phase adds the 400 mapping and the trade body's 422 cases (verified below) |
| WATCH-03 | Remove a held ticker; its price keeps streaming | Backend already keeps held tickers subscribed; frontend `HELD` set must replace the empty placeholder |
| WATCH-06 | Select a ticker; PLAN fallback when it leaves the watchlist | `resolveSelection` gains a held-set argument and is re-run after portfolio changes |
| UI-05 | Quotes go stale and trading is disabled, even while disconnected | Existing `statusOf` / `clockStore` worse-of rule drives the disabled state |
</phase_requirements>

## Summary

Phase 3 is almost entirely integration of things that already exist. The write path (`run_mutation`: `BEGIN IMMEDIATE`, identity first, replay, 409, 503, stored business rejections) was built and proven in Phase 2 for the watchlist, and trades must go through it unchanged. The quote side is also done: `PriceCache.snapshot()` returns an immutable `CacheSnapshot` whose `status()` is the single freshness predicate, `MarketData` already tracks watchlist union positions, and the SSE stream already emits held-but-unwatched tickers. What is missing is (1) `apply_trade` and a pure `valuation`, (2) `POST /api/portfolio/trade` and `GET /api/portfolio`, (3) the frontend portfolio store, trade bar, positions table, real header values, and (4) replacing the Phase 2 placeholder `HELD = new Set()` with the real held set so frame filtering, buffer pruning and chart-selection fallback work for held-but-unwatched tickers.

The risky parts are not libraries but ordering and arithmetic rules. The PLAN check order (request identity, ticker state, quote freshness, cash/shares) means a sell of a not-held ticker is rejected before the quote is looked at, while a sell of a held ticker with a stale quote is `quote_stale` even if the quantity is also too large. Business rejections must be returned as values and committed with their stored response; raising rolls the stored response back and a same-ID retry would re-evaluate against new state. Floating-point rules are strict: exact `==` liquidation (no epsilon), strict `<=` checks, and rejection when an operation would leave cash or quantity numerically unchanged (reproduced below: `10000.0 - 1e-320*190.5 == 10000.0`).

On the frontend the main trap is the interaction between three pieces of state that must agree: the watchlist list, the portfolio (held set), and the quote frame filter. Until the portfolio loads, frames for held-but-unwatched tickers are dropped, so the portfolio response must seed `quotesStore` from `positions[].quote` the way the watchlist response already does. Selection fallback ("first watchlist ticker, then first holding, else empty") must be re-evaluated after either resource changes. A UI contract (`/gsd-ui-phase 3`) is recommended before planning: the 112px Trade panel, the 40px header and the Profit label all have tight 1024 x 768 budgets.

**Primary recommendation:** Add `app/portfolio/{trading,valuation}.py` and `app/api/portfolio.py`; run every trade through `run_mutation` with a `mutate` that captures one `ExecutionQuote` after the lock and calls `apply_trade` (returns `Executed | Rejected`, never raises for business cases); mirror valuation in a pure `frontend/lib/valuation.ts`; add `portfolio-sync.ts` modelled on `watchlist-sync.ts`; no new packages.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Trade validation, fill, cash/position math, check order | API / Backend (`apply_trade` inside one SQLite tx) | -- | Must read balances after the write lock; frontend values are never authoritative |
| Request identity, replay, 409/503 | API / Backend (`run_mutation`, exists) | -- | PLAN 7 |
| Execution quote capture and freshness | API / Backend (memory read of `PriceCache`, inside the tx) | -- | One predicate for REST, SSE, snapshots, execution (PLAN 6) |
| Automatic watchlist add on buy of a held ticker | Database / Storage (same tx) | API | PLAN 6 table, TRADE-04 |
| Portfolio valuation (REST) | API / Backend (`valuation.py`, pure) | -- | Reused by snapshots (Phase 4) and chat (Phase 5) |
| Live total, row P&L, header values | Browser / Client (`lib/valuation.ts`, pure) | -- | PLAN 10: computed from latest SSE price when every holding is fresh |
| Staleness while disconnected | Browser / Client (`clockStore` + `effectiveStatus`) | API (server status) | PLAN 10; worse of server status and local age (B8) |
| Trade-bar disabled state and inline reason | Browser / Client | API (authoritative rejection) | UI pre-check is a convenience; server decides |
| Held-set frame filtering, chart selection fallback | Browser / Client | -- | WATCH-03/06 are frontend rules over backend-kept subscriptions |
| Subscription of held tickers | API / Backend (`MarketData.reconcile`, exists) | -- | After a trade: `market.nudge()` on the event loop thread |

## Standard Stack

No new packages. Everything is already in `backend/pyproject.toml` and `frontend/package.json` (read this session).

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| FastAPI | `>=0.135.0` (pyproject), lock 0.165.0 per CLAUDE.md | Routes, request validation | Existing; routes follow `app/api/watchlist.py` |
| Pydantic v2 (transitive) | 2.14.x | Strict request model | Verified below: `StrictFloat` + `Field(gt, le, allow_inf_nan=False)` gives the PLAN 422 rules |
| `sqlite3` stdlib | SQLite 3.53.1, Python 3.13.18 (probed) | Persistence, `BEGIN IMMEDIATE`, upsert, `RETURNING` | Existing pattern; no ORM |
| Next.js / React | 16.4.6 / 19.3.1 | UI | Existing |
| Vitest | 5.1.2 | Pure frontend logic tests | Existing (`environment: node`) |
| Playwright | 1.65.1 (`test/`) | E2E, fake-server mocks and the `E2E_FIXTURE=1` real-backend fixture | Existing |

### Supporting
| Library | Purpose | When to Use |
|---------|---------|-------------|
| `math.fsum` (stdlib) | "Stable summation for valuation" (PLAN 8) | Summing market values |
| `Intl.NumberFormat` (browser) | USD and quantity display | `$` totals, quantities up to 8 decimals |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `StrictFloat` quantity | `StrictInt \| StrictFloat` | Verified: the union works but produces doubled error text (`body.quantity.int: ...; body.quantity.float: ...`) and keeps ints as ints (hash `1` vs `1.0` mismatch). Use `StrictFloat`. |
| New `Database` wrapper class | Existing `connect()` + `run_mutation` | Existing path is proven; do not introduce a second one |

**Installation:** none.

**Version verification:** no packages added, so no registry check applies. Local toolchain probed: Python 3.13.18, SQLite 3.53.1, uv 0.13.8, Node 24.21.0, Docker 29.9.3. Baseline: `uv run pytest -q` = 393 passed (7.2 s); `npx vitest run` = 241 passed (13 files).

## Package Legitimacy Audit

This phase installs no external packages (`uv add` and `npm install` are not needed). Audit table omitted deliberately. If a plan finds it needs one, it must run the legitimacy gate and add a `checkpoint:human-verify`.

**Packages removed due to [SLOP] verdict:** none
**Packages flagged as suspicious [SUS]:** none

## Architecture Patterns

### System Architecture Diagram

```
Browser tab
  TradeBar --(uuid once per click, disabled while pending, retry once same id)--> POST /api/portfolio/trade
      |                                                                              |
      |                                         pydantic strict model (422 before any row)
      |                                                                              |
      |                                  await asyncio.to_thread(run_mutation, mutate=...)   [thread]
      |                                     BEGIN IMMEDIATE
      |                                       identity check -> replay | 409
      |                                       mutate(con):
      |                                         capture = market.capture_quote(ticker)  (memory, one CacheSnapshot)
      |                                         apply_trade(con, capture, ...) -> Executed | Rejected
      |                                           1 ticker state (watchlist/positions rows)
      |                                           2 quote status from capture
      |                                           3 cash / shares / precision
      |                                           4 writes: position, cash, trades row, watchlist row, state_version +1
      |                                       store response in operation_requests; COMMIT
      |                                                                              |
      |                                  market.nudge()   [event loop]  <-- after commit, outside tx
      v                                                                              v
  200 {trade, cash_balance, position, watchlist_added, state_version}   or   400 {"detail": reason}
      |
  portfolio-sync: refetch GET /api/portfolio + GET /api/watchlist (ignore lower state_version)
      |
  held set --> frame filter (isDisplayed) / series pruning / selection fallback
  quotesStore (SSE, live) + clockStore (1 s) --> lib/valuation.ts --> header Total/Cash/Profit, Positions rows, trade-bar disabled state

SSE /api/stream/prices (exists): watched UNION held tickers, status per quote, feed_status first
```

### Recommended Project Structure
```
backend/app/
  portfolio/
    __init__.py
    trading.py        # ExecutionQuote use, Executed/Rejected, apply_trade (pure over a connection)
    valuation.py      # value_portfolio(cash, positions, snap) pure
    reads.py          # read_portfolio(path): cash, state_version, positions in one deferred tx
  api/portfolio.py    # GET /api/portfolio, POST /api/portfolio/trade
  db/mutations.py     # factor insert_watch_row out of add_to_watchlist (no version bump inside it)
  market/service.py   # add MarketData.capture_quote(ticker)
backend/tests/
  portfolio/test_trading.py test_valuation.py
  api/test_portfolio.py test_trade.py
frontend/lib/
  valuation.ts  trade.ts  portfolio-sync.ts  (+ .test.ts each)
frontend/components/
  TradePanel.tsx  PositionsTable.tsx  (Header.tsx edited)
test/tests/
  trade.spec.ts (fake-server)  trade.fixture.spec.ts (real backend, scripted quotes and clock)
```

### Pattern 1: Business rejection is a return value
**What:** `apply_trade` returns `Executed` or `Rejected(code, detail)`. The `mutate` closure turns `Rejected` into `(400, {"detail": detail})` and `Executed` into `(200, body)`. `run_mutation` stores either as the final response and commits, so a rejection leaves no portfolio change (all checks run before the first write) and replays identically.
**When to use:** always. Only unexpected errors raise (rollback; a same-ID retry is then safe). This is exactly how the Phase 2 remove returns its stored 404.
**Example:**
```python
# Source: pattern in backend/app/api/watchlist.py (remove_watchlist) and app/db/mutations.py (run_mutation)
def mutate(con):
    capture = market.capture_quote(body.ticker)          # one CacheSnapshot, memory only
    result = apply_trade(con, capture, body.ticker, body.side, body.quantity, request_id, "trade")
    if isinstance(result, Rejected):
        return 400, {"detail": result.detail}
    return 200, result.body(request_id)

status, response = await asyncio.to_thread(
    run_mutation, db_path,
    request_id=request_id, operation="POST /api/portfolio/trade",
    fields={"ticker": body.ticker, "side": body.side, "quantity": body.quantity},  # quantity is already a float
    mutate=mutate, now_ms=now_ms,
)
market.nudge()   # route must be async def: nudge is event-loop-thread only
return JSONResponse(response, status_code=status)
```

### Pattern 2: Check order inside `apply_trade`
**What:** After identity (done by `run_mutation`), exactly this order, first failure wins (PLAN 6, "Quote Lifecycle and Freshness"):
1. Ticker state from the database, not the cache. Buy: neither watched nor held -> `not_tracked`. Sell: not held (no position row) -> `insufficient_shares`.
2. Quote status from the one capture: `unavailable` -> `quote_unavailable`, `stale` -> `quote_stale`.
3. Buy: `cost <= cash` else `insufficient_cash`. Sell: `quantity <= held` else `insufficient_shares`. Then the precision guards.
4. Writes, in one go: position upsert or delete, cash update, `trades` insert, automatic watchlist insert (buy of a held-unwatched ticker), one `state_version` bump.

Consequence worth a test each: sell of a watched-not-held ticker with a stale quote is `insufficient_shares` (step 1 beats step 2); sell of a held ticker with a stale quote and too large a quantity is `quote_stale` (step 2 beats step 3); buy of an untracked ticker that still has a cached quote (within the 5 s reconcile gap) is `not_tracked`.

### Pattern 3: Capture one immutable quote after the lock
**What:** Add `MarketData.capture_quote(ticker) -> ExecutionQuote` built from one `self._cache.snapshot()`: `price`, `quoted_at`, `fetched_at`, `status`, `now`. It reads memory under the cache's own `Lock`, does no I/O and no `await`, so it is legal inside `BEGIN IMMEDIATE` (PLAN: "never read a second execution price or await provider work inside that transaction"). Take `executed_at`/`updated_at` from `capture.now` so the stored times and the quote come from one clock reading. `backend/CLAUDE.md` already says "Quote capture for trades is a later phase": this is it.
**Example:**
```python
# Sources read this session: app/market/cache.py:22-40 (CacheSnapshot), app/market/freshness.py:29-35 (quote_status)
@dataclass(frozen=True, slots=True)
class ExecutionQuote:
    price: float | None
    quoted_at: float | None
    fetched_at: float | None
    status: QuoteStatus      # "fresh" | "stale" | "unavailable"
    now: float

def capture_quote(self, ticker: str) -> ExecutionQuote:
    snap = self._cache.snapshot()
    q = snap.quote(ticker)
    return ExecutionQuote(q.price if q else None, q.quoted_at if q else None,
                          q.fetched_at if q else None, snap.status(ticker), snap.now)
```

### Pattern 4: Float arithmetic that cannot lie
**What:** All of this is required by PLAN 8 "Trading rules". Concretely:
- Buy: `cost = quantity * price`; require `cost <= cash` (strict, no tolerance); `new_cash = cash - cost`; reject if `new_cash == cash`. `new_qty = held + quantity`; reject if `new_qty == held`. `new_avg = (held*avg + quantity*price) / new_qty`; require finite and `> 0`.
- Sell: require `quantity <= held`. If `quantity == held` delete the row (exact liquidation, no epsilon). Otherwise `new_qty = held - quantity`; keep every positive residual (`0.1 + 0.2 = 0.30000000000000004`, selling 0.1 leaves `0.20000000000000004`, which must stay); reject if `new_qty == held`. `proceeds = quantity * price`; `new_cash = cash + proceeds`; reject if `new_cash == cash`. `avg_cost` unchanged on sells.
- Every product and sum finite (`math.isfinite`). Quantity range and price range (`<= 1e9`, enforced by `is_valid_quote`) make overflow impossible in practice (`1e12 * 1e9 = 1e21`, finite) but keep the check, it is one line.
- SQLite REAL is an 8-byte IEEE double: probed that `0.19999999999999998`, `1e-320`, `1e12`, `190.5` round-trip exactly, so no display rounding is ever stored.
**Verified numbers:** `10000.0 - 1e-320 * 190.5 == 10000.0` is True (tiny buy would be a free position without the guard); `1e-13 * 190.5` and `1e-11 * 190.5` do change cash. `1e12 + 1e-5 == 1e12` is True (quantity-unchanged guard needed on buys too). [VERIFIED: local probe, scratchpad `probe2.py`]

### Pattern 5: One state_version bump per trade
`add_to_watchlist` currently inserts the row and bumps `state_version` itself (`app/db/mutations.py:65-92`). A buy of a held-unwatched ticker must insert the watch row and bump the version once, not twice, so the PLAN example (`state_version: 1` after the first trade) and the response `state_version` agree. Factor the insert (with the `max(now, latest + 1ms)` `added_at` rule) into `insert_watch_row(con, ticker, now_ms)` and keep `add_to_watchlist` as insert plus bump. Phase 5 chat `watchlist_add` and trade will both use it.

### Pattern 6: Valuation is one pure function over one snapshot
`value_portfolio(cash, positions, snap) -> dict` returns exactly the `GET /api/portfolio` body minus `state_version`/`as_of`. Rules (PLAN 6 "Valuations retain every holding", PLAN 8 example): positions sorted by ticker; each has `current_price`, `market_value`, `unrealized_pnl`, `pnl_percent` and `quote = quote_fields(snap, ticker)` (the existing 11-field serializer). `unavailable` quote -> those four null, position stays. `stale` -> indicative values from the last price, `quote.status` says `stale`. Aggregate: `unavailable` if any holding lacks a quote, else `stale` if any stale, else `fresh`; a cash-only portfolio is `fresh`. `total_value = cash + math.fsum(market_values)` and `profit = total_value - 10000.0` are null unless the aggregate is `fresh`. `pnl_percent = (current - avg_cost) / avg_cost * 100` (PLAN 8). Pick one formula for `unrealized_pnl` and use it on both sides: recommend `market_value - quantity * avg_cost` so it equals the displayed value minus cost basis. Phase 4 snapshots and Phase 5 chat context call this same function.

### Pattern 7: Frontend portfolio store mirrors the watchlist store
`frontend/lib/portfolio-sync.ts`: a `createStore` with `{ state_version, cash_balance, positions, loaded, stale }`; a GET that ignores a response whose `state_version` is lower than the applied one (PLAN 10) and a generation counter so a pre-restart answer is dropped (same trick as `watchlist-sync.ts`); `refetch()` after every trade answer (any 200, and after a final network failure because the outcome is unknown); `restartPortfolio()` wired next to `restartWatchlist()` in `stream-client.ts`; `onStateVersion` also refetches the portfolio. The held set is `new Set(positions.map(p => p.ticker))` and replaces `const HELD` in `watchlist-sync.ts:22`. After each applied portfolio, seed `quotesStore` from `positions[].quote` for tickers the stream has not delivered (same `??=` rule as `seedQuotes`), then call `pruneSeries(isDisplayed)`. Keep REST quotes out of the live quote store when a frame exists (Architecture anti-pattern 6, already encoded in `seedQuotes`).

### Pattern 8: Selection fallback with holdings (WATCH-06)
`resolveSelection(selected, tickers)` (`watchlist-state.ts:74-77`) becomes `resolveSelection(selected, tickers, held)`: keep `selected` while it is listed OR held; else first listed ticker; else first holding (by the same order the table uses); else null. Call it from both syncs through one `reconcileSelection()` so selling the last share of an unwatched selected ticker falls back immediately. Note `otherTabChange` (`watchlist-state.ts:110-126`) announces "removed in another tab" when the selected ticker leaves the list; with a retained held chart that message is misleading, so pass the held set or skip the message when the ticker is still held.

### Anti-Patterns to Avoid
- **Raising for a business rejection inside the tx:** rolls back the stored response; replay then re-evaluates.
- **Reading the price twice** (once for the check, once for the fill) or awaiting anything inside `mutate`.
- **Hashing the raw quantity:** with `StrictFloat` the value is already a `float`, so `1` and `1.0` hash the same; keep that normalisation if the model is ever loosened.
- **React selectors returning fresh arrays/objects** to `useStores`/`useSyncExternalStore` (the repo documents "select primitives"; a new array per call loops). Table rows subscribe individually like `WatchlistRow`; header values return a primitive string or number.
- **Disabling Buy/Sell for any ticker without a quote:** that makes `not_tracked` unreachable from the UI (see Pitfall 7).
- **A second client-side formula** for P&L that differs from the backend by tolerance: share a fixture table between pytest and vitest.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Idempotent mutation, replay, 409, 503 | New retry/lock code | `run_mutation` | Already proven with barrier tests (Phase 2) |
| Quote freshness | A trade-specific age check | `CacheSnapshot.status` / `quote_status` | One predicate for REST, SSE, snapshots, execution |
| Quote JSON | A new serializer | `quote_fields(snap, ticker)` | The 11 shared fields; position `quote` object is this |
| Request validation and 422 text | Manual checks | Pydantic strict model + existing `install_error_handlers` | Verified output below; leaks nothing |
| Float sums | `sum()` | `math.fsum` | PLAN "stable summation" |
| Upsert of a position | SELECT then INSERT/UPDATE branches | `INSERT ... ON CONFLICT (user_id, ticker) DO UPDATE` (SQLite 3.53.1) | One statement; the CHECKs (`quantity > 0`, `avg_cost > 0`) stay as the last defense |
| Currency / quantity text | String slicing | `Intl.NumberFormat` | Already used in `lib/format.ts` |
| Staleness while disconnected | New timers | `clockStore` + `effectiveStatus` | Exists, tested, keeps ticking without SSE |

**Key insight:** every hard rule in this phase already has a single home (`run_mutation`, `quote_status`, `quote_fields`, `effectiveStatus`). The work is wiring, ordering and arithmetic discipline, not new machinery.

## Runtime State Inventory

Not a rename/refactor/migration phase. Omitted. (One related fact: the `finally` container on port 8000 still runs the 2026-11-30 Phase 1 image per STATE.md; rebuild before any container E2E or demo.)

## Common Pitfalls

### Pitfall 1: Raising on rejection loses the stored response
**What goes wrong:** `raise InsufficientCash` inside `mutate` rolls back the `operation_requests` insert too. A same-ID retry re-runs against changed state and may execute.
**How to avoid:** return `Rejected`, make all checks precede all writes, let `run_mutation` store and commit.
**Warning signs:** a rejection test that finds zero `operation_requests` rows.

### Pitfall 2: Check order drift
**What goes wrong:** quote check placed before ticker state turns `not_tracked` / non-held-sell `insufficient_shares` into `quote_unavailable`.
**How to avoid:** table-driven test over (ticker state x quote status x quantity) asserting the first failing step; includes the three consequences listed under Pattern 2.

### Pitfall 3: Double `state_version` bump on auto-add
**What goes wrong:** calling `add_to_watchlist` from `apply_trade` bumps twice; response and `GET` disagree with PLAN's example and with tab-sync expectations.
**How to avoid:** Pattern 5 refactor; assert `state_version` increases by exactly 1 for a buy that also adds a watch row.

### Pitfall 4: Sell all and residuals
**What goes wrong:** (a) an epsilon in the liquidation test deletes a positive residual (forbidden); (b) the UI sends the displayed, rounded quantity so the position is not closed exactly; (c) the table shows an 8-decimal rounding of a quantity that is `1e-9`.
**How to avoid:** server uses `==` only. The Sell all button posts `position.quantity` from the last REST response verbatim (`JSON.stringify` of a JS number is the shortest round-trip form and Python parses it back to the identical double [ASSUMED: standard IEEE 754 round-trip property of JS `Number#toString` and CPython `float()`, not run this session; add one vitest/pytest pair that round-trips `0.30000000000000004`]). Quantity display: up to 8 decimals, and `<0.00000001` for anything smaller but positive (PLAN 8).

### Pitfall 5: Quantity text parsing in the browser
**What goes wrong:** `Number("")` is 0, `Number("0x10")` is 16, `Number("1e5")` is 100000, `Number("Infinity")` is Infinity, so a naive parse accepts input the server will 422.
**How to avoid:** a pure `parseQuantity(text)` with a strict decimal regex, range `(0, 1e12]`, unit-tested; invalid input shows an inline message without a request.

### Pitfall 6: Held-but-unwatched quotes dropped on load
**What goes wrong:** `filterFrame(..., isDisplayed, ...)` discards frames for tickers not displayed. Until the portfolio response is applied, held-but-unwatched tickers are not "displayed", so the holding shows `Unavailable` and the total is blank for up to a refetch.
**How to avoid:** seed `quotesStore` from `positions[].quote` as part of applying the portfolio, and make `isDisplayed` read the held set from the portfolio store.

### Pitfall 7: Disabled-with-reason versus `not_tracked`
**What goes wrong:** PLAN 10 says missing quotes disable trading for "that symbol"; TRADE-03 says a rejection shows its specific reason. If the UI disables Buy for any typed ticker without a fresh quote, a user can never see `not_tracked`.
**How to avoid:** [ASSUMED design, confirm in UI-SPEC] disable (with `aria-disabled` plus a visible reason) only when the typed ticker is watched or held and its effective status is not `fresh`; an unknown typed ticker stays enabled and the server answers `not_tracked` (message: add it to the watchlist and wait for a quote). Sell all on a stale holding is disabled too.

### Pitfall 8: Unknown outcome after a network failure
**What goes wrong:** after the single same-ID retry also fails, the trade may or may not have committed. Telling the user "failed" invites a second click with a new ID and a double fill.
**How to avoid:** show "Trade status unknown. Check positions." and refetch portfolio; do not persist the ID across reload (PLAN 10). Reuse the one-retry helper (`twice` in `watchlist-sync.ts:217-228`); extract it to a shared module instead of copying.

### Pitfall 9: E2E quotes age out in 60 s
**What goes wrong:** the fixture `ScriptedSource` publishes only on demand (`tests/e2e_support/app.py`), and a quote is `fresh` only for 60 s of receipt age. A slow test then trades into `quote_stale`.
**How to avoid:** republish immediately before each trade; use `/api/__test__/clock` to advance past 60 s on purpose for staleness cases. The browser clock does not move with the server offset clock, which is why the worse-of rule shows stale from the server status.

### Pitfall 10: Header and trade panel overflow at 1024 x 768
**What goes wrong:** header already holds wordmark, Total, Cash and three status segments on one line; adding "$10,000.00" values and a Profit label can wrap. The Trade panel body is 82px (112px minus 28px title bar and 2px border) in `app/page.tsx` (`className="h-28 shrink-0"`).
**How to avoid:** run `/gsd-ui-phase 3` first; the Phase 1 spec reserved a 32px control height and one 24px message line for the trade bar. Put Sell all on each positions-table row rather than in the Trade panel. Profit needs a home (header or Positions panel summary line); Phase 4's P&L chart label comes later.

### Pitfall 11: Header accessible text
STATE.md blocker: header Total and Cash put `aria-label` on a generic span, which screen readers ignore (02-UI-REVIEW priority fix 3). Replace in place with real text (visible value plus `sr-only` state such as "not available while a holding has no fresh quote").

## Code Examples

### Strict trade request model (verified)
```python
# Source: run in this session (scratchpad probe1.py) against the repo's own install_error_handlers and Ticker
class TradeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    request_id: UUID
    ticker: Ticker
    side: Literal["buy", "sell"]
    quantity: Annotated[StrictFloat, Field(gt=0, le=1e12, allow_inf_nan=False)]
```
Observed results with `StrictFloat`: JSON `1` -> 200 as float `1.0`; `1.5` -> 200; `true`, `"1"`, `null` -> 422 `body.quantity: Input should be a valid number`; `0`, `-1` -> 422 `Input should be greater than 0`; `1e12` -> 200; `1e12+1` -> 422 `Input should be less than or equal to 1000000000000`; raw `NaN` -> 422 `Input should be a finite number`; raw `Infinity` and `1e999` -> 422; malformed JSON -> 422 `body.1: JSON decode error`; extra field -> 422 `body: Extra inputs are not permitted`; `"side": "hold"` -> 422 `body.side: Input should be 'buy' or 'sell'`. Every case is `{"detail": "<string>"}` with no echoed input. A subnormal `1e-320` passes the model and must be caught by the precision guard in `apply_trade`.

### `apply_trade` skeleton
```python
# Shape only; names are recommendations. Column names are from backend/app/db/schema.sql:16-38 (read this session).
@dataclass(frozen=True)
class Rejected:
    code: str      # not_tracked | insufficient_shares | quote_unavailable | quote_stale | insufficient_cash | invalid_quantity
    detail: str

def apply_trade(con, q: ExecutionQuote, ticker, side, quantity, request_id, action_id) -> Executed | Rejected:
    held = con.execute("SELECT quantity, avg_cost FROM positions WHERE user_id='default' AND ticker=?", (ticker,)).fetchone()
    watched = con.execute("SELECT 1 FROM watchlist WHERE user_id='default' AND ticker=?", (ticker,)).fetchone()
    if side == "buy" and not (watched or held):
        return Rejected("not_tracked", f"{ticker} is not on the watchlist; add it and wait for a quote")
    if side == "sell" and held is None:
        return Rejected("insufficient_shares", f"you hold no {ticker}")
    if q.status != "fresh":
        return Rejected("quote_unavailable" if q.status == "unavailable" else "quote_stale", ...)
    (cash,) = con.execute("SELECT cash_balance FROM users_profile WHERE user_id='default'").fetchone()
    ...   # Pattern 4 arithmetic, then writes in one block, then one RETURNING state_version bump
```
Trades row columns to fill: `id` (uuid4), `ticker`, `side`, `quantity`, `price`, `quoted_at`, `fetched_at` (both `iso_ms(...)` of the capture), `request_id`, `action_id` (`"trade"` for manual), `executed_at` (`iso_ms(q.now)`). `UNIQUE (user_id, request_id, action_id)` is the extra duplicate guard.

### Response body (PLAN 8, verbatim field list)
`{request_id, status: "executed", state_version, trade: {id, ticker, side, quantity, price, total, executed_at, quoted_at, fetched_at}, cash_balance, position: {ticker, quantity, avg_cost} | null, watchlist_added}`. After a full sell `position` is null.

### Existing wiring points the plans must touch
- `backend/app/main.py:54-57`: include the new router before `create_not_found_router()` (documented rule in `backend/CLAUDE.md`).
- `frontend/lib/watchlist-sync.ts:22`: `const HELD: ReadonlySet<string> = new Set()` is the Phase 2 placeholder to replace.
- `frontend/lib/stream-client.ts:57-67`: add the portfolio restart and refetch next to `restartWatchlist()` / `onStateVersion`.
- `frontend/app/page.tsx`: `Placeholder` for `trade` and `positions` are replaced; `Heatmap`, `P&L`, `Trades` stay placeholders.
- `frontend/components/Header.tsx:26-35`: `Slot` and the `--` values.

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `isolation_level` / implicit transactions | `autocommit=True` + manual `BEGIN IMMEDIATE` | Python 3.12 | Already in `db/core.py:24-29`; keep |
| Hand-rolled SSE | native `fastapi.sse` | FastAPI 0.135 | Already done in Phase 1; no change |
| React context for quotes | external store + `useSyncExternalStore` | repo decision | Portfolio store follows it |

**Deprecated/outdated:** none relevant to this phase.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | Precision rejection uses a new code `invalid_quantity` with a 400, since PLAN lists "Error codes include ..." without a precision code | Pattern 2 / skeleton | Low: rename; chat (Phase 5) must list the same code |
| A2 | Rejection `detail` texts are authored by us and shown verbatim by the frontend; REST 400 body is exactly `{"detail": text}` (no extra `code` field) | Pattern 1 | Low-Medium: if the user wants a machine code in REST, PLAN's "every API error is {detail}" would need amending |
| A3 | `unrealized_pnl = market_value - quantity * avg_cost` | Pattern 6 | Low: any equivalent formula, but backend and frontend must match |
| A4 | Disable Buy/Sell only for watched-or-held tickers whose effective status is not fresh; untracked typed tickers stay enabled so `not_tracked` is reachable | Pitfall 7 | Medium: a UI-SPEC choice; the user should confirm because PLAN 10 reads "missing quotes ... disable trading for that symbol" |
| A5 | Profit label location (header vs Positions panel summary) and the Sell all control living on each positions row | Pitfall 10 | Medium: layout decision for `/gsd-ui-phase 3` |
| A6 | Trade validation errors use the existing 422 text format and do not need a trade-specific mapping | Code Examples | Low (verified for the model, not yet for the full route) |
| A7 | `JSON.stringify(number)` -> JSON -> Python float round-trips to the identical double | Pitfall 4 | Low; cover with a test |
| A8 | Playwright `channel: "chrome"` is installed on this machine (used by earlier phases per `test/playwright.config.ts`; not probed this session) | Validation | Low |
| A9 | Adding the portfolio refetch to `onStateVersion` and restart now (instead of waiting for UI-03 in Phase 6) is wanted | Pattern 7 | Low: it is a few lines and avoids a stale portfolio after a watchlist/restart event; Phase 6 still owns the cross-tab proof |

## Open Questions (RESOLVED)

1. **Where does Profit appear?**
   - Known: Success Criterion 1 requires profit to update live; PLAN 10 lists header as total value, connection, feed, cash; the P&L chart "profit label" is Phase 4.
   - Unclear: header (width risk at 1024) versus a summary line in the Positions panel.
   - Recommendation: decide in `/gsd-ui-phase 3`; default to a Positions panel summary line (Total, Cash, Profit) plus header Total and Cash.
   - RESOLVED: Profit sits in the Positions title bar, not the header; the header keeps Total and Cash (03-UI-SPEC.md "Decisions to confirm" 2, confirmed by the user on 2026-12-02; built in 03-05, header values in 03-04).
2. **Do chat-only error codes (A1) need user sign-off?** Recommendation: proceed with `invalid_quantity`, list it in the Phase 5 context.
   - RESOLVED: `invalid_quantity` is the precision rejection code, with the UI-SPEC 400 detail text (03-UI-SPEC.md "Decisions to confirm" 5, confirmed by the user on 2026-12-02; built in 03-02, and Phase 5 chat lists the same code).
3. **Should the trade bar prefill the ticker when a position row or watchlist row is selected?** Not required by PLAN; discretionary, keep it out unless the UI-SPEC wants it.
   - RESOLVED: no prefill, and Enter does not submit the trade bar (03-UI-SPEC.md "Decisions to confirm" 6, confirmed by the user on 2026-12-02; 03-01 builds the panel without a form, and no plan adds a prefill).

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Python / uv | backend tests | yes | 3.13.18 / 0.13.8 | -- |
| SQLite | upsert, RETURNING | yes | 3.53.1 | -- |
| Node / npm | frontend build, vitest | yes | 24.21.0 | -- |
| Docker | container E2E, smoke | yes | 29.9.3 (daemon not probed) | local E2E via `test/run-local.sh` (port 8010) and `E2E_FIXTURE=1` (port 8011) |
| Chrome for Playwright | E2E | not probed | -- | prior phases ran it; probe at plan time |

**Missing dependencies with no fallback:** none found.
**Note:** the container on port 8000 is the Phase 1 image; rebuild before container E2E.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | pytest 9.2.0 (`asyncio_mode = "auto"`); Vitest 5.1.2; Playwright 1.65.1 |
| Config file | `backend/pyproject.toml`, `frontend/vitest.config.ts`, `test/playwright.config.ts` |
| Quick run command | `cd backend && uv run pytest tests/portfolio tests/api/test_trade.py -q` and `cd frontend && npx vitest run lib/valuation.test.ts` |
| Full suite command | `cd backend && uv run pytest -q` (393 pass today, 7 s); `cd frontend && npx vitest run` (241 pass); `bash test/run-local.sh` / `E2E_FIXTURE=1 bash test/run-local.sh` |

Existing helpers to reuse: `tests.client.local_client(app)` (Host `localhost`), `tests.manual_clock.ManualClock`, `tests.api.test_watchlist.make_app / SilentSource / PublishOnceSource`, the `TRIGGER` pattern in `tests/api/test_watchlist_mutations.py` for injected failures.

### Phase Requirements -> Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| TRADE-01 | Fractional buy fills at the captured price; weighted avg cost; cash and version change | backend unit + API | `uv run pytest tests/portfolio/test_trading.py tests/api/test_trade.py -q` | No, Wave 0 |
| TRADE-02 | Partial sell keeps residual; exact sell deletes row; avg_cost unchanged | backend unit | same | No, Wave 0 |
| TRADE-03 | Every row of the check-order table; rejection changes nothing and replays | backend unit + API | same | No, Wave 0 |
| TRADE-04 | Buy of held-unwatched adds watch row once, `watchlist_added: true`, version +1 | backend unit | same | No, Wave 0 |
| PORT-01 / PORT-02 | Valuation rules, null propagation, aggregate status; GET shape | backend unit + vitest | `uv run pytest tests/portfolio/test_valuation.py -q`; `npx vitest run lib/valuation.test.ts` | No, Wave 0 |
| PLAT-04 | Trade 422 cases, 400 JSON detail, 409 reuse, 503 lock, unknown paths | API | `uv run pytest tests/api/test_trade.py -q` | No, Wave 0 |
| WATCH-03 / WATCH-06 | Held ticker keeps streaming after removal; selection fallback function | backend API + vitest + E2E | `npx vitest run lib/watchlist-state.test.ts` | Extend existing |
| UI-05 | Stale / unavailable holding labeled, total blank, trade disabled, also offline | vitest + Playwright fixture | `E2E_FIXTURE=1 bash test/run-local.sh trade.fixture.spec.ts` | No, Wave 0 |
| Atomicity (cheap early check; full proof is TRADE-05, Phase 6) | Trigger-injected failure leaves cash, positions, trades, watchlist, version, operation row unchanged | backend | `uv run pytest tests/portfolio/test_trading.py -q -k rollback` | No, Wave 0 |

### Sampling Rate
- **Per task commit:** the quick commands above (seconds).
- **Per wave merge:** full backend and frontend suites.
- **Phase gate:** both suites green, `next build` and `npm run typecheck` pass, the fake-server and fixture Playwright specs for trading pass, and one container run on a rebuilt image (report what was run).

### Wave 0 Gaps
- [ ] `backend/tests/portfolio/test_trading.py`, `test_valuation.py`, `backend/tests/api/test_trade.py`, `test_portfolio.py`
- [ ] `frontend/lib/valuation.test.ts`, `trade.test.ts`, `portfolio-sync.test.ts`; extend `watchlist-state.test.ts` for held-aware selection
- [ ] `test/tests/trade.spec.ts` (extend `fake-server.ts` for `**/api/portfolio**`) and `trade.fixture.spec.ts` (real backend; republish quotes before each trade)
- [ ] A shared fixture table (JSON) of valuation cases asserted by both pytest and vitest

Key behaviours that need explicit cases: sell non-held with stale quote -> `insufficient_shares`; held stale + oversize -> `quote_stale`; buy exact cash (allowed, cash becomes 0); buy one ulp over (rejected); `0.1 + 0.2` then sell `0.1` keeps the residual; `1e-320` buy rejected as precision; `1` vs `1.0` same ID replays (not 409); different quantity same ID is 409; replay after state changed returns the original body; a valuation with one unavailable holding yields null totals and keeps the row.

## Security Domain

### Applicable ASVS Categories (level 1, config `security_enforcement: true`)

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | no (single-user, loopback, by design) | -- |
| V3 Session Management | no | -- |
| V4 Access Control | yes (local-only) | `LocalOnly` middleware already rejects foreign Host (400) and foreign Origin on POST/DELETE (403); the new POST inherits it, add one test |
| V5 Input Validation | yes | Strict Pydantic model: no extra fields, `StrictFloat` quantity in `(0, 1e12]`, finite, side literal, normalized ticker, UUID request id |
| V6 Cryptography | no | `hashlib.sha256` for payload hash already exists |
| V7 Error handling | yes | Fixed `{"detail"}` bodies; 500 leaks nothing; rejection text never echoes raw input |
| V11 Business logic | yes | `BEGIN IMMEDIATE` and in-tx balance reads; request identity; no tolerance that grants buying power |

### Known Threat Patterns

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Cross-site POST driving trades from another origin | Tampering / Elevation | `LocalOnly` Origin check (exists) |
| Replay or double-click double fill | Tampering | Request id identity + stored response + `UNIQUE (user_id, request_id, action_id)` |
| Overspend by concurrent requests | Tampering | Read cash inside `BEGIN IMMEDIATE` (proof is Phase 6) |
| NaN/Infinity/overflow/subnormal quantities poisoning balances | Tampering | Model bounds, `isfinite` checks, unchanged-value rejection |
| Stale or future-dated quote used for a fill | Tampering | Single freshness predicate on one capture; cache already rejects future quotes beyond 5 s |
| Leaking internals in errors | Information disclosure | Existing handlers (no input echo, fixed 500) |

## Sources

### Primary (HIGH confidence)
- Repo files read this session: `backend/app/db/{mutations,core}.py`, `backend/app/db/schema.sql`, `backend/app/api/{watchlist,errors,fields}.py`, `backend/app/main.py`, `backend/app/market/{service,cache,freshness,quotes,clock,models,interface}.py`, `backend/tests/{conftest,client,manual_clock}.py`, `backend/tests/e2e_support/app.py`, `backend/CLAUDE.md`, and the frontend files `app/page.tsx`, `lib/{market-store,watchlist-sync,watchlist-state,series,frame,stream-client,types,quote-status,live-quote,format,age}.ts`, `components/{Header,WatchlistPanel,WatchlistRow,ChartPanel,ChartHeader,AddForm,Panel,QuoteState,status-words}.tsx`, `test/tests/fake-server.ts`, `test/tests/degraded.fixture.spec.ts`, `test/playwright.config.ts`
- `planning/PLAN.md` sections 6-10, 12 (project instructions in context); `.planning/{REQUIREMENTS,ROADMAP,STATE}.md`; `.planning/research/ARCHITECTURE.md` (Patterns 2, 3, 6; ambiguities B2, B8, B11); Phase 1 `01-UI-SPEC.md` (header, Trade panel and table budgets)
- Local probes (scratchpad `probe1.py`, `probe2.py`): Pydantic strict-quantity behaviour through the repo's error handlers; float edge cases; SQLite REAL round-trip; baseline test runs

### Secondary (MEDIUM confidence)
- `.planning/research/SUMMARY.md` slice descriptions (design intent, not code)

### Tertiary (LOW confidence)
- none

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH, nothing new is added and every component was read
- Architecture: HIGH for the backend (proven pattern in the repo), MEDIUM for the frontend store split and layout (design judgment pending the UI contract)
- Pitfalls: HIGH for arithmetic and ordering (reproduced), MEDIUM for UI budget issues (not measured in a browser this session)

**Research date:** 2026-12-01
**Valid until:** 2026-12-31 (stable; invalidated only by PLAN.md edits or changes to `run_mutation` / `MarketData`)
