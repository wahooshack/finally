# Backend — Developer Guide

## Project Setup

```bash
cd backend
uv sync   # Install all dependencies including test/lint tools
```

## Market Data API

The market data subsystem lives in `app/market/`. Use these imports:

```python
from app.market import PriceCache, PriceUpdate, MarketDataSource, create_market_data_source
```

### Core Types

- **`PriceUpdate`** — Immutable dataclass: `ticker`, `price`, `previous_price`, `quoted_at` (source time), `fetched_at` (receipt time on the cache clock), plus properties `timestamp` (alias of `quoted_at`), `change`, `change_percent` (previous-tick, percentage points), `direction` ("up"/"down"/"flat"). Nothing is rounded. Serialization lives in `quotes.py`, not on the model.

- **`PriceCache(clock=system_clock)`** — Thread-safe in-memory store; the clock stamps `fetched_at` and times every freshness decision. One cache is one session (`session_id`, a uuid4). Key methods:
  - `update(ticker, price, quoted_at=None) -> PriceUpdate | None` — `quoted_at` defaults to the clock. Returns None (nothing changes) for an invalid price, a non-finite or more than 5 s future `quoted_at`, or a quote older than the held one. Same `quoted_at` is accepted; with the same price only `fetched_at` moves
  - `get(ticker) -> PriceUpdate | None`
  - `get_price(ticker) -> float | None`
  - `get_all() -> dict[str, PriceUpdate]`
  - `baseline(ticker) -> float | None` — first valid price this session; kept by `remove()`
  - `snapshot() -> CacheSnapshot` — immutable view (`now`, `version`, `session_id`, `quotes`, `baselines`, `status(ticker)`); use one per SSE frame or response
  - `now()` — the cache clock
  - `remove(ticker)`
  - `version` property — monotonic counter, increments on every update (for SSE change detection)

- **`freshness.py`** — `quote_status(update, now)` is the only place quote ages are compared: `fresh` up to 60 s since receipt and 24 h since source time (inclusive), then `stale`; no quote is `unavailable`. Also `is_valid_quote` and the limits.

- **`quotes.py`** — `quote_fields(snapshot, ticker)` (the 11 shared REST/SSE fields) and `sse_entry` (adds `ticker` and numeric `timestamp`).

- **`MarketDataSource`** — Abstract interface implemented by `SimulatorDataSource` and `MassiveDataSource`. Lifecycle: `start(tickers)` -> `add_ticker()` / `remove_ticker()` -> `stop()`; `add_ticker` is also allowed before `start()`. Two status fields:
  - `market_mode` (class attribute): `"simulator"` or `"massive"`.
  - `feed_status` (abstract property): `starting` before the first success, `healthy` after a good step or poll (a poll with no tickers is healthy and calls nothing), `degraded` after a failed one, healthy again after the next success. The Massive 403 that switches to end-of-day mode is not a failure by itself.

- **`MarketData(cache, source, read_tracked)`** (`service.py`) — The one object routes and the stream use. `read_tracked` is an async no-argument function returning the watchlist and position tickers; `start()` awaits it and starts the source with them, so held tickers are tracked. Properties `session_id`, `market_mode`, `feed_status`; `snapshot()`, `tickers(snap)` (source tickers united with quoted ones), `statuses(snap)`, `sse_payload(snap)`. It reads memory only and holds no clock; the reconcile loop, nudge and quote capture are later phases.

### App and routes

`create_app(*, db_path, clock, source_factory)` (`main.py`) builds one `PriceCache(clock)`, wraps the source from `source_factory(cache)` in `MarketData`, starts and stops it in the lifespan after `init_db`, and mounts the static page last.

- `GET /api/health` — exactly `status`, `market_mode`, `feed_status`, `session_id`; reads memory only, so it answers while a write transaction is held.
- `GET /api/watchlist` — `state_version`, `feed_status` and items in `(added_at, ticker)` order, each with `ticker`, `added_at` and the 11 shared quote fields (null before a quote).

- **`create_market_data_source(cache)`** — Factory. Returns `MassiveDataSource` if `MASSIVE_API_KEY` is set, otherwise `SimulatorDataSource`.

### SSE Streaming

```python
from app.market import create_stream_router

router = create_stream_router(price_cache)  # Returns FastAPI APIRouter
# Endpoint: GET /api/stream/prices (text/event-stream)
```

### Seed Data

Default tickers: AAPL, GOOGL, MSFT, AMZN, TSLA, NVDA, META, JPM, V, NFLX. Seed prices and per-ticker volatility/drift params are in `app/market/seed_prices.py`.

## Running Tests

```bash
uv run pytest -v              # All tests
uv run pytest --cov=app       # With coverage
uv run ruff check app/ tests/ # Lint
```

## Demo

```bash
uv run market_data_demo.py   # Live terminal dashboard with simulated prices
```
