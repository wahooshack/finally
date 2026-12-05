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

- **`MarketData(cache, source, read_tracked)`** (`service.py`) — The one object routes and the stream use. `read_tracked` is an async no-argument function returning the watchlist and position tickers; `start()` awaits it and starts the source with them, so held tickers are tracked. Properties `session_id`, `market_mode`, `feed_status`; `snapshot()`, `tickers(snap)` (source tickers united with quoted ones), `statuses(snap)`, `sse_payload(snap)`, and `now()` (the cache clock, used for the server timestamps of mutations).
  - `capture_quote(ticker) -> ExecutionQuote` takes one cache snapshot and returns the immutable `ExecutionQuote` (`price`, `quoted_at`, `fetched_at`, `status`, `now`; price and times are None without a quote). It touches memory only, so it is legal inside a write transaction, and a trade reads its fill price from that one object and never from the cache again.
  - `nudge()` asks the reconcile loop for a pass now; call it on the event loop thread only (routes are `async def` for that reason). `start()` registers the tracked set, then starts the loop.
  - `reconcile()` makes the source track exactly the committed tracked set: additions first, then removals, each ascending; a failing ticker is logged, does not stop the rest, and is retried on the next pass (a nudge, or every 5 s). The loop survives a failing pass.
  - Degraded status: `feed_status` is `degraded` while the last pass could not read or apply the tracked set, otherwise the source's own value. A failed subscription never rolls back the committed watchlist change.
  - The simulator remembers the last price of a removed ticker, so a re-add resumes there and the session baseline in `PriceCache` is unchanged.

### App and routes

`create_app(*, db_path, clock, source_factory)` (`main.py`) builds one `PriceCache(clock)`, wraps the source from `source_factory(cache)` in `MarketData`, starts and stops it in the lifespan after `init_db`, and mounts the static page last.

- `GET /api/health` — exactly `status`, `market_mode`, `feed_status`, `session_id`; reads memory only, so it answers while a write transaction is held.
- `GET /api/watchlist` — `state_version`, `feed_status` and items in `(added_at, ticker)` order, each with `ticker`, `added_at` and the 11 shared quote fields (null before a quote).
- `POST /api/watchlist` `{request_id, ticker}` — 200 with `{request_id, ticker, status, state_version}`, status `added` or `unchanged` (an unchanged add keeps `added_at` and the version). The ticker is upper-cased and must match `(?=.*[A-Z])[A-Z.]{1,10}` (`TICKER` in `app/api/fields.py`: 1 to 10 letters or dots with at least one letter, so a dots-only ticker cannot become an undeletable URL segment); unknown fields are 422. Nothing waits on the provider: the route nudges the reconcile loop after the commit.
- `DELETE /api/watchlist/{ticker}?request_id=<uuid>` — 200 with status `removed`, or a stored 404 `{"detail": ...}` when absent. A held ticker keeps streaming: reconcile only drops tickers that are neither watched nor held.
- `POST /api/portfolio/trade` `{request_id, ticker, side, quantity}` — `side` is `buy` or `sell`; `quantity` is a `StrictFloat` in `(0, 1e12]` (booleans, numeric strings, NaN and infinities are 422), unknown fields are 422. The route captures the quote inside the `run_mutation` callback and calls `apply_trade`. 200 body keys: `request_id`, `status` (`executed`), `state_version`, `trade` (`id`, `ticker`, `side`, `quantity`, `price`, `total`, `executed_at`, `quoted_at`, `fetched_at`), `cash_balance`, `position` (`ticker`, `quantity`, `avg_cost`, or null after a full sell) and `watchlist_added`. A rejection is 400 `{"detail": "<text>"}`, stored and replayed like any response. Check order, first failure wins: ticker state, then quote freshness, then cash or shares, then precision. Texts and codes:
  - `not_tracked`: `{T} is not on the watchlist. Add it and wait for a quote.` (a buy of a ticker neither watched nor held)
  - `insufficient_shares`: `You hold no {T}. Choose a ticker you own.` (a sell with no position, checked before the quote)
  - `quote_unavailable`: `No quote for {T} yet. Wait for a price, then retry.`
  - `quote_stale`: `The {T} quote is stale. Wait for a fresh price, then retry.`
  - `insufficient_cash`: `Not enough cash to buy that much {T}. Buy fewer shares.`
  - `insufficient_shares`: `Not enough {T} to sell. Sell fewer or use Sell all.`
  - `invalid_quantity`: `Quantity too small to change the balance. Increase it.` (cash or quantity would not change, or a result is not finite)

  A sell of exactly the held quantity deletes the position (`position` null); any positive residual stays. `avg_cost` changes on buys only (weighted average). A buy of a held but unwatched ticker inserts the watchlist row in the same transaction with `insert_watch_row` and `watchlist_added` true, and `state_version` still rises once.
