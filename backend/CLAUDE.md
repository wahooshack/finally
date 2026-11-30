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

- **`MarketDataSource`** — Abstract interface implemented by `SimulatorDataSource` and `MassiveDataSource`. Lifecycle: `start(tickers)` -> `add_ticker()` / `remove_ticker()` -> `stop()`.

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
