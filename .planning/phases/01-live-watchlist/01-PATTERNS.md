# Phase 1: Live Watchlist - Pattern Map

**Mapped:** 2026-11-29
**Files analyzed:** 33 new/modified
**Analogs found:** 14 / 33 (all backend; there is no frontend, DB, Docker or test infra code in the repo)

All analog paths below were confirmed git-tracked (`git ls-files backend`). No gitignored mirrors are used.

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|------|-----------|----------------|---------------|
| `backend/app/market/models.py` (modify) | model | transform | itself (`PriceUpdate`, lines 9-49) | exact (self) |
| `backend/app/market/cache.py` (modify) | store | CRUD, thread-safe | itself (lines 25-95) | exact (self) |
| `backend/app/market/clock.py` (new) | utility | transform | `cache.py` lines 1-22 (module-level helpers) | partial |
| `backend/app/market/freshness.py` (new) | utility | transform | `cache.py` `is_valid_quote` (lines 15-22) | role-match |
| `backend/app/market/quotes.py` (new) | utility | transform | `models.py` `to_dict` (lines 39-49) | role-match |
| `backend/app/market/service.py` (new `MarketData`) | service | request-response | `factory.py` (lines 16-31) | partial |
| `backend/app/market/stream.py` (rewrite) | route | streaming | itself (lines 17-85) | exact (self) |
| `backend/app/market/simulator.py` (modify `SimulatorDataSource`) | service | event-driven loop | itself (lines 200-270) | exact (self) |
| `backend/app/market/massive_client.py` (modify, lines ~136, 162) | service | polling | itself | exact (self) |
| `backend/app/market/factory.py` (modify) | factory | transform | itself | exact (self) |
| `backend/app/db/schema.sql`, `backend/app/db/core.py` (new) | model/config | CRUD | none | no analog |
| `backend/app/main.py` (new) | config | request-response | none (lifespan: RESEARCH Pattern 3) | no analog |
| `backend/app/api/health.py`, `watchlist.py` (new) | route | request-response | `stream.py` router factory (lines 17-46) | role-match |
| `backend/pyproject.toml` (modify) | config | n/a | itself | exact (self) |
| `backend/tests/market/test_models.py`, `test_cache.py`, `test_stream.py`, `test_simulator_source.py`, `test_massive.py` (modify) | test | n/a | themselves | exact (self) |
| `backend/tests/db/*`, `backend/tests/api/*` (new) | test | n/a | `tests/market/test_stream.py`, `test_cache.py` | role-match |
| `backend/CLAUDE.md`, `backend/README.md` (modify) | doc | n/a | themselves | exact (self) |
| `frontend/**` (all files: `app/`, `components/`, `lib/`, configs) | component/store/utility | streaming, request-response | none | no analog |
| `Dockerfile`, `.dockerignore`, `.env.example`, `.gitattributes`, `.gitignore` (modify) | config | n/a | none | no analog |
| `test/` Playwright | test | n/a | none | no analog |

## Pattern Assignments

### `backend/app/market/models.py` (model, transform) - MODIFY

**Current shape (lines 9-37):** frozen slots dataclass, derived properties.
```python
@dataclass(frozen=True, slots=True)
class PriceUpdate:
    ticker: str
    price: float
    previous_price: float
    timestamp: float = field(default_factory=time.time)  # Unix seconds

    @property
    def change(self) -> float:
        return round(self.price - self.previous_price, 4)   # PLAN: stop rounding

    @property
    def change_percent(self) -> float:
        if self.previous_price == 0:
            return 0.0
        return round((self.price - self.previous_price) / self.previous_price * 100, 4)  # stop rounding
```
Keep: frozen/slots, `direction` property (lines 30-37), the `(price - previous) / previous * 100` formula (RESEARCH: the `p/prev - 1` form gives 89.99999999999999). Change: replace `timestamp` field with `quoted_at` and `fetched_at`; keep `timestamp` as a `@property` alias returning `quoted_at`; delete `to_dict` (lines 39-49) and move serialization to `quotes.py`. Drop the `time` import and `default_factory=time.time` (clock is injected).

---

### `backend/app/market/cache.py` (store, CRUD) - MODIFY

**Imports/constants (lines 1-12)** - keep style, `from __future__ import annotations`, module constants `MAX_PRICE`, `MAX_FUTURE_SKEW`.

**Validation helper (lines 15-22)** - keep as the single validity predicate, rename arg to `quoted_at`:
```python
def is_valid_quote(price: float, timestamp: float, now: float) -> bool:
    return (math.isfinite(price) and 0 < price <= MAX_PRICE
            and math.isfinite(timestamp) and timestamp <= now + MAX_FUTURE_SKEW)
```