- `GET /api/portfolio` — `state_version`, `as_of` (the snapshot time, `iso_ms(snap.now)`), `cash_balance`, `total_value`, `profit`, `valuation_status` and `positions` sorted by ticker, each with `ticker`, `quantity`, `avg_cost`, `current_price`, `market_value`, `unrealized_pnl`, `pnl_percent` and the shared `quote` object. Cash and positions are read first, then one cache snapshot values them (`value_portfolio`). A held ticker with no quote keeps its row with the four derived values null; a stale quote keeps indicative values. `valuation_status` is the worst holding status (`unavailable`, then `stale`, else `fresh`; no holdings is `fresh`) and `total_value` and `profit` are null unless it is `fresh`.
- `GET /api/portfolio/history` - `{metric: "total_value", currency: "USD", initial_balance: 10000.0, points}`: snapshots with `recorded_at` within 24 h of the market clock, ordered by `(recorded_at, id)`, each with `id, recorded_at, session_id, market_mode, state_version, total_value, valuation_status` (`total_value` null for a gap).
- `GET /api/portfolio/trades` - `{state_version, trades}`: the latest 50 by `(executed_at, id)` descending, manual and chat, each with the trade response fields (`total = quantity * price`).

- `POST /api/chat` `{request_id, message}` - message trimmed, 1 to 4,000 code points, else 422. Runs `run_chat` (`app/chat/service.py`) in a shielded task, so a client disconnect never cancels it, and returns 200 with `{request_id, status, message, actions}` (PLAN 9). 409 `chat request still running` for a same-ID retry before the response is final, 409 `another chat request is running` for a new ID while one is active.
- `GET /api/chat` - `{chat_revision, messages}`: the latest 50 by `sequence`, oldest first, each with `id, sequence, request_id, role, content, status, actions, created_at`.

### Chat (`app/chat/`)

- `plan.py`: the structured output, a plain `anyOf` union with `extra="forbid"`; `parse_plan(raw)` applies the bounds (10 actions, ticker rule, quantity in (0, 1e12], 4,000-character message) and raises `InvalidPlanError`.
- `provider.py`: `propose(messages, held)`. `LLM_MOCK=true` applies the PLAN 9 mock rules; otherwise one `litellm.acompletion` call (imported lazily) to `openrouter/openai/gpt-oss-120b` on Cerebras with `max_tokens=4000`, `timeout=30`, `num_retries=0`.
- `context.py`: system prompt with the valued portfolio and watchlist statuses, at most 20 prior messages and 32,000 characters, dropping whole request pairs.
- `journal.py`: `open_request` (identity, then active-chat check, then the operation row and both messages), `write_plan`, `run_action` (the mutation and its recorded outcome in one transaction), `fail_remaining`, `finalize`, `mark_interrupted` (lifespan, before serving), `fail_request` (one request whose own journal write raised: failed, pending actions skipped, so chat is not blocked until a restart) and `read_messages`.
- `service.py`: `run_chat` orders it all; actions call `apply_trade`, `add_to_watchlist` and `remove_from_watchlist` with action IDs `a0`, `a1`, ...; `summary.py` builds the completion text from recorded outcomes only.

### Write path

`run_mutation(path, request_id=, operation=, fields=, mutate=, now_ms=)` in `app/db/mutations.py` is the only way a manual REST request changes the database; chat writes through `app/chat/journal.py` with the same rules. It opens one connection and one `BEGIN IMMEDIATE`, checks request identity first, runs `mutate(con)`, stores the response in `operation_requests` and commits, so the change and its stored response are one atomic step. No network, provider or subscription call happens inside it; routes call it through `asyncio.to_thread` and call `market.nudge()` afterwards.

- Same ID and same payload returns the stored status and body without running `mutate`; the payload hash covers the operation and the normalized business fields, never the ID. Same ID with another payload or endpoint is 409. A business rejection (the 404 above) is stored too and replays.
- Malformed requests are 422 before any row is written. An unexpected exception rolls everything back, so a same-ID retry is safe.
- A lock timeout (`BUSY_TIMEOUT_S`, 5 s, lowered by tests) is 503 `database busy, retry with the same request id` with no change.
- `add_to_watchlist` sets `added_at = max(now, latest + 1 ms)` so a frozen or stepped-back clock still keeps insertion order; it calls `insert_watch_row(con, ticker, now_ms)`, which only inserts the row (the same ordering guard) and leaves the `state_version` bump to its caller, so a trade that relists a ticker bumps the version once.
- `apply_trade(con, quote, ticker, side, quantity, request_id, action_id)` in `app/portfolio/trading.py` runs on the caller's connection inside its write transaction and returns `Executed` or `Rejected(code, detail)`; it never raises for a business case and writes nothing before every check has passed. `Executed.body(request_id)` is the 200 response. Manual trades use `action_id` `"trade"`; Phase 5 chat calls the same function with `a0`, `a1` and so on. Comparisons are exact, with no tolerance and no rounding.
- `value_portfolio(cash, positions, snap)` in `app/portfolio/valuation.py` is pure: it values cash and `(ticker, quantity, avg_cost)` rows against one `CacheSnapshot` with `math.fsum` and returns the `GET /api/portfolio` fields without `state_version` and `as_of`. Snapshots and chat reuse it.

