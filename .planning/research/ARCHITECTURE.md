# Architecture Research

**Domain:** Local single-user AI trading workstation (one FastAPI worker, in-memory price cache, SQLite WAL, SSE, static Next.js SPA, journaled LLM chat actions)
**Researched:** 2026-11-29
**Confidence:** HIGH for backend structure and transaction boundaries (read against the existing code and verified with a SQLite experiment on Python 3.13). MEDIUM for frontend store layout (design judgment, library APIs checked via Context7). LOW for the structured-output union against Cerebras (not verified, flagged for the chat phase).

Scope note: `planning/PLAN.md` is the contract. `planning/MARKET_DATA_DESIGN.md` already specifies the market package in detail (clock, freshness, cache, quotes, service, stream, scripted source). This document does not repeat that code. It decides how everything else attaches to it, and lists where PLAN.md is ambiguous or disagrees with the code in `backend/app/market/` today.

## Standard Architecture

### System Overview

```
 Browser (one or more tabs)
 +------------------------------------------------------------------------------+
 | Next.js static export (client components only)                               |
 |  stores:  stream -> quotes -> series(buffers)        resources (versioned)   |
 |  panels:  Header Watchlist MainChart Heatmap PnlChart Positions TradeBar Chat|
 +------------------+--------------------------------------+--------------------+
          EventSource /api/stream/prices            fetch /api/* (same origin)
                    |                                       |
 FastAPI (ONE worker, one event loop)                       |
 +------------------v--------------+   +--------------------v------------------+
 | stream.py  price_events()        |   | routes: health watchlist portfolio chat|
 | per connection, 0.5 s tick       |   | thin: validate -> await db.run(fn) ->  |
 +------------------+---------------+   |       market.nudge() -> JSON           |
                    | reads             +----+---------------+-------------------+
                    |                        |               |
 +------------------v------------------+     |      +--------v---------+
 | MarketData (service.py)             |<----+      | chat runner      |
 |  feed_status, reconcile loop,       |  capture   | (shielded task)  |
 |  capture_quote, snapshot()          |  quote     | await LLM, then  |
 +--------+---------------------+------+            | one tx per action|
          | owns                | reads tracked     +--------+---------+
 +--------v--------+   +--------v-----------+                |
 | PriceCache      |   | Database.run(fn)   |<---------------+
 | clock, session, |   | asyncio.to_thread  |
 | quotes, base-   |   | one sqlite3 conn   |      snapshot loop (1 s tick,
 | lines, version  |   | per call, WAL      |<---- 30 s cadence by market clock)
 +--------^--------+   +--------+-----------+
          | writes              |
 +--------+---------+   +-------v--------+
 | MarketDataSource |   | db/finally.db  |
 | Simulator|Massive|   | (SQLite, WAL)  |
 +------------------+   +----------------+
```

Direction of dependency: sources push into the cache; everything else reads the cache through `MarketData`. The database never calls the market package, and the market package contains no SQL. The only wire between them is two callables handed in at construction: `read_tracked` (committed watchlist union positions) and `read_state` (state_version, chat revision).

### Component Responsibilities

Backend:

| Component | Responsibility | Talks to |
|-----------|----------------|----------|
| `market/` (existing plus design) | Quotes, freshness predicate, session baseline, feed status, reconcile, execution-quote capture, SSE generator | Nothing outside itself except the two injected callables |
| `db/connection.py` | `connect()` with pragmas, `Database.call/run`, `read()` and `write()` transaction context managers, SQLITE_BUSY to `DatabaseBusy` | sqlite3 only |
| `db/schema.sql`, `db/init.py` | Full PLAN section 7 DDL in one file, WAL, idempotent seed | connection |
| `operations.py` | Idempotency: `begin(con, request_id, operation, payload_hash)` returns fresh, replay or conflict; `finish(...)` stores the response | db |
| `portfolio/trading.py` | `apply_trade(con, capture, ...)`: the one trade routine (ticker state, quote, cash/shares, avg cost, trade row, auto watchlist add, state_version). Pure float guards live beside it | db rows, injected `capture` |
| `portfolio/valuation.py` | Pure `value(cash, positions, cache_snapshot)` to fresh/stale/unavailable plus nulls. Used by GET portfolio, snapshots, chat context | market `CacheSnapshot` type only |
| `portfolio/service.py` | Transaction wrappers: manual trade, portfolio read, history read | operations, trading, valuation |
| `watchlist.py` | add/remove/list, same transaction pattern | operations |
| `snapshots.py` | `snapshot_once(db, market)` plus a thin loop; 7-day prune | valuation, market |
| `chat/` | `schemas.py` (strict plan models), `llm.py` (LiteLLM adapter and mock behind one `plan()` function), `context.py` (prompt context, 32,000-char bound), `journal.py` (the four journal writes plus startup recovery), `runner.py` (await boundaries), `summary.py` (backend text and final status) | portfolio/watchlist services, operations |
| `api/` | Pydantic request models (`extra=forbid`, strict), error mapping to `{"detail": str}`, routers | services |
| `main.py` | `create_app(...)`, lifespan, static mount last | everything |
| `settings.py` | Env to a small frozen dataclass: db path, `LLM_MOCK`, keys, static dir | none |

