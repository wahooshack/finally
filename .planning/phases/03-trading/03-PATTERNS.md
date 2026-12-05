# Phase 3: Trading - Pattern Map

**Mapped:** 2026-12-02
**Files analyzed:** 22 new/modified
**Analogs found:** 20 / 22 (all analog paths verified git-tracked via `git ls-files`)

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match |
|---|---|---|---|---|
| `backend/app/api/portfolio.py` (new) | route | request-response + CRUD | `backend/app/api/watchlist.py` | exact |
| `backend/app/portfolio/trading.py` (new) | service | CRUD (in-tx) | `backend/app/db/mutations.py` (`add_to_watchlist`) | role-match |
| `backend/app/portfolio/valuation.py` (new) | utility (pure) | transform | `backend/app/market/quotes.py` (`quote_fields`) | role-match |
| `backend/app/portfolio/reads.py` (new) | service | CRUD read | `backend/app/db/core.py` (`read_watchlist`) | exact |
| `backend/app/db/mutations.py` (mod: factor `insert_watch_row`) | service | CRUD | itself, lines 65-92 | exact |
| `backend/app/market/service.py` (mod: `capture_quote`) | service | request-response | `CacheSnapshot` in `backend/app/market/cache.py` 22-40 | role-match |
| `backend/app/main.py` (mod: include router) | config | - | lines 54-57 | exact |
| `backend/tests/portfolio/*`, `tests/api/test_trade.py`, `test_portfolio.py` | test | - | `tests/api/test_watchlist*.py`, `tests/client.py`, `ManualClock` | exact |
| `frontend/lib/portfolio-sync.ts` (new) | store | request-response | `frontend/lib/watchlist-sync.ts` | exact |
| `frontend/lib/watchlist-sync.ts` (mod: real HELD, `twice` extraction) | store | request-response | itself | exact |
| `frontend/lib/watchlist-state.ts` (mod: `resolveSelection` + held, `otherTabChange`) | utility (pure) | transform | itself, lines 74-77, 110-126 | exact |
| `frontend/lib/valuation.ts` (new) | utility (pure) | transform | `frontend/lib/quote-status.ts`, `live-quote.ts` | role-match |
| `frontend/lib/trade.ts` (new: `parseQuantity`, `tradeGate`, outcome messages) | utility (pure) | transform | `frontend/lib/watchlist-state.ts` (`outcomeMessage`, `messageLine`), `lib/ticker.ts` | exact |
| `frontend/lib/format.ts` (mod: formatUsd etc.) | utility | transform | itself | exact |
| `frontend/lib/market-store.ts` (mod: seed from positions) | store | transform | `seedQuotes` lines 70-77 | exact |
| `frontend/lib/stream-client.ts` (mod: restart/stateVersion hooks) | store | event-driven | existing `restartWatchlist` calls | exact |
| `frontend/components/TradePanel.tsx` (new) | component | request-response | `AddForm.tsx` + `MessageLine.tsx` | exact |
| `frontend/components/PositionsTable.tsx` (new) | component | streaming (store) | `WatchlistRow.tsx` / `WatchlistPanel.tsx` | role-match |
| `frontend/components/Header.tsx` (mod: `Slot`) | component | streaming | itself, lines 25-35 | exact |
| `frontend/app/page.tsx`, `globals.css` (mod) | config | - | existing | exact |
| `frontend/lib/*.test.ts` (valuation, trade, portfolio-sync) | test | - | `watchlist-state.test.ts`, `watchlist-sync.test.ts` | exact |
| `test/tests/trade.spec.ts`, `trade.fixture.spec.ts` | test | - | `test/tests/fake-server.ts`, `degraded.fixture.spec.ts` | exact |

## Pattern Assignments

### `backend/app/api/portfolio.py` (route, request-response)

**Analog:** `backend/app/api/watchlist.py`

