# Phase 2: Interactive Terminal - Pattern Map

**Mapped:** 2026-11-30
**Files analyzed:** 22 new/modified
**Analogs found:** 19 / 22 (all analog paths verified git-tracked via `git ls-files`)

Note: File list is taken from 02-RESEARCH.md "Recommended Project Structure" (lines 134-164). RESEARCH.md was read through line 493; the Code Examples tail was not needed.

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match |
|---|---|---|---|---|
| `backend/app/db/mutations.py` (new) | service | CRUD / transactional | `backend/app/db/core.py` (`init_db`, `read_watchlist`) | role-match |
| `backend/app/api/watchlist.py` (mod: POST, DELETE) | route | request-response | same file (GET) + `backend/app/api/health.py` | exact |
| `backend/app/api/local_only.py` (new) | middleware | request-response | `backend/app/api/errors.py` (`error_response`) | partial |
| `backend/app/api/errors.py` (mod: 503) | config/handler | request-response | same file `unexpected_error` | exact |
| `backend/app/db/core.py` (mod: `BUSY_TIMEOUT_S`) | utility | file-I/O | same file `connect` | exact |
| `backend/app/main.py` (mod: add_middleware) | config | wiring | same file | exact |
| `backend/app/market/service.py` (mod: reconcile/nudge/loop) | service | event-driven | same file; `backend/app/market/stream.py` (loop) | role-match |
| `backend/app/market/simulator.py` (mod: last-price memory) | service | transform | same file lines 120-150 | exact |
| `backend/tests/client.py` (new) | test util | - | `backend/tests/manual_clock.py` | role-match |
| `backend/tests/db/test_mutations.py` (new) | test | CRUD | `backend/tests/db/test_core.py` | exact |
| `backend/tests/api/test_watchlist_mutations.py`, `test_local_only.py` (new) | test | request-response | `backend/tests/api/test_watchlist.py` | exact |
| `backend/tests/market/test_service_reconcile.py` (new) | test | event-driven | `backend/tests/market/test_stream.py` | role-match |
| `backend/tests/e2e_support/app.py` (new) | test fixture | request-response | `SilentSource` in `backend/tests/api/test_watchlist.py:19-57` | role-match |
| `frontend/lib/series.ts` (+ test) | utility/store | streaming | `frontend/lib/market-store.ts` | role-match |
| `frontend/lib/watchlist-sync.ts` (new) | store/service | request-response | `frontend/components/WatchlistPanel.tsx` load loop + `market-store.ts` | role-match |
| `frontend/lib/watchlist-state.ts`, `restart.ts` (+ tests) | utility (pure) | transform | `frontend/lib/flash.ts` + `flash.test.ts` | exact |
| `frontend/lib/stream-client.ts` (mod) | service | streaming | same file | exact |
| `frontend/lib/chart-theme.ts` (new) | utility | transform | none | no analog |
| `frontend/components/AddForm.tsx`, `RestartStrip.tsx` (new) | component | request-response | `frontend/components/Banner.tsx`, `Panel.tsx` | role-match |
| `frontend/components/WatchlistRow.tsx` (mod), `Sparkline.tsx`, `ChartPanel.tsx` (new) | component | streaming | `frontend/components/WatchlistRow.tsx` | exact / role |
| `frontend/app/globals.css` (mod: `@theme static`) | config | - | same file | exact |
| `test/tests/*.fixture.spec.ts`, `playwright.config.ts` (mod) | e2e test | - | `test/tests/fake-stream.ts`, `rows.spec.ts` | exact |

## Pattern Assignments

### `backend/app/db/mutations.py` (service, transactional CRUD)

**Analog:** `backend/app/db/core.py`

**Imports / connection** (core.py:3-28):
```python
from __future__ import annotations
import sqlite3
from pathlib import Path
from app.market.clock import iso_from_ms

def connect(path: Path) -> sqlite3.Connection:
    con = sqlite3.connect(path, timeout=5, autocommit=True)   # change 5 -> BUSY_TIMEOUT_S
    con.execute("PRAGMA foreign_keys = ON")
    con.execute("PRAGMA synchronous = NORMAL")
    return con
```
**Transaction pattern** (core.py:34-50): one connection per operation, `BEGIN IMMEDIATE` ... `COMMIT`, `finally: con.close()`. `run_mutation` in RESEARCH Q2 (lines 244-268) extends exactly this; copy it verbatim. Add `ms_from_iso` beside `iso_from_ms` in `app/market/clock.py` for the `max(clock_ms, latest_added_ms + 1)` guard. State bump: `UPDATE users_profile SET state_version = state_version + 1 WHERE user_id = 'default' RETURNING state_version`. Always use the `user_id = 'default'` literal as in core.py:62.

### `backend/app/api/watchlist.py` (route)