Frontend:

| Component | Responsibility | Talks to |
|-----------|----------------|----------|
| `stores/stream.ts` | Owns the single `EventSource`; connection state (green/yellow/red); parses `feed_status` and quote frames; calls `resources.reconcile(feed)` | quotes, resources |
| `stores/quotes.ts` | Latest quote per ticker, keyed cache separate from REST; ignores a frame older than the held one by `fetched_at`; 1 s clock tick for local age | none |
| `stores/series.ts` | Bounded price buffers (1,000 points per ticker, 100 symbols, LRU, only watched or held) fed from quotes | quotes |
| `stores/resources.ts` | Versioned REST resources (portfolio, watchlist, history, chat): applied `state_version`, refuse lower versions, refetch triggers | `lib/api.ts` |
| `lib/*.ts` pure | `valuation`, `status` (worse-of rule), `flash`, `treemap`, `format`, `buffer` (all unit-tested without React) | none |
| `components/*` | Header, Watchlist and Sparkline, MainChart, Heatmap, PnlChart, PositionsTable, TradeBar, ChatPanel | stores via selectors |

Test-only server fixture: `backend/tests/e2e_app.py` builds the same `create_app` with a `ManualClock`, `ScriptedDataSource`, and a `/api/__test__` router (set price, advance clock, refetch, feed status, quote_on_add). It is a separate uvicorn entrypoint; `app.main` never imports it.

## Recommended Project Structure

```
backend/
  app/
    main.py              # create_app(), lifespan, mounts; module-level `app = create_app()`
    settings.py
    market/              # existing; extended per MARKET_DATA_DESIGN.md (no SQL here)
    db/
      connection.py      # connect(), Database, read(), write(), DatabaseBusy
      schema.sql         # whole PLAN section 7 schema, once
      init.py            # init_db(), seed(), prune
    operations.py        # idempotency begin/finish, payload hashing
    portfolio/
      trading.py         # apply_trade + float guards
      valuation.py       # pure
      service.py         # trade request, GET portfolio, history
    watchlist.py
    snapshots.py
    chat/
      schemas.py llm.py context.py journal.py runner.py summary.py
    api/
      errors.py          # RequestValidationError -> 422 {"detail": str}; DatabaseBusy -> 503
      schemas.py health.py portfolio.py watchlist.py chat.py
  static/                # Next export copied here (gitignored; /app/static in the image)
  tests/
    market/ portfolio/ chat/ api/
    e2e_app.py           # test entrypoint (not collected by pytest: no test_ prefix)
frontend/
  src/app/{layout,page}.tsx globals.css      # single page, all client components
  src/lib/        api types format valuation status flash treemap buffer
  src/stores/     stream quotes series resources
  src/components/ Header Watchlist Sparkline MainChart Heatmap PnlChart PositionsTable TradeBar ChatPanel
  src/**/*.test.ts      # Vitest, pure logic only
test/                    # Playwright E2E + contract fixtures (JSON copied from PLAN section 8)
```

### Structure Rationale

- **No repository or service-interface layers.** Each feature module owns its SQL as plain functions taking a `sqlite3.Connection`. PLAN.md needs no more, and the user's rules favor short modules.
- **`app/db/`, not `backend/db/`.** PLAN section 4 shows `backend/db/`, but `pyproject.toml` packages only `app`, so `backend/db/` would not be an importable package. See the ambiguity table.
- **Contract fixtures in `test/`.** Copy the PLAN section 8 JSON examples once. Backend response tests assert shapes against them and Vitest parses them through the same TypeScript types. This is the cheapest way to meet the completion criterion that REST/SSE contracts are exercised on both sides.

## Where Sync SQLite Meets Asyncio

Rule: **one transaction is one plain synchronous function, run by one `asyncio.to_thread` call, on a connection opened for that call.** Nothing `await`s inside a transaction, so "no network, LLM or subscription call inside a write transaction" becomes structural instead of a convention.

```python
# db/connection.py
def connect(path) -> sqlite3.Connection:
    con = sqlite3.connect(path, timeout=5.0, autocommit=True)   # 3.12+ API: no implicit BEGIN
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys = ON")                     # per connection
    return con                                                  # WAL is set once in init_db (persistent)

@contextmanager
def write(con):
    con.execute("BEGIN IMMEDIATE")      # lock first, then read balances/positions
    try:
        yield
    except BaseException:
        con.execute("ROLLBACK"); raise
    con.execute("COMMIT")

class Database:
    def call(self, fn, *a, **kw):                # sync; tests call this directly
        con = connect(self.path)
        try:
            return fn(con, *a, **kw)
        except sqlite3.OperationalError as e:
            if e.sqlite_errorname in ("SQLITE_BUSY", "SQLITE_LOCKED"):
                raise DatabaseBusy from e        # route maps to 503
            raise
        finally:
            con.close()
    async def run(self, fn, *a, **kw):
        return await asyncio.to_thread(self.call, fn, *a, **kw)
```