**Imports/model** (lines 1-27): `from __future__ import annotations`, `asyncio`, `APIRouter`, `JSONResponse`, `BaseModel, ConfigDict`, `Ticker` from `app.api.fields`, `run_mutation`, `quote_fields`, `MarketData`.
```python
class AddTicker(BaseModel):
    model_config = ConfigDict(extra="forbid")
    request_id: UUID
    ticker: Ticker
```
Trade body adds (RESEARCH, verified): `side: Literal["buy","sell"]`, `quantity: Annotated[StrictFloat, Field(gt=0, le=1e12, allow_inf_nan=False)]`.

**Router factory** (lines 41-54): `create_portfolio_router(market, db_path)`, `APIRouter(prefix="/api", tags=[...])`; GET is a plain `def` that reads from the DB then `snap = market.snapshot()`.

**Mutation route** (lines 56-81) - copy exactly; route must be `async def` because `market.nudge()` is event-loop only:
```python
request_id = str(body.request_id)
now_ms = int(market.now() * 1000)
def mutate(con):
    ...
    return 200, {...}      # or return 400, {"detail": ...}
status, response = await asyncio.to_thread(
    run_mutation, db_path, request_id=request_id, operation="POST /api/watchlist",
    fields={"ticker": body.ticker}, mutate=mutate, now_ms=now_ms)
market.nudge()
return JSONResponse(response, status_code=status)
```
Business rejection = return `(400, {"detail": text})` from `mutate` (see remove route line 91-92 returning stored 404). Never raise. Include router in `main.py` before `create_not_found_router()` (lines 54-57).

### `backend/app/portfolio/trading.py` (service, in-tx CRUD)

**Analog:** `backend/app/db/mutations.py` `add_to_watchlist` / `remove_from_watchlist` (lines 65-106): takes `con: sqlite3.Connection`, raw SQL with `user_id = 'default'`, and bumps the version once with
```python
(version,) = con.execute(
    "UPDATE users_profile SET state_version = state_version + 1 "
    "WHERE user_id = 'default' RETURNING state_version").fetchone()
```
Factor the insert block (lines 80-87, the `max(now_ms, ms_from_iso(latest)+1)` rule) into `insert_watch_row(con, ticker, now_ms)` with no version bump; `add_to_watchlist` = insert + bump; `apply_trade` calls the insert only, then one bump. Time helpers: `iso_from_ms`, `ms_from_iso` from `app.market.clock`; use `iso_ms` for quote timestamps. Schema columns: `backend/app/db/schema.sql:16-38`. Check order, arithmetic and `Executed | Rejected` shape: 03-RESEARCH Patterns 1, 2, 4 and the `apply_trade` skeleton; reject strings exactly per UI-SPEC 400 table.

### `backend/app/market/service.py` (`capture_quote`)

**Analog:** `CacheSnapshot` (`backend/app/market/cache.py:22-40`): `snap.quote(t)`, `snap.status(t)`, `snap.now`. Use existing `self.snapshot()` and build the frozen `ExecutionQuote` from one snapshot (memory only, legal inside `BEGIN IMMEDIATE`).

### `backend/app/portfolio/reads.py` (service, read)

**Analog:** `backend/app/db/core.py` `read_watchlist` (lines 54-69): `connect(path)`, `BEGIN` deferred, read `state_version` and rows in one snapshot, `COMMIT`, `finally: con.close()`. Read cash, version and `positions ORDER BY ticker` the same way. Use `read_tracked_tickers` (84-94) as the UNION example.

### `backend/app/portfolio/valuation.py` (pure)

**Analog:** `backend/app/market/quotes.py` `quote_fields` (lines 11-27): pure function of `(snap, ticker)` returning a dict with null-before-quote handling. Each position's `quote` is `quote_fields(snap, ticker)` directly. Aggregation rules: RESEARCH Pattern 6 (`math.fsum`, `unrealized_pnl = market_value - quantity*avg_cost`).

### `frontend/lib/portfolio-sync.ts` (store, request-response)