**Analog:** same file (lines 14-29): factory `create_watchlist_router(market, db_path)` with `APIRouter(prefix="/api", tags=["watchlist"])`. Add `async def` POST/DELETE inside it: Pydantic body `model_config = ConfigDict(extra="forbid")`, ticker normalised (upper, `^[A-Z.]{1,10}$`), `request_id` canonicalised via `str(UUID(v))`; `status, body = await asyncio.to_thread(run_mutation, db_path, ...)`, then `market.nudge()` on the loop thread, return `JSONResponse(body, status_code=status)`. DELETE takes `request_id` as a required query param. Existing GET stays `def`.

### `backend/app/api/local_only.py` (middleware, pure ASGI)

**Analog:** `backend/app/api/errors.py:13-14` for `error_response`:
```python
def error_response(status: int, detail: str, headers: dict | None = None) -> JSONResponse:
    return JSONResponse({"detail": detail}, status_code=status, headers=headers)
```
Use RESEARCH Q3 lines 298-314 verbatim (pure ASGI, never `BaseHTTPMiddleware`). Install in `main.py` after `install_error_handlers(app)` (main.py:51) with `app.add_middleware(LocalOnly)`.

### `backend/app/api/errors.py` (503 mapping)

**Analog:** `install_error_handlers` (errors.py:23-36). Add beside `unexpected_error`:
```python
@app.exception_handler(sqlite3.OperationalError)
async def busy_error(_: Request, exc: sqlite3.OperationalError) -> JSONResponse:
    if exc.sqlite_errorname == "SQLITE_BUSY":
        return error_response(503, "database busy, retry with the same request id")
    return error_response(500, "internal server error")
```
Details are plain strings, never echo input (see `validation_detail`, errors.py:17-20).

### `backend/app/market/service.py` (reconcile, nudge, loop)

**Analog:** same file. Constructor (service.py:20-28) takes `read_tracked`; `start()` (42-44) calls `source.start(sorted(await self._read_tracked()))`; `feed_status` (38-40) returns `self._source.feed_status`. Add `reconcile_every=5.0` ctor arg, `_wake = asyncio.Event()`, `_reconcile_failed`, and change `feed_status` to `"degraded" if self._reconcile_failed else self._source.feed_status`. Loop shape and per-ticker try/except: RESEARCH Q4 lines 331-336. Use `get_tickers()` (interface) as `have`. Cancel the loop task in `stop()`. For loop-with-injected-cadence style see `price_events(..., tick, status_every, mono)` in `backend/app/market/stream.py`.

### `backend/app/market/simulator.py` (WR-04)

**Analog:** same file: `remove_ticker` at line 127, `_add_ticker_internal` at line 146 (reseeds from `SEED_PRICES.get(ticker, random.uniform(50.0, 300.0))`). Apply the 4-line `_last` fix from RESEARCH Q1 lines 187-196. Test in `tests/market/test_simulator.py` and `test_simulator_source.py` (existing files, extend them).

### `backend/tests/client.py` and test call-site updates

**Analog:** `backend/tests/manual_clock.py` (small shared helper). Content: `def local_client(app): return TestClient(app, base_url="http://localhost")`. Replace every `TestClient(app)` in `tests/test_main.py`, `tests/api/test_health.py`, `test_watchlist.py:67` (`with TestClient(make_app(...)) as client`), `test_errors.py`, `test_stream_route.py` in the same commit as the middleware.

### `backend/tests/api/test_watchlist_mutations.py`, `test_local_only.py`, `tests/db/test_mutations.py`

**Analog:** `backend/tests/api/test_watchlist.py`. Reuse its helpers (lines 19-63): `SilentSource`, `PublishOnceSource`, `make_app(tmp_path, source_factory, clock=None)` using `ManualClock()` and `db_path=tmp_path / "f.db"`. Held-ticker tests insert via `connect(path)` as in the existing `test_held_unwatched_ticker_is_tracked_but_not_listed`. For DB-level barrier tests follow `tests/db/test_core.py` and monkeypatch `core.BUSY_TIMEOUT_S` to 0.05 (RESEARCH Q2 lines 284).

### `backend/tests/e2e_support/app.py`

**Analog:** `SilentSource` (test_watchlist.py:19-44): subclass `MarketDataSource`, implement `market_mode`, `feed_status`, `start/stop/add_ticker/remove_ticker/get_tickers`. Add `set_quote` (calls `cache.update`) and a `fail_subscriptions` flag. Wire through `create_app(db_path=..., clock=OffsetClock, source_factory=...)` (main.py:23-28). Use an offset clock, not `ManualClock` (RESEARCH Q5 line 345).

### `frontend/lib/series.ts`, `watchlist-sync.ts`, `restart.ts`, `watchlist-state.ts`

**Store analog:** `frontend/lib/market-store.ts` lines 5-26 (`createStore`) and 29-43 (`useStores`, `useStore`). Module-level stores, no state library, no React inside pure modules:
```ts
export const tickersStore = createStore<string[]>([]);
export function seedQuotes(current: QuoteFrame, items: WatchlistItem[]): QuoteFrame { ... }  // pure, ??= so stream wins
```
**Pure-logic analog:** `frontend/lib/flash.ts` with sibling `flash.test.ts` (vitest `describe/it/expect`, one behavior per `it`, `include: ["lib/**/*.test.ts"]`). Mirror its test style for `appendPoint`, `decideRestart`, `outcomeMessage`, version/generation guards, `keepBuffer(ticker, watched, held)`, `formatChange` (put `formatChange` in `lib/format.ts` next to `format.test.ts`).