Verified on Python 3.13.18 with a two-connection experiment: with `autocommit=True` an explicit `BEGIN IMMEDIATE` works; a second connection's `BEGIN IMMEDIATE` fails with `OperationalError` whose `sqlite_errorname` is `SQLITE_BUSY`; a reader on another connection still sees the last committed state while the writer holds the lock (WAL). Map 503 from `sqlite_errorname`, not from message text.

Why `to_thread` and a connection per call, not the event loop and not a shared connection:

- A `BEGIN IMMEDIATE` waiting on the 5-second busy timeout would freeze the whole loop, including every SSE stream and the market simulator, if run inline.
- sqlite3 connections are bound to their creating thread; a connection created and used inside the worker function never crosses threads.
- PLAN section 12 requires proving overlapping buys cannot overspend "using separate database connections and synchronized competing requests". Connection-per-call gives that for free, and service functions can be tested with plain threads and a `threading.Barrier` against a tmp file database, no event loop. Use a file database in `tmp_path`; `:memory:` cannot have two connections.
- Cost is sub-millisecond to low milliseconds per open on a local file. Irrelevant at one user.

Things that cross the boundary, and how:

| Crossing | Rule |
|----------|------|
| Price cache read inside a transaction (`capture_quote`, snapshot) | Allowed: `PriceCache` uses a `threading.Lock`, no I/O, no await. This is what lets one quote be captured inside `BEGIN IMMEDIATE`. |
| Cache writes | Stay on the event loop thread (sources run there; Massive fetches in a worker thread but writes the result back on the loop). |
| Time | Services take `now` from `market.now()` (the injected clock). Do not call `datetime.now()` in db code. |
| Client disconnect during a request | The worker thread keeps running and commits. That is the desired behavior for idempotent mutations. Do not rely on cancellation. |
| Chat | The runner is created with `asyncio.create_task`, held in a set (asyncio keeps only weak references), and the route awaits `asyncio.shield(task)`. Awaiting the task directly would cancel the operation when a client times out, contradicting "a client timeout does not cancel the server operation". |

## Transaction Boundaries

| Operation | Transaction | Inside | Outside (after commit) |
|-----------|-------------|--------|------------------------|
| Manual trade | `write` | `operations.begin`, ticker state, `capture_quote`, checks, cash/position/trade/auto-watchlist/state_version, `operations.finish` | `market.nudge()` |
| Watchlist add/remove | `write` | `operations.begin`, mutation, state_version only if changed, `finish` | `market.nudge()` |
| GET portfolio / watchlist / history | `BEGIN` (deferred read) | All SELECTs so cash, positions and state_version agree | `market.snapshot()` then `valuation.value()` |
| Chat T1 | `write` | active-chat check, `operations` row with null response, user message, assistant `running` message | Provider call |
| Chat T2 | `write` | Write validated plan, every action `pending` | none |
| Chat T3..n (per action) | `write` | `apply_trade` or watchlist mutation plus update that action's entry in the assistant message | `market.nudge()` |
| Chat final | `write` | assistant content/status, operation response | none |
| Snapshot | `write` | read cash/positions/version, `market.snapshot()`, insert, prune older than 7 days | none |
| Startup recovery | `write` per running message | mark pending actions skipped, finalize, store response | none |

Two design rules that fall out of this table:

1. **Business rejections are return values, not exceptions.** `write()` rolls back on any exception. A manual trade rejection must commit its stored response and change nothing else. So `apply_trade` returns `Executed(...) | Rejected(code, detail)`; `QuoteRejected` from `capture_quote` is caught inside `apply_trade` and converted. Only unexpected errors raise (rollback, so a same-ID retry is safe).
2. **One `apply_trade`, two wrappers.** The REST wrapper adds `operations.begin/finish`; the chat wrapper adds `journal.record_action`. The trade body is identical, which is the PLAN requirement that REST and chat "use the same service".

`BEGIN IMMEDIATE` for every transaction that reads then writes (including snapshots). A deferred transaction that reads and then writes can fail with `SQLITE_BUSY_SNAPSHOT` in WAL even with a busy timeout.

## Architectural Patterns

### Pattern 1: Tracked set derived from committed state

**What:** Mutations commit, then call `market.nudge()`; `MarketData` re-reads watchlist union positions from the database and converges the source. Routes never call `source.add_ticker` directly.
**When:** Always. It makes "watch remove while held", "sell to zero while watched", startup rebuild and failed-subscription retry the same code path.
**Trade-offs:** A new ticker is quoted after one reconcile pass (milliseconds with the simulator, next poll with Massive), not inside the request. That is what PLAN requires ("a trade request never blocks on the provider").

### Pattern 2: Check order inside the trade transaction

**What:** Fixed order: (1) idempotency, (2) ticker state from the database (`not_tracked` for a buy of a ticker that is neither watched nor held, `insufficient_shares` for a sell of one), (3) `capture_quote` (`quote_unavailable`/`quote_stale`), (4) shares or cash, (5) mutate.
**When:** Always; see ambiguity A2 for why this order and what PLAN must confirm.