**Analog:** `frontend/lib/watchlist-sync.ts` - copy the skeleton:
- `createStore` from `./market-store`; state with `version`, `stale`, `generation`, `loadFailed` (as `ListState`) and `reduceList`-style guard (`watchlist-state.ts:63-71`: discard wrong generation, discard `event.version < state.version`).
- `active` mount token, `retryTimer`, `RETRY_MS = 3000`, `ensureRetry()` (lines 18, 47-48, 74-79).
- `get()` (lines 95-143): capture `generation` before fetch, `if (mount !== active) return`, reduce, on success `clearTimeout(retryTimer)`, seed quotes, `pruneSeries(isDisplayed)`.
- `startPortfolio()` returns cleanup (149-164); `restartPortfolio()` (178-191); `onStateVersion` (194-197) with `shouldRefetch`.
- `refetch()` (167-170).
- Seeding: `quotesStore.set(seedQuotes(quotesStore.get(), items))` (line 128). Add `seedPositionQuotes` beside `seedQuotes` (`market-store.ts:70-77`) using the same `??=` rule: `seeded[p.ticker] ??= { ...p.quote, ticker: p.ticker, timestamp: null }`.
- One-retry helper `twice()` + `attempt()` (lines 209-228): extract to a shared module (e.g. `lib/request.ts`) rather than copying, per RESEARCH Pitfall 8. `crypto.randomUUID()` once per user action.
- Held set: replace `const HELD = new Set()` at `watchlist-sync.ts:22` and `isDisplayed` (65-68, `keepBuffer(ticker, watched, HELD)`) with the portfolio store's `new Set(positions.map(p => p.ticker))`.

### `frontend/lib/watchlist-state.ts` (modify)

`resolveSelection(selected, tickers)` lines 74-77 becomes `(selected, tickers, held: string[])`: keep while listed or held, else `tickers[0]`, else `held[0]`, else null. Callers: `watchlist-sync.ts:137`. `otherTabChange` (110-126): skip the "removed in another tab" message when `selected` is still held (add a `held` param). Existing `focusAfterRemoval` (83-94) is the model for the Positions row-removal focus target (final fallback is the trade ticker input).

### `frontend/lib/trade.ts` (pure)

**Analog:** `watchlist-state.ts` `outcomeMessage` (20-36) and `messageLine` (39-45) with the same `Message {text, tone, from}` and `Outcome` union (`answer | network`); extend tones with `success` and `pending`. Reuse `normalizeTicker`/`tickerError` from `lib/ticker.ts`. `tradeGate` takes the effective status from `statusOf` (`live-quote.ts:6-10`, `effectiveStatus` in `quote-status.ts`). Message copy is fixed by UI-SPEC "Trade outcomes" and "Copywriting Contract".

### `frontend/lib/valuation.ts` (pure)

**Analog:** `quote-status.ts` `effectiveStatus(status, quotedMs, fetchedMs, now)` for per-holding status; aggregate unavailable > stale > fresh; total and profit null unless all fresh. Share one JSON fixture table with pytest.

### `frontend/components/TradePanel.tsx` (component)

**Analog:** `frontend/components/AddForm.tsx`
- `"use client"`, `useState` for value/pending, `useStore(store, selector)` returning primitives.
- Input class string (lines 7-8) -> reuse with `h-8 w-[88px]`; `focus-inset`; `autoComplete="off" autoCapitalize="characters" spellCheck={false}`, `onChange` calls `clearMessage()` then `setValue(event.target.value.toUpperCase())`, `readOnly={pending}`.
- Button (line 60): `aria-disabled={pending}` with `bg-submit text-text` vs `bg-raised text-muted`; the handler must no-op when `aria-disabled` (never `disabled`). Use `type="button"`, no `<form>` (UI-SPEC: Enter does not submit); wrapper `role="group" aria-labelledby="panel-trade-title" aria-busy`.
- Message region: copy `MessageLine.tsx` (always-mounted `role="alert"` wrapper, `StatusShape` + `truncate` span with `title`), but 40px, `line-clamp-2`, `data-testid="trade-message"`, `data-tone`, tones success/pending/error/info; reads trade message, then portfolio `stale`, then paused reason (display rule in UI-SPEC).

### `frontend/components/PositionsTable.tsx` (component)