**Core update pattern (lines 37-61)** - Lock, reject-returns-None, version bump:
```python
now = time.time()                       # replace with self._clock()
ts = now if timestamp is None else timestamp
if not is_valid_quote(price, ts, now):
    return None
with self._lock:
    prev = self._prices.get(ticker)
    if prev and ts < prev.timestamp:    # out-of-order rejected; same ts re-fetch accepted
        return None
    ...
    self._prices[ticker] = update
    self._version += 1
    return update
```
Changes (RESEARCH Decision 6): `__init__(self, clock=system_clock)`; add `session_id` (uuid per cache), `_baselines: dict[str, float]` set via `setdefault` on first valid price, NOT cleared by `remove()` (lines 78-82); keep `quoted_at` as optional kwarg defaulting to `clock()` so the ~15 positional `update(t, p)` test calls still work; set `fetched_at = clock()`; keep accepting `0.0`. Keep `remove()` bumping version only if present, `version` property, `__len__`, `__contains__`.

---

### `backend/app/market/clock.py`, `freshness.py`, `quotes.py` (utility, transform) - NEW

No close analog for the clock. Style analog: `cache.py` lines 11-22 (small module constants plus one pure predicate with a docstring). `freshness.py` follows `is_valid_quote`: pure function taking `now` explicitly, no module state. `quotes.py` replaces `PriceUpdate.to_dict` (models.py lines 39-49): a serializer producing the 11 shared quote fields plus numeric `timestamp`; serialize with `json.dumps(..., allow_nan=False)` as in stream.py line 79. Use `iso_ms` / `iso_from_ms` integer-millisecond helpers in `clock.py` (RESEARCH Pitfall 5; do not use float sums). Pseudo-source for design: `planning/MARKET_DATA_DESIGN.md` sections 3-15.

---

### `backend/app/market/stream.py` (route, streaming) - REWRITE

**Keep (lines 17-24):** router-per-call factory with prefix and tag.
```python
def create_stream_router(price_cache: PriceCache) -> APIRouter:
    router = APIRouter(prefix="/api/stream", tags=["streaming"])
    @router.get("/prices")
    ...
    return router
```
New signature `create_stream_router(market, read_state)`. **Replace:** `StreamingResponse`, manual `f"data: ..."` framing (line 80), `request.is_disconnected()` polling (line 69), `except CancelledError` (line 83), `client_ip` logging. **Keep:** `retry` of 1000 ms (now `retry=1000` on the first `ServerSentEvent`), `await asyncio.sleep(interval)` loop with `interval=0.5` (line 52, 82), version-change detection (`current_version != last_version`, lines 73-75), `json.dumps(..., allow_nan=False)` (line 79), empty map still sent (lines 77-78). Target code is RESEARCH.md "SSE generator" (Code Examples); copy it, it was run. Keep `price_events` as a plain async generator taking `mono`, `tick`, etc. so tests need no HTTP.

**Existing test seam to reuse** (`tests/market/test_stream.py` lines 21-27): `next_frame` helper with `asyncio.wait_for(anext(gen), timeout)`. Update `parse` to read `ServerSentEvent` objects or the `data:` wire lines.

---

### `backend/app/market/simulator.py` `SimulatorDataSource` (service, event-driven) - MODIFY

**Loop pattern to keep (lines 260-270):**
```python
async def _run_loop(self) -> None:
    while True:
        try:
            if self._sim:
                prices = self._sim.step()
                for ticker, price in prices.items():
                    self._cache.update(ticker=ticker, price=price)
        except Exception:
            logger.exception("Simulator step failed")
        await asyncio.sleep(self._interval)
```
Add: `feed_status` / `market_mode = "simulator"` attributes (`starting` until the first good step, `healthy`, `degraded` in the `except`). Pass `quoted_at=clock()` so `quoted_at == fetched_at`. Fix `add_ticker` before `start()` (line 243: `if self._sim and ...` is a silent no-op). Start/stop (lines 219-240) already follow the interface; keep the cancel-and-await idiom.

### `backend/app/market/massive_client.py` (service, polling) - MODIFY
Line 162 passes `timestamp=timestamp`: change to `quoted_at=` in the same commit. Lines 136-137 early-return for empty tickers must set `healthy`. Add `market_mode = "massive"`, `degraded` on failed poll. (Read these lines before editing; not excerpted here.)

### `backend/app/market/factory.py` (factory) - MODIFY
Keep lines 24-31 verbatim (`os.environ.get("MASSIVE_API_KEY", "").strip()`, branch, `logger.info`). Add an optional `env=` parameter and a `clock` pass-through only if needed.

---

### `backend/app/api/health.py`, `watchlist.py` (route, request-response) - NEW
Analog: router-factory idiom from `stream.py` lines 22-46 (one `APIRouter`, closed over injected dependencies, returned from a `create_*_router(...)` function). No existing JSON REST route. Response shapes are fixed by PLAN 8 (`/api/health` -> `{status, market_mode, feed_status, session_id}`; `/api/watchlist` -> `{state_version, feed_status, items}`); multi-statement DB reads use `BEGIN` ... `COMMIT` (RESEARCH Pattern 2).