### Pattern 3: One valuation function

**What:** `portfolio/valuation.py` is pure and takes a `CacheSnapshot`. GET portfolio, the snapshot task and chat context all call it with one snapshot per call.
**Trade-offs:** The frontend re-implements the same rules in `lib/valuation.ts` for live totals. Keep both pure and test them against the same table of cases (fresh, one stale, one unavailable, cash-only, no positions).

### Pattern 4: Snapshot loop ticks in real time, decides by the market clock

**What:** `asyncio.sleep(1)` real time; each tick compares `market.now()` to the last snapshot time (30 s) and checks for the first fully priced transition. `snapshot_once()` holds all the logic.
**Why:** Unit tests call `snapshot_once()` directly; E2E advances the `ManualClock` by 30 s and the next one-second tick records a snapshot. Same trick for any other timer that PLAN says must be controllable.

### Pattern 5: Frontend versioned resources, separate quote cache

**What:** REST resources carry `state_version`; the store applies a response only if `version >= applied`. SSE quotes live in `quotes.ts` and are never written into the REST resources. Live total value is computed at render from `portfolio.positions` (quantities) times the latest quote.
**Why:** Matches PLAN section 10 and removes REST/SSE ordering races: a late REST response can never overwrite a newer SSE quote (quote store compares `fetched_at`), and a late quote can never rewrite a position count.

```ts
// stores/resources.ts (shape)
reconcile(feed: FeedStatus) {
  if (feed.session_id !== applied.sessionId) return resetAndRefetchAll(feed.session_id)
  if (feed.state_version > applied.stateVersion) refetch(["portfolio", "watchlist"])
  if (feed.chat_revision !== applied.chatRevision) refetch(["chat"])
}
```

### Pattern 6: Client staleness is the worse of server status and local age

**What:** Effective status per quote = worse of (SSE `status`) and (local rule using `Date.now() - Date.parse(fetched_at)`, negative ages clamped to 0). A 1 s ticker re-evaluates it, and it keeps working when SSE is disconnected.
**Why:** In production the browser and container share the host clock, so both agree. In E2E the server runs a `ManualClock`: advancing it by 61 s makes the server say `stale` while the browser clock has barely moved; "worse-of" shows stale without having to fake the browser clock. Scenarios that need staleness with SSE disconnected use Playwright's `page.clock`.

## Data Flow

### Request flow (mutation)

```
TradeBar click
  -> lib/api.post(uuid generated once per click; control disabled while pending)
  -> route: pydantic validation (422 before any row)
  -> await db.run(trade_request)            [thread: BEGIN IMMEDIATE ... COMMIT]
  -> market.nudge()                         [loop: wakes reconcile]
  -> 200 {status, trade, state_version, ...}
  -> resources.refetch(portfolio, watchlist) ; other tabs learn via feed_status.state_version
```

### Price flow

```
Source tick/poll (loop thread) -> PriceCache.update (stamps fetched_at, sets baseline, bumps version)
  -> price_events() per connection, 0.5 s: version changed? -> one CacheSnapshot -> sse_entry per ticker
  -> EventSource onmessage -> quotes store -> series buffers, flash classes, header totals
```

`feed_status` event: sent first on every connection and whenever any field changes. Each connection re-reads `state_version` and the chat revision once per second (cheap indexed read under WAL). If connection count ever matters, hoist that read into one shared task; the event contract does not change.

### Chat flow

```
POST /api/chat {request_id, message}
  T1 write: identity check (stored response / 409 running) -> active-chat check (409) -> journal rows
  await provider (30 s deadline, no retries, no transaction open)
  validate plan (<= 10 actions) ; on failure finalize "failed" ; else T2 write plan(pending)
  for each action: T(n) write: apply_trade/watchlist + record action outcome ; nudge
  final write: backend summary text, status, stored response   -> 200
```

Other tabs see the journal through `feed_status` (revision change) and `GET /api/chat`, which returns `running` and partially executed messages honestly.

### Startup order (lifespan)

```
settings -> db.init (schema, WAL, seed) -> chat recovery -> market.start (register watchlist union positions)
  -> first snapshot_once -> start reconcile loop and snapshot loop -> serve
shutdown: stop snapshot loop -> market.stop -> (running chat tasks are not awaited; recovery finalizes them next start)
```

Routers register when the app is built, static mount last, so `/api` is never shadowed. Never derive paths with `Path(__file__).parents[2]` for the database (see A4).

## Test-Only Server Fixture