**Fetch/retry loop analog:** `WatchlistPanel.tsx:19-48` (load with `cancelled` flag, `RETRY_MS = 3000`, `!response.ok` throws, on success `quotesStore.set(seedQuotes(...))`, `tickersStore.set(listed)`). Move this into `watchlist-sync.ts` as `startWatchlist()` returning cleanup; add the generation integer captured at issue time and discarded if changed.

### `frontend/lib/stream-client.ts` (mod)

**Analog:** same file lines 20-55. Pitfall at line 30: `es.onopen` does `feedStore.set(null)`, so keep the applied `session_id` in a module variable in `restart.ts`. Edit the `feed_status` listener (lines 39-41) to call `decideRestart` then `onRestart()`; wrap `es.onmessage` (line 38) with `filterFrame(frame, displayed, appliedSession)` and append to series buffers there.

### Components

**`WatchlistRow.tsx` (mod) analog:** itself. Imperative DOM write per tick (`usePriceCell`, lines 46-73) and `useStores([quotesStore, clockStore], () => primitive)` (78-81). Keep `data-testid` convention (`watchlist-row-${ticker}`, `price-${ticker}`). Row is `h-12` with two `h-5` lines; Remove X and Sparkline overlay absolutely on the existing `relative` `<li>`; set `data-point-count` imperatively.
**`Sparkline.tsx` / `ChartPanel.tsx`:** no chart analog. Follow the lifecycle of `usePriceCell`: create in `useEffect`, subscribe, symmetric cleanup (`chart.remove()`), per RESEARCH Q6.
**`AddForm.tsx`, `RestartStrip.tsx`:** wrap in `Panel.tsx` / pattern after `Banner.tsx` (read before implementing; not read in this pass). Use Tailwind token classes (`text-muted`, `bg-raised`, `text-accent`) as in the row.

### `frontend/app/globals.css`

Analog: same file (`--color-submit` at line 18 inside `@theme`). Move every token JS reads, plus new `--color-chart-fill-top` / `-bottom` (comma-syntax `rgba(32, 157, 215, 0.28)`), into `@theme static { ... }`.

### E2E

**Analog:** `test/tests/fake-stream.ts` (route fakes; branch on `route.request().method()`), `test/tests/rows.spec.ts`, `test/tests/resilience.spec.ts` (`docker stop/start` pattern, skipped when `E2E_LOCAL=1`). `test/playwright.config.ts:16` runs `uv run uvicorn app.main:app --port 8010` locally; add an `E2E_APP` switch and `testIgnore` for `*.fixture.spec.ts`.

## Shared Patterns

### Error shape
**Source:** `backend/app/api/errors.py:13-14`. Apply to all new routes, middleware, 503 handler: `{"detail": "<string>"}`, no echoed input. New routers must be included before `create_not_found_router()` (main.py:53-55).

### One connection per operation, no provider calls in transactions
**Source:** `backend/app/db/core.py:23-28, 34-50`. Sync DB functions called from `async def` routes via `asyncio.to_thread`, as in `main.py:33-37`.

### Injected clock / app factory
**Source:** `backend/app/main.py:23-28` (`create_app(*, db_path, clock, source_factory)`). All new time reads use the injected clock (`int(clock() * 1000)`, main.py:43).

### Frontend stores
**Source:** `frontend/lib/market-store.ts:12-43`. Fast data goes to stores and the DOM, not React state; pure modules contain no React/DOM so Vitest `environment: "node"` works.

## No Analog Found

| File | Role | Reason |
|---|---|---|
| `frontend/lib/chart-theme.ts` | utility | Nothing reads CSS custom properties yet; use RESEARCH Q6 (read once via `getComputedStyle`, tokens must be `@theme static`) |
| `frontend/components/Sparkline.tsx`, `ChartPanel.tsx` | component | No chart code exists; use RESEARCH Q6 (Lightweight Charts 5.3 `addSeries(AreaSeries/LineSeries)`) |
| Reconcile loop (`service.py`) | service | No periodic background loop in the app yet besides the stream generator; use RESEARCH Q4 |

## Metadata

**Analog search scope:** `backend/app`, `backend/tests`, `frontend/lib`, `frontend/components`, `test/`
**Files read:** watchlist.py, errors.py, core.py, service.py, main.py, test_watchlist.py (1-70), market-store.ts, stream-client.ts, WatchlistPanel.tsx, WatchlistRow.tsx, flash.test.ts, 02-RESEARCH.md (1-493)
**Not read:** 02-UI-SPEC.md, Banner.tsx, Panel.tsx, stream.py bodies, test_core.py, test/tests/*.ts (referenced by tracked path only)
**Extraction date:** 2026-11-30