### `backend/app/db/schema.sql`, `core.py`, `backend/app/main.py` - NO ANALOG
Use RESEARCH.md "Schema and idempotent init" (`connect`, `init_db`, CHECK/UNIQUE choices) and Pattern 3 (`create_app(*, db_path, clock, source_factory)`, `lifespan=`, docs disabled, StaticFiles mounted last from an absolute `Path(__file__)` path, skipped if absent).

### `backend/pyproject.toml` - MODIFY (self)
Lines 6, 8-9, 16-22, 41: `requires-python >=3.13`, `fastapi>=0.135.0`, `uvicorn[standard]>=0.40`, delete `[project.optional-dependencies]` and add `[dependency-groups] dev` (incl. `httpx`), ruff `target-version = "py313"`. Pytest config (lines 31-37, `asyncio_mode = "auto"`) stays. Do NOT add `litellm`.

---

### Backend tests

**`tests/market/test_cache.py`** (lines 1-40): class `TestPriceCache`, one-line docstrings, `PriceCache()` per test, positional `cache.update("AAPL", 190.00)`. New cache tests copy this shape; use a `ManualClock` for `fetched_at`.
**`tests/market/test_stream.py`** (all of it is rewritten): module-level `next_frame`/`parse` helpers (lines 21-27), `@pytest.mark.asyncio class TestGenerateEvents`, `await gen.aclose()` at the end of each test. Add one `TestClient.stream()` route test (RESEARCH "Route test").
**`tests/conftest.py`** (lines 6-11): `event_loop_policy` override; leave unchanged.
New `tests/db/` and `tests/api/` need `__init__.py` like `tests/market/__init__.py`. `ScriptedDataSource` lives under `backend/tests/`, never `app/`.

## Shared Patterns

### One clock
Source: new `app/market/clock.py`. Every timestamp and freshness check reads the injected clock; heartbeat and state-poll cadence use `time.monotonic` (injectable `mono`), not the market clock.

### JSON safety
Source: `stream.py` line 79. `json.dumps(..., allow_nan=False)`; with native SSE use `raw_data=`, never `data=`.

### Thread-safe store with version counter
Source: `cache.py` lines 32-35, 49-61, 84-87. Lock around mutations, monotonic `_version` for change detection; readers use `snapshot()` rather than touching the lock.

### Logging
Source: `stream.py` line 15 and `simulator.py`. `logger = logging.getLogger(__name__)`, `logger.exception("...")` in loops; no emojis.

### Style
Module docstring first line, `from __future__ import annotations`, short functions, ruff line-length 100 (`pyproject.toml` line 40).

## No Analog Found

| File | Role | Data Flow | Reason / Where to look instead |
|------|------|-----------|--------------------------------|
| `backend/app/db/schema.sql`, `core.py` | model | CRUD | No DB code exists. RESEARCH.md "Schema and idempotent init" |
| `backend/app/main.py` | config | request-response | No FastAPI app exists. RESEARCH Pattern 3 |
| `frontend/next.config.ts` | config | n/a | No frontend. RESEARCH "Phase-gated Next config" |
| `frontend/app/*`, `components/*` (Header, WatchlistPanel, Row, Panel, NotAvailableYet, Banner) | component | streaming | No frontend. UI-SPEC (`01-UI-SPEC.md`) is the contract; RESEARCH Pattern 4 for the module-level `EventSource` owner and imperative flash |
| `frontend/lib/*` (quote-status, age, time-format, connection, flash) | utility | transform | No frontend. RESEARCH "Effective quote status" for `quote-status.ts`; Pitfall 1 for the connection timer (start on first error after last open, not on each error). `frontend/lib/` needs the `.gitignore` `lib/` fix first |
| `frontend/vitest.config.ts`, `tsconfig.json`, `postcss.config.mjs`, `globals.css` | config | n/a | RESEARCH Standard Stack and Pitfall 8 (strict tsconfig); STACK.md Tailwind v4 `@theme` |
| `Dockerfile`, `.dockerignore`, `.env.example`, `.gitattributes`, `.gitignore` edits | config | n/a | RESEARCH Code Examples (all given verbatim) and Decision 7 |
| `test/` Playwright package | test | n/a | RESEARCH Standard Stack (`@playwright/test` 1.65.1, workers 1) and PLAN section 12 |

## Metadata

**Analog search scope:** `backend/app/market/`, `backend/tests/`, `backend/pyproject.toml`; `git ls-files` for `frontend`, `db`, `Dockerfile`, `.dockerignore`, `.env.example` (none tracked).
**Files scanned:** about 12 read in full or part (simulator lines 150-271 only; `massive_client.py`, `interface.py` not excerpted).
**Pattern extraction date:** 2026-11-29