- `create_app(*, db_path, clock, source_factory, extra_routers)` is the single seam. Production passes defaults; `tests/e2e_app.py` passes `ManualClock(start=time.time())`, a `ScriptedDataSource` built from `SEED_PRICES`, and the control router.
- Controls (all in `/api/__test__`, mounted only by the fixture): `price` (with optional age), `clock/advance`, `refetch`, `feed` (`healthy` or `degraded`), `quote_on_add` (flip off to test "added, waiting for first quote", then publish).
- The E2E image is the same production image run with a command override (`uvicorn tests.e2e_app:app --workers 1`), so the clean-container smoke check and E2E exercise the same layers. This requires `backend/tests/` to be inside the image (do not `.dockerignore` it); production `CMD` never imports it. Accept the small image growth.
- **Per-scenario isolation: start a fresh container with a fresh named volume** (about 2 to 3 seconds). Reason: `PriceCache` baselines are intentionally never cleared in-process, and routers close over the `MarketData` object, so an in-process "reset" route would need test-only cache surgery and would leave stale `session_change_percent`. A new process gives a new `session_id`, an empty baseline map, a fresh clock and a seeded database, which is exactly the PLAN section 12 requirement. Restart-persistence scenarios keep the volume and restart the same container.
- Heads-up for assertions: with a frozen `ManualClock`, `executed_at`, `recorded_at` and `added_at` are identical until a test advances it. The `(recorded_at, id)` ordering then falls back to a random UUID for ties, so tests that check history order must advance the clock between snapshots.

## Build Order (vertical slices)

Order follows the stated preference (live terminal, then trading, then AI). Each slice ends with something runnable and its tests green. Slices 1 to 3 are the "live terminal in the browser".

| # | Slice | Contents | Depends on | Visible result |
|---|-------|----------|------------|----------------|
| 0 | Housekeeping (tiny, can be folded into 1) | `requires-python >=3.13`, ruff `py313`; `uv add` pydantic-adjacent deps later as needed; decide the schema questions in the ambiguity table | none | none |
| 1 | Market quote lifecycle, backend only | MARKET_DATA_DESIGN section 19 steps 1 to 7: clock, freshness, models/cache (`quoted_at`, `fetched_at`, baseline, snapshot), `quotes.py`, interface (`market_mode`, `feed_status`), simulator RNG and status, Massive status, scripted source, `service.py`, rewritten `stream.py`. `read_tracked` and `read_state` are lambdas in tests, so no DB is needed | existing core | Green suite; `market_data_demo.py` still runs |
| 2 | App shell, database, watchlist read, Docker walking skeleton | `settings`, `db/` (full schema once), seed, `create_app` and lifespan, `/api/health`, `GET /api/watchlist`, SSE mounted with real `read_state`, static mount, multi-stage Dockerfile with a placeholder page, `tests/e2e_app.py`, Playwright config with one smoke scenario | 1 | `docker run` serves health and a stream on loopback; catches db path, static shadowing and shutdown problems early |
| 3 | Live terminal frontend | UI contract first, then scaffold, stores, Watchlist with flash/sparklines/session %, MainChart, Header (connection dot, feed condition, source age), Vitest for `flash`, `buffer`, `status`, `format`; E2E: fresh start, streaming, SSE reconnect, restart detection | 2, UI-SPEC | The terminal streaming simulated prices in the browser |
| 4 | Watchlist mutations and idempotency | `operations.py`, `state_version`, add/remove endpoints, `nudge` and the 5 s reconcile loop, 404/409/503 mapping, add/remove UI, two-tab sync | 2, 3 | Add/remove tickers; second tab follows |
| 5 | Trading | `apply_trade`, `valuation`, `GET portfolio`, trade endpoint, TradeBar, PositionsTable, header cash and total, quote gating UI. Atomicity, overlap and ticker-state tests | 4 | Buy and sell with correct cash and P&L |
| 6 | Portfolio visualization and history | `snapshots.py`, history endpoint, Heatmap (`treemap.ts`), PnlChart with gaps, session boundaries and reference line, restart persistence | 5 | Heatmap and P&L chart |
| 7 | AI chat | strict plan schema, `llm.py` (mock first, then LiteLLM), `context`, `journal`, `runner`, `summary`, recovery, ChatPanel, chat revision in `feed_status`; one manual live OpenRouter check | 5, 6 (valuation and context) | Chat executes trades |
| 8 | Hardening | Start/stop scripts, remaining E2E scenarios (keyboard, 1024 x 768 text cues, stale/unavailable matrix), clean-container smoke check, README | all | Completion criteria |

Notes on the order:

- **The full schema lands in slice 2** even though chat tables are used in slice 7. PLAN has no migration step (`CREATE TABLE IF NOT EXISTS`), so a late column means wiping every student volume. Settle the open schema questions before slice 2.
- **Slice 1 has no UI**, but is not optional: `quoted_at`/`fetched_at`, baselines, and `feed_status` are what the terminal displays. The only trimming candidate is Massive-specific work, since the poller, fallback chain and EOD mode already exist. Keep Massive to the cache-signature change plus status reporting.
- **The frontend can start before slice 2 ends** against recorded SSE/REST fixtures (PLAN section 8 examples): pure `lib/` and stores need no server.
- **The Docker skeleton in slice 2, not slice 8.** Container-only problems (database path, static mount, one worker, graceful shutdown with open SSE) are cheaper to find with a placeholder page.
- Watchlist mutations are the first write path on purpose: they prove WAL, `BEGIN IMMEDIATE`, idempotency replay, `state_version`, `nudge` and cross-tab sync without any money math.
- Chat runs last because it composes everything else: `apply_trade`, watchlist service, `valuation`, `operations`.