**Analog:** `WatchlistRow.tsx`
- Per-row subscription: `const stores = [quotesStore, clockStore]; const status = useStores(stores, () => statusOf(ticker));` (lines 44-47). Select primitives only.
- Imperative price cell: `usePriceCell(ticker)` ref pattern from `components/quote-cells.ts` (no full-table re-render per tick).
- Selected row: `data-selected` plus `data-[selected=true]:bg-raised data-[selected=true]:shadow-[inset_4px_0_0_var(--color-primary),...]` (line 56); ticker `<button className="row-select ...">` with `<span className="sr-only"> chart</span>` (lines 60-69); row `onClick={() => select(ticker)}`.
- Status sub-row: `QuoteState` and `StatusShape` (lines 94, 11).
- Panel chrome: `Panel.tsx`, `WatchlistPanel.tsx` (title-bar `actions` slot for Profit).

### `frontend/components/Header.tsx` (modify)

Replace `Slot` (lines 25-35, `aria-label` on a span) with a real-text value: visible `formatUsd(...)` or `--` (`aria-hidden`) plus `sr-only` span and `title`. Derive via `useStores([quotesStore, portfolioStore, clockStore], () => primitive string)` as `FeedSegment` does (lines 83-89). Keep `data-testid="header-total"` / `"header-cash"` and `text-sm font-semibold leading-[1.2]`.

### Tests

- Backend: `tests.client.local_client(app)` (bare `TestClient` gets 400 on Host), `tests.manual_clock.ManualClock`, `make_app / SilentSource / PublishOnceSource` from `tests/api/test_watchlist.py`, `TRIGGER` pattern from `tests/api/test_watchlist_mutations.py` for rollback injection.
- Frontend: vitest `environment: node`; mirror `watchlist-state.test.ts` (pure) and `watchlist-sync.test.ts` (store/generation guards).
- E2E: `test/tests/fake-server.ts` (add `**/api/portfolio**`), `degraded.fixture.spec.ts` for `E2E_FIXTURE=1` fixture (republish quotes just before each trade, 60 s freshness).

## Shared Patterns

### Write path (all mutating trade code)
**Source:** `backend/app/db/mutations.py:24-62` `run_mutation`. Identity check, `BEGIN IMMEDIATE`, `mutate(con)`, store response, commit. 409/503 come free. Never `await` or call providers inside `mutate`.

### Business rejection as value
**Source:** `watchlist.py:91-92` (`return 404, {"detail": ...}`); trades return `(400, {"detail": text})`. Errors are always `{"detail": "<string>"}` (`app/api/errors.py`).

### Quote status and serialization
**Source:** `CacheSnapshot.status` (`cache.py:38`) and `quote_fields` (`quotes.py:11`). One snapshot per response/capture; one predicate everywhere.

### Frontend external stores
**Source:** `market-store.ts:12-43` `createStore`, `useStore`, `useStores`; select primitives only (a fresh array/object per call loops).

### Version, generation and restart guards
**Source:** `watchlist-state.ts:63-71` `reduceList`, `watchlist-sync.ts:95-143, 178-197`. Wire `restartPortfolio()` and the portfolio refetch next to the watchlist ones in `stream-client.ts` (lines ~57-67).

### Focus and a11y
`focus-inset` class on all trade/positions controls; `aria-disabled` not `disabled`; shapes plus words alongside colour (`StatusShape`).

## No Analog Found

| File | Role | Reason |
|---|---|---|
| `apply_trade` arithmetic and precision guards | service | No float-balance code exists; use RESEARCH Pattern 4 and its verified numbers |
| Positions `<table>` with sticky header and colgroup | component | No existing table (watchlist is a `<ul>`); follow UI-SPEC column budget |

## Metadata

**Analog search scope:** `backend/app/{api,db,market}`, `frontend/{lib,components,app}`, `test/tests`
**Files read:** watchlist.py, mutations.py, core.py, quotes.py, cache.py (1-70), main.py (35-64), watchlist-sync.ts, watchlist-state.ts, market-store.ts, live-quote.ts, AddForm.tsx, MessageLine.tsx, Header.tsx, WatchlistRow.tsx
**Pattern extraction date:** 2026-12-02