### Snapshots

`Snapshots(path, market)` (`app/portfolio/snapshots.py`) records a `portfolio_snapshots` row (one `read_portfolio`, one cache snapshot, `value_portfolio`; `total_value` null unless fresh). The lifespan runs the first `tick()` before serving, then `run()` checks once a second: a record every `INTERVAL_S` (30 s) on the market clock plus one extra on the first fully priced valuation of the session. A failing check is logged and the loop goes on. Tests call `tick()` with a `ManualClock`; rows with the same `recorded_at` order by random id.

### Local-only guard

`LocalOnly` (`app/api/local_only.py`) is pure ASGI middleware on the whole app, so SSE passes untouched. A `Host` other than `localhost` or `127.0.0.1` (any port) is 400 `invalid host`; a POST or DELETE with an `Origin` that differs from its own host is 403 `foreign origin`; a missing `Origin` is allowed. Tests build clients with `tests.client.local_client(app)`; a bare `TestClient` sends Host `testserver` and gets 400. Through the `next dev` proxy POST and DELETE answer 403 by design (the proxy sets Host to the backend while the browser's Origin stays `localhost:3000`), so editing is tested against build-and-serve.

### E2E fixture app

`tests/e2e_support/app.py` is test code only and is not in the image. It builds the real app over a scripted source, an offset clock and its own temporary database (`DB_PATH` is ignored, so a reset can only wipe that file) and serves `/api/__test__/{reset,quote,subscriptions,clock}` in front of it. Run it with `E2E_FIXTURE=1 bash test/run-local.sh` (port 8011); specs named `*.fixture.spec.ts` run only in that mode.

### Errors

Every error is `{"detail": "<string>"}` (`app/api/errors.py`, installed by `install_error_handlers(app)`): HTTP errors keep their status and headers with `str(detail)`, validation errors are 422 built from `loc` and `msg` only (never the submitted value or an unknown field's name), and an unexpected exception is 500 `internal server error` with nothing else. `create_not_found_router()` answers 404 JSON for any method on `/api` and below, so unknown API paths never reach the static mount. **Every new API router must be included before the not-found router** in `create_app`, which is itself included just before the static mount. A wrong method on a real API path therefore answers 404, not 405. The 409 and 503 come from `run_mutation` and the SQLite busy handler (see Write path); the 400 business rejections of the trade route are returned by `apply_trade` as `Rejected` and stored by `run_mutation` (see the trade route above). `tests/api/test_error_contract.py` sweeps every route and status.

- **`create_market_data_source(cache)`** — Factory. Returns `MassiveDataSource` if `MASSIVE_API_KEY` is set, otherwise `SimulatorDataSource`.

### SSE Streaming

```python
from app.market import create_stream_router

router = create_stream_router(market, read_state)  # Returns a new FastAPI APIRouter per call
# Endpoint: GET /api/stream/prices (text/event-stream, native fastapi.sse)
```

`read_state` is an async no-argument function returning `{"state_version", "chat_revision"}`; `create_app` defines it over `read_stream_state(path)` (`db/core.py`, sync, one short connection) through `asyncio.to_thread`.

Event order on every connection:

1. `event: feed_status` with `retry: 1000` and exactly `feed_status`, `market_mode`, `session_id`, `state_version`, `chat_revision`. It is sent again only when one of those changes (checked once a second).
2. Unnamed quote frames: a JSON map keyed by ticker in ascending order, one entry per tracked ticker (13 keys, `status: unavailable` and null price without a quote). A frame is sent when the cache version changes or any quote status changes (recomputed once a second). `feed_status` precedes the frame when both change in one pass.
3. `: heartbeat` comment every 15 s of wall time, unconditionally. FastAPI's own ping is idle-only and is not relied on.

`price_events(market, read_state, *, tick, status_every, heartbeat_every, mono)` in `stream.py` is the generator behind the route. Its cadence uses `mono` (default `time.monotonic`), never the market clock; freshness comes only from `market.snapshot()`. Test it without HTTP: pass `tick=0` and a fake `mono`, run it in a task that collects events, advance `mono` and the `ManualClock` by hand and let the loop run a few passes (see `tests/market/test_stream.py`). The wire format is covered once over `TestClient` in `tests/api/test_stream_route.py`.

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