## Anti-Patterns

### Anti-Pattern 1: Running SQLite on the event loop, or sharing one connection

**What people do:** `sqlite3.connect(...)` once at startup, call it from async handlers.
**Why it's wrong:** The busy timeout blocks every SSE stream; a shared connection makes "separate connections, synchronized competing requests" untestable and invites cross-thread errors.
**Do this instead:** Connection per call inside `to_thread`.

### Anti-Pattern 2: Raising for business rejections inside the transaction

**What people do:** `raise InsufficientCash` out of the transaction body.
**Why it's wrong:** The context manager rolls back, so the stored rejection response (and the chat action outcome) is lost and a same-ID retry re-evaluates against new state.
**Do this instead:** Return a `Rejected` value, commit, store it.

### Anti-Pattern 3: Calling the source from routes

**What people do:** `await source.add_ticker(t)` in the watchlist route.
**Why it's wrong:** Couples request latency to provider state, races with the reconcile loop, and breaks "failed subscription work never undoes a commit".
**Do this instead:** Commit, then `market.nudge()`.

### Anti-Pattern 4: A second quote read during execution

**What people do:** Read `cache.get_price()` for the fill and again for the stored trade, or `await` something between them.
**Why it's wrong:** Violates "one immutable quote"; the stored `quoted_at` can disagree with the price.
**Do this instead:** `capture_quote` once, pass the `ExecutionQuote` through.

### Anti-Pattern 5: Awaiting the chat task directly from the route

**What people do:** `await runner.run(...)` in the handler, or `await task`.
**Why it's wrong:** Cancellation propagates on client timeout; you get half-executed plans and the "still running" state until restart.
**Do this instead:** `asyncio.shield` on a task kept in a set.

### Anti-Pattern 6: Writing REST quotes into the live quote store (frontend)

**What people do:** Merge `portfolio.positions[].quote` into the streaming state so there is "one source".
**Why it's wrong:** A slow REST response overwrites a newer SSE price; staleness flickers.
**Do this instead:** Two caches; quote store only accepts non-regressing `fetched_at`.

### Anti-Pattern 7: Charting with `setData` on every tick

**What people do:** Rebuild the dataset each SSE frame.
**Why it's wrong:** Resets the visible range and burns CPU at 500 ms cadence across 10 sparklines. Lightweight Charts v5 provides `series.update(point)` for incremental ticks.
**Do this instead:** `setData` on mount or ticker switch, `update` thereafter. v5 API: `chart.addSeries(LineSeries, opts)` (not `addLineSeries`), UTC timestamps in seconds, strictly ascending times, whitespace points (time only) for gaps, `chart.remove()` on cleanup, charts created client-only.

## Scaling Considerations

Single user, single worker by design; "scale" means tabs and tickers.

| Concern | Expected | Breaks first / fix |
|---------|----------|--------------------|
| Open tabs (SSE connections) | 1 to 5 | Each does one DB read per second and builds a payload per 0.5 s tick. Fine. Hoist the state read into one shared task if it ever shows up. |
| Tracked tickers | 10 to 100 | Simulator Cholesky is cheap; Massive uses one batched call. Frontend buffers are capped at 100 symbols. |
| DB write contention | Manual trades plus one chat plus snapshot loop | `BEGIN IMMEDIATE` plus 5 s timeout; 503 only on real contention. |
| Snapshot table | 2 rows per minute, 7-day prune | About 20,000 rows maximum; the `(user_id, recorded_at)` index is enough. Add that index. |
| Graceful shutdown | Open SSE streams | Uvicorn waits for open streams. Set `--timeout-graceful-shutdown` to a few seconds in the image `CMD` and verify `docker stop` finishes quickly (MEDIUM confidence from issue reports, to be proven in slice 2). |

## Integration Points

### External Services

| Service | Integration | Notes |
|---------|-------------|-------|
| OpenRouter via LiteLLM (Cerebras) | `chat/llm.py` only; `acompletion` with a 30 s deadline, retries disabled, structured output | Import litellm lazily inside the function (heavy import slows startup and tests). Mock and live share the `plan(context, message)` signature. |
| Massive (Polygon) | `market/massive_client.py`, sync client in `to_thread`, writes on the loop | Already built; only status and signature changes remain. |

### Internal Boundaries

| Boundary | Communication | Notes |
|----------|---------------|-------|
| sources to `PriceCache` | `update(ticker, price, quoted_at)` | The only writers; loop thread. |
| `MarketData` to DB | injected `read_tracked`, `read_state` | No SQL in `market/`. |
| trade/snapshot to market | `capture_quote`, `snapshot()` (sync, locked, no I/O) | Safe inside a transaction. |
| routes to services | `await db.run(fn, ...)` | Routes contain no SQL and no business rules. |
| chat to trade code | same `apply_trade` | Never re-implement. |
| frontend stream to resources | `reconcile(feed)` only | One-way; resources never import the stream. |

## PLAN.md Ambiguities and Inconsistencies

### A. Against the existing code (read 2026-11-29)

| # | Finding | Impact | Recommendation |
|---|---------|--------|----------------|
| A1 | PLAN section 6 lists unrounded prices and the per-call router as required changes; both are already done in `cache.py`, `models.py` (round remains only in `change`/`change_percent`) and `stream.py`. `change` and `change_percent` are still rounded to 4 places. | Low; stale text | Remove the two items from PLAN; drop the rounding in the properties as the design does. |
| A2 | PLAN says `create_stream_router(price_cache)`. It now needs the market service (feed status, market mode, session) and a state reader, so the signature becomes `create_stream_router(market, read_state)`. The four existing `test_stream.py` tests assume the old shape. | Medium; rewrite tests | Update the PLAN sentence; keep `price_events` as a pure generator so tests drive it with `ManualClock` and `tick=0`. |
| A3 | `MarketDataSource` has no `market_mode` or `feed_status`; `SimulatorDataSource.add_ticker` is a silent no-op before `start()` and `get_tickers()` returns `[]` until then; `PriceCache.update(ticker, price, timestamp=None)` reads `time.time()` directly. | Medium; design already covers it | Follow MARKET_DATA_DESIGN sections 4 to 9. Keep `is_valid_quote` importable from `cache.py` during the move to avoid churning tests. |
| A4 | Database location: PLAN gives `db/finally.db` at the repo root locally and `/app/db/finally.db` in the container. Locally the package is `backend/app/main.py` (repo root is `parents[2]`); in the image it is `/app/app/main.py` (`parents[2]` is `/`). Static dir works with `parents[1]/"static"` in both. | High; silent wrong path in Docker | Add a `DB_PATH` setting, defaulting to the repo-root path for local runs, and set it with `ENV` in the Dockerfile (not in `.env`). PLAN section 5 lists only three variables; document this one as non-secret deployment config. |
| A5 | PLAN section 4 puts schema/seed in `backend/db/`; `pyproject.toml` packages only `app`. | Low | Use `backend/app/db/`; amend PLAN section 4. |
| A6 | `pyproject.toml` says `requires-python >=3.12` and ruff `py312`; PLAN and `.python-version` say 3.13. | Low | Bump both before `uv lock` is relied on by the Dockerfile (`uv sync --frozen`). |
| A7 | `PriceCache.version` is read without the lock. | Negligible | Leave (int read is atomic) or take the lock as in the design. |
| A8 | The current SSE emits only cached tickers (`{}` when none). The design also emits tracked tickers that have no quote (`status: unavailable`, null price) so "waiting for first quote" and later transitions arrive in real time. | Low; deliberate extension | Keep the design; update the existing assertion that expects exactly the cache contents. PLAN section 6 says the frontend ignores undisplayed tickers, so extra entries are harmless. |

### B. Inside PLAN.md

| # | Ambiguity | Why it matters | Recommended resolution | Decide before |
|---|-----------|----------------|------------------------|---------------|
| B1 | **`chat_sequence` cannot do what PLAN asks.** It is defined as the highest `chat_messages.sequence` "raised by chat journal writes as well as finalization", but sequences are assigned on insert; updating a `running` assistant row, recording an action outcome, or finalizing never changes the maximum. Other tabs would see the running message and never learn it completed. The frontend rule ("differs from the latest loaded message") has the same hole. | Cross-tab chat sync fails; a schema column is needed and there is no migration step | Add `chat_revision INTEGER NOT NULL DEFAULT 0` to `users_profile`, incremented in every chat journal write (T1, T2, each action, final). Put `chat_revision` in `feed_status`; keep `chat_sequence` if you want the field for tests. The frontend compares the revision to the last one applied. MARKET_DATA_DESIGN section 20 item 1 raises the same issue. | Slice 2 (schema) |
| B2 | **Check order for rejections.** "Any trade whose quote is stale or unavailable is rejected, whatever the ticker state" conflicts with the table giving `not_tracked` (buy) and `insufficient_shares` (sell) for an untracked ticker, which never has a fresh quote. Also unspecified: stale quote plus insufficient shares. | Tests and chat error codes depend on it; the mock `buy AAPL` outcome when AAPL is untracked | Order: ticker state, then quote, then shares/cash (Pattern 2). Bonus: it is deterministic during the up to 5 s gap when a just-untracked ticker still has a cached quote. Amend PLAN to say so. | Slice 5 |
| B3 | "Server time" for the 24-hour history cutoff, `added_at`, `executed_at`, `recorded_at`. | E2E needs these controllable | Define all of them as `market.now()` (the injected clock). | Slice 2 |
| B4 | "Record an additional snapshot on the first transition to a fully priced portfolio": first per backend session, or every non-fresh to fresh transition? | Flapping feed could write many rows | Once per backend session (in-memory flag), as written. State it. | Slice 6 |
| B5 | Heartbeat "every 15 seconds": unconditional or only when idle? With a 0.5 s simulator tick and 1 s status recompute the stream is never idle, so an idle-only heartbeat never fires. | A test asserting a heartbeat every 15 s fails | Idle-only (design) is correct for keep-alive. Say "after 15 seconds without any other write". | Slice 1 |
| B6 | Default watchlist order. Seed rows share one `added_at`, and the API orders by `(added_at, ticker)`, giving alphabetical (AAPL, AMZN, GOOGL, JPM, ...), not the PLAN list order (AAPL, GOOGL, MSFT, AMZN, ...). | First-launch screen and E2E expectations | Seed with `added_at` spaced 1 ms apart in the listed order, or accept alphabetical and fix the E2E expectation. Pick one. | Slice 2 |
| B7 | History order `(recorded_at, id)` with random UUIDs is only chronological when timestamps differ. Equal ms timestamps (frozen test clock) reorder arbitrarily. | Flaky ordering assertions | Tests must advance the clock; production at 30 s cadence never ties. | Slice 6 |
| B8 | Client staleness: PLAN says age timers must go stale even with SSE disconnected, and also "use the same clock and predicate for REST, SSE, snapshots and execution". The browser has its own clock. | Two predicates can disagree, especially under the E2E `ManualClock` | Pattern 6: worse-of server status and local age; the server stays authoritative for execution. | Slice 3 |
| B9 | Chat: "same-ID retry while running returns 409" and "different new request while one is active returns 409 without reserving its ID". Order of checks is implicit. | Retry of the running request must not be misreported | Identity check first (same ID: stored response or `chat request still running`), then the active-chat check. Implement the active check as a query for a null-response chat operation inside T1; no in-memory flag needed. | Slice 7 |
| B10 | `GET /api/chat` "latest 50 by sequence" returns `running` messages with partially updated `actions`. | UI must render in-progress states | Render `running` as a progress bubble; do not treat it as an error. | Slice 7 |
| B11 | Heatmap/total "when every holding has a fresh quote" uses frontend quotes, while REST `total_value` is computed from backend quotes. They can differ for up to one frame. | Header flicker or mismatch with E2E balance assertions | Header uses the live frontend total; E2E asserts against REST `total_value` after settling or with the scripted source, which does not tick. | Slice 5 |

## Research Flags for Phases

- **Slice 7 (chat): needs deeper research.** Whether OpenRouter/Cerebras accept a strict `json_schema` containing a `oneOf`/`anyOf` discriminated union for `openai/gpt-oss-120b` is unverified (LOW). Fallback: a flat action object (`type` enum plus optional fields) in the provider schema, with the strict discriminated union enforced server-side by Pydantic. Prove it with one live call before building `runner.py`. Use the cerebras skill for the call shape.
- **Slice 2: Docker and shutdown.** Verify `docker stop` timing with an open SSE connection and choose `--timeout-graceful-shutdown`.
- **Slice 3: frontend dev loop.** Next static export does not support rewrites (they only warn during build), so a dev server on port 3000 cannot proxy `/api` unless rewrites are enabled for development only (and Next compression turned off so SSE is not buffered). The alternative is rebuild-and-serve from FastAPI. Decide in the UI/frontend phase; E2E always runs against the built export.
- **Standard patterns, unlikely to need research:** slices 1, 4, 5, 6 (the design docs and PLAN are specific).

## Sources

- `planning/PLAN.md`, `planning/MARKET_DATA_SUMMARY.md`, `planning/MARKET_DATA_DESIGN.md`, `.planning/PROJECT.md`, and `backend/app/market/*.py` read in full (HIGH).
- SQLite behavior (autocommit mode, `BEGIN IMMEDIATE`, `SQLITE_BUSY` via `sqlite_errorname`, WAL reader during write lock): run locally on Python 3.13.18, 2026-11-29 (HIGH).
- FastAPI docs via Context7 (`/websites/fastapi_tiangolo`): native `fastapi.sse.EventSourceResponse` with automatic 15 s ping exists in newer FastAPI; the installed version is 0.128.7 and does not include it. The hand-rolled generator is retained because its heartbeat and status timing must be driven by the injected clock in tests (MEDIUM).
- Lightweight Charts docs via Context7 (`/tradingview/lightweight-charts`): v5 `addSeries`, `update`, whitespace points, client-only usage (MEDIUM, Context7 tier).
- Next.js docs via Context7 (`/vercel/next.js`): `output: 'export'` unsupported features including rewrites, redirects, headers, route handlers, server actions (MEDIUM, Context7 tier).
- Uvicorn graceful shutdown with long-lived SSE connections: [uvicorn discussion 2327](https://www.github.com/encode/uvicorn/discussions/2327), [sse-starlette README](https://raw.githubusercontent.com/sysid/sse-starlette/main/README.md), [MCP python-sdk PR 2259](https://github.com/modelcontextprotocol/python-sdk/pull/2259/) (LOW to MEDIUM; web search only, to be proven in slice 2).

---
*Architecture research for: local AI trading workstation (FinAlly)*
*Researched: 2026-11-29*
