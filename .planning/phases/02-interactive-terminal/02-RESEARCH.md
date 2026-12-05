# Phase 2: Interactive Terminal - Research

**Researched:** 2026-11-30
**Domain:** FastAPI + stdlib sqlite3 write path (idempotent mutations), Host/Origin guard, subscription reconcile loop, Lightweight Charts 5.3 in a Next.js 16 static export, E2E fixture
**Confidence:** HIGH (every backend claim was proven by a probe or by reading the code this session; chart API claims come from Context7 plus the 5.3.0 package itself)

<user_constraints>
## User Constraints (from 02-UI-SPEC.md; no CONTEXT.md exists for this phase)

The user was asked and chose to continue without a CONTEXT.md. `02-UI-SPEC.md` is APPROVED (2026-11-30). Treat its locked answers as locked decisions and the rest of it as an approved contract.

### Locked Decisions (verbatim from 02-UI-SPEC.md, "Locked user answers")
- U-01 Add control sits in the Watchlist title bar (small input and Add button beside the title); it costs no row height; errors use a 24px line under the bar.
- U-02 Remove is a small X over the right end of the row's sparkline, shown on hover, on keyboard focus and on the selected row (so touch works after tapping the row). No confirmation. A re-added ticker goes to the end of the list.
- U-03 Main chart is a blue (`#209dd7`) area: blue line with a faint gradient below, under a header with ticker, price and session change %.
- U-04 Restart notice is one strip at the top of the Chart panel with a Dismiss button, shown until dismissed; it does not move the watchlist rows.

### Claude's Discretion
Everything the UI-SPEC marks "(default)" and everything it leaves to implementation: module split, store design, E2E fixture design, helper shape on the backend, test layout.

### Deferred Ideas (OUT OF SCOPE)
Trade controls, chat collapse, positions, heatmap, P&L, keyboard shortcuts, held-ticker chart retention (Phase 3; the handoff is the pure function `keepBuffer(ticker, watched, held)` called with an empty `held`), persisting selection across reload, the 100-buffer LRU and full bounds pass (Phase 6, UI-07), portfolio/trades/chat tab sync (Phase 6, UI-03), 404/409/422/503 mappings as a *complete* PLAT-04 matrix (Phase 3).
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| MKT-02 | Change since backend session began, consistent for late browsers and across remove/re-add | WR-04 root cause proven (Q1); baseline already retained by `PriceCache.remove`; fix is last-price memory in `GBMSimulator`; REST/SSE already share `snap.baselines` |
| MKT-05 | Watched and held tickers stay subscribed: startup, after mutations, every 5 s, failures retried and shown degraded | `MarketData.reconcile()` + nudge event + 5 s loop + `feed_status` that ORs a reconcile-failed flag (Q4) |
| PLAT-05 | Same request ID returns stored response, conflicts 409 | One `BEGIN IMMEDIATE` helper, proven by a probe (Q2) |
| PLAT-06 | Failed or lock-timed-out mutation leaves no partial change; lock timeout 503 | Same helper; `sqlite3.OperationalError` with `sqlite_errorname == "SQLITE_BUSY"` mapped to 503; barrier pattern without a 5 s sleep (Q2) |
| PLAT-07 | Foreign Host and mutating foreign Origin rejected | ~15-line pure ASGI middleware (Q3); `TrustedHostMiddleware` cannot return the JSON body |
| WATCH-02 | Add a ticker, see it at once as waiting | `POST /api/watchlist`, refetch, scripted source for deterministic Waiting (Q2, Q5, Q7) |
| WATCH-05 | Sparkline per ticker, fills in since page load | Lightweight Charts 5.3.0 `LineSeries`, one chart per row, monotonic `appendPoint` (Q6, Q7) |
| UI-04 | After a backend restart the UI resets caches and explains it | Applied-session tracking outside `feedStore`, generation guard, restart strip (Q7) |
</phase_requirements>

## Summary

Phase 1 left a clean seam for everything this phase adds. `create_app(*, db_path, clock, source_factory)` already injects the clock and the market source; `MarketData` already owns the source lifecycle; `connect()` already opens `autocommit=True` connections; `quote_fields` already serves one baseline to REST and SSE. The backend work is four small additions: a mutation helper (identity check, mutation and stored response in one `BEGIN IMMEDIATE`), a Host/Origin ASGI middleware, a reconcile loop on `MarketData`, and a one-line-class fix to the simulator re-add (WR-04). All four were proven in scratch probes outside the repo.

The frontend work is larger and is mostly pure logic plus two chart components. The riskiest facts found: (1) Tailwind v4 does NOT emit an unused `@theme` variable, so the two new chart-fill tokens, if only read from JS, would be empty strings at runtime (proven against the built CSS: `--color-submit` is declared but absent from the output); declare them with `@theme static`. (2) The Phase 1 `es.onopen` handler resets `feedStore` to null, so the applied `session_id` for restart detection must live in its own module variable. (3) `next dev`'s `/api` proxy sets `changeOrigin: true`, so with PLAT-07 every POST/DELETE through the dev proxy gets 403; mutation flows are verified through build-and-serve, not the dev proxy.

The two packages on the critical path (`lightweight-charts@5.3.0` and its only dependency `fancy-canvas@2.1.0`) both return SUS from the legitimacy seam (too-new and no-repository respectively). Both are TradingView-maintained, 1.6M weekly downloads, no postinstall. They stay, behind one `checkpoint:human-verify`.

**Primary recommendation:** Build the backend first in this order, each proven by tests that need no browser: simulator fix (WR-04), `run_mutation` helper plus add/remove routes, Host/Origin middleware (with a shared test-client helper because every existing `TestClient(app)` breaks), reconcile loop. Then the frontend pure logic with Vitest, then the store/sync module, then the chart components, then E2E.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Add/remove watchlist rows with identity, replay, 409 | API / Backend | Database | Request-ID replay and atomicity need the write lock; the frontend only generates the UUID |
| Host and Origin rejection | API / Backend (ASGI middleware) | -- | Must run before routing and apply to static files and SSE too |
| Session baseline and `session_change_percent` | API / Backend (`PriceCache`) | Browser (display only) | Baseline survives remove/re-add in process memory; the browser never derives it from its chart buffer |
| Subscription reconcile and degraded feed | API / Backend (`MarketData`) | Database (committed set) | The tracked set is computed from committed rows; the source is only ever told the difference |
| Sparkline and main chart series | Browser / Client | -- | Data since page load only; there is no history endpoint |
| Restart detection and cache reset | Browser / Client | API (`session_id` in `feed_status`) | The server only reports a new `session_id`; the client decides what to clear |
| E2E fixture (scripted source, clock, controls) | Test code (`backend/tests/`) | Test runner | Must not exist in `backend/app/` or the production image |

## Standard Stack

### Core (already installed, versions read from the repo this session)
| Library | Version | Purpose | Source |
|---------|---------|---------|--------|
| FastAPI | 0.165.0 (floor `>=0.135.0`) | routes, native SSE | [VERIFIED: probe output "fastapi 0.165.0"] |
| Starlette | 1.10.0 | ASGI, `TestClient`, middleware | [VERIFIED: probe output "starlette 1.10.0"] |
| stdlib `sqlite3` | Python 3.13 | write path, `autocommit=True`, manual `BEGIN IMMEDIATE` | [VERIFIED: `backend/app/db/core.py:25` quoted below] |
| Next.js / React / TS | 16.4.6 / 19.3.1 / 7.0.2 | static export frontend | [VERIFIED: frontend/package.json:12-22] |
| Vitest | 5.1.2, `environment: "node"`, `include: ["lib/**/*.test.ts"]` | pure-logic tests | [VERIFIED: frontend/vitest.config.ts; run: 50 passed] |
| Playwright | 1.65.1, `channel: "chrome"`, `workers: 1` | E2E | [VERIFIED: test/package.json, test/playwright.config.ts] |

### New dependency (one)
| Library | Version | Purpose | Why |
|---------|---------|---------|-----|
| `lightweight-charts` | exactly `5.3.0` (published 2026-11-10, Apache-2.0, depends only on `fancy-canvas` 2.1.0) | sparklines, main chart | Fixed by PLAN 10 and UI-SPEC. `dist-tags.latest` is 5.3.0. [VERIFIED: npm view this session] |

**Installation (executor, after the human-verify checkpoint):**
```bash
npm --prefix frontend install --save-exact lightweight-charts@5.3.0 --ignore-scripts
```
**Version verification:** `npm view lightweight-charts version` printed `5.3.0`; `time['5.3.0']` is `2026-11-10T14:41:17.177Z`; 5.2.1 (2026-08-12) is the previous release and is the soaked fallback if the user prefers a pin older than 30 days (same maintainers, same API for everything this phase uses). [VERIFIED: npm registry]

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Custom Host/Origin middleware | Starlette `TrustedHostMiddleware` | Host matching is correct but the 400 body is `text/plain` "Invalid host header", violating `{"detail": ...}`, and it has no Origin rule. Use the custom one. [VERIFIED: probe] |
| `lightweight-charts` per row | Hand-rolled SVG polyline for sparklines | PLAN 10 fixes Lightweight Charts for sparklines; UI-SPEC says one `createChart` per row. No alternative is allowed. |
| E2E overlay image now | Local-mode fixture only | See Q5: no success criterion needs a container fixture; defer the overlay image to Phase 7 and say so in the plan. |

## Package Legitimacy Audit

Run: `node .claude/gsd-core/bin/gsd-tools.cjs query package-legitimacy check --ecosystem npm lightweight-charts fancy-canvas` [VERIFIED: ran this session].

| Package | Registry | Age | Downloads | Source Repo | Verdict | Disposition |
|---------|----------|-----|-----------|-------------|---------|-------------|
| lightweight-charts | npm | first published 2019-05-28; latest 5.3.0 is 20 days old | 1,608,791/wk | github.com/tradingview/lightweight-charts | SUS (`too-new`: the latest version is under 30 days) | Flagged - planner adds `checkpoint:human-verify` before install |
| fancy-canvas | npm | latest 2.1.0 published 2022-11-16 | 1,568,285/wk | none in registry metadata (maintainers are `tradingview-admin`, `smakarov@tradingview.com`, same team as lightweight-charts) | SUS (`no-repository`) | Flagged - same checkpoint; installed only as the transitive dependency |

**Packages removed due to SLOP:** none.
**Packages flagged SUS:** `lightweight-charts`, `fancy-canvas`. One checkpoint covers both: show `npm view lightweight-charts@5.3.0 dependencies scripts.postinstall` (empty postinstall, one dependency) and approve the lockfile diff. I installed 5.3.0 with `--ignore-scripts` in a scratch directory outside the repo: exactly two packages were added (`fancy-canvas`, `lightweight-charts`). [VERIFIED: probe] Neither runs a postinstall (`postinstall: null` in the seam output).

No Python package is added by this phase. Everything backend uses is stdlib or already in `uv.lock`.

## Architecture Patterns

### System Architecture Diagram

```
Browser (Next static export)                         FastAPI process (one worker)
-----------------------------                        ----------------------------------------------
Add form / Remove button                              LocalOnly ASGI middleware (Host 400, Origin 403)
  | POST /api/watchlist {request_id, ticker}            |
  | DELETE /api/watchlist/{T}?request_id=               v
  +----------------------------------------------> routes (async def) -- to_thread --> run_mutation()
                                                           |                              BEGIN IMMEDIATE
  fetch GET /api/watchlist  <-- refetch after outcome      |                              1 identity check (operation_requests)
  (version guard + generation guard)                       |                              2 mutation + state_version bump
                                                           |                              3 INSERT stored response
 EventSource /api/stream/prices                            |                              COMMIT   (409 / replay / 503 exits)
  feed_status (first) --> applied session, restart?        |
  quote frames ---------> quotesStore -> price cells       +--> market.nudge() (asyncio.Event, loop thread)
                       \-> series store -> sparklines              |
                       \-> main chart (selected ticker)            v
                                                          MarketData reconcile loop (nudge or every 5 s)
 restart: clear quotes, buffers, flash memory,              read committed watchlist UNION positions (to_thread)
 refetch list, show strip                                   diff vs source.get_tickers()
                                                            add_ticker / remove_ticker (per ticker, failures kept)
                                                            failed -> feed_status "degraded", retried next pass
                                                           PriceCache (quotes, baselines kept by remove())
```

### Recommended Project Structure
```
backend/app/
├── api/
│   ├── watchlist.py        # + POST, DELETE routes (thin: validate, to_thread(run_mutation), nudge)
│   ├── local_only.py       # NEW: LocalOnly ASGI middleware
│   └── errors.py           # + sqlite busy -> 503 handler
├── db/
│   ├── core.py             # + BUSY_TIMEOUT_S constant used by connect()
│   └── mutations.py        # NEW: payload_hash, run_mutation, add_ticker_tx, remove_ticker_tx
└── market/
    ├── service.py          # + reconcile(), nudge(), run loop, feed_status OR
    └── simulator.py        # + last-price memory (WR-04)
backend/tests/
├── client.py               # NEW: local_client(app) = TestClient(app, base_url="http://localhost")
├── db/test_mutations.py    # barrier tests on separate connections
├── api/test_watchlist_mutations.py, test_local_only.py
├── market/test_service_reconcile.py
└── e2e_support/app.py      # NEW: fixture app (scripted source, offset clock, /api/__test__ controls)
frontend/
├── lib/                    # pure logic + stores (tests next to them, include glob already covers lib/**)
│   ├── series.ts           # appendPoint, keepBuffer, buffer store
│   ├── watchlist-sync.ts   # refetch loop, version/generation guards, mutations
│   ├── watchlist-state.ts  # pure reducers: message line, selection, outcome->message, diff
│   ├── restart.ts          # decideRestart, clear-on-restart
│   └── chart-theme.ts      # reads CSS custom properties once
└── components/             # AddForm, WatchlistRow (extended), Sparkline, ChartPanel, RestartStrip
test/
├── tests/watchlist.fixture.spec.ts, restart.spec.ts (container only), chart.spec.ts
└── playwright.config.ts    # + E2E_APP switch (see Q5)
```

### Q1. WR-04 / MKT-02: what is broken, what PLAN says, smallest fix

**Mechanism (proven).** `SimulatorDataSource.remove_ticker` calls `self._sim.remove_ticker(ticker)` then `self._cache.remove(ticker)`. The cache keeps the baseline: `cache.py:93` `self._baselines.setdefault(ticker, price)` and `cache.py:129-133` `remove()` only pops `_prices`. On re-add, `GBMSimulator._add_ticker_internal` reseeds from `simulator.py:151`:

```python
self._prices[ticker] = SEED_PRICES.get(ticker, random.uniform(50.0, 300.0))
```

so an unknown ticker gets a NEW random price while `baseline` still holds the old one, and a seeded ticker snaps back to its seed price instead of its last simulated price. Probe against the repo venv (output verbatim):

```
unknown ZZZ first=83.59 base=83.59 last=83.58 re-added=173.86 session_change=108.0%
AAPL base=190.0000 last=189.8303 re-added=190.0000
```

A re-added unknown ticker shows +108.0% session change out of nowhere. [VERIFIED: probe run this session]

**What PLAN says.** PLAN 6: "Retain the baseline through removal/re-addition within that process; reset on backend restart." and, in Simulator Restarts: "Unknown symbols may receive a new random seed on restart; no cross-session market gain is inferred." A new random seed is therefore permitted only across restarts, not within a process. [VERIFIED: planning/PLAN.md Section 6 as loaded in the session context]

**Smallest correct fix** (in `GBMSimulator`, ~4 lines; the Phase 1 review proposed the same shape):
```python
# __init__:  self._last: dict[str, float] = {}
def remove_ticker(self, ticker):
    if ticker not in self._prices:
        return
    self._last[ticker] = self._prices[ticker]   # remember before deleting
    ...
def _add_ticker_internal(self, ticker):
    ...
    self._prices[ticker] = self._last.get(ticker) or SEED_PRICES.get(ticker, random.uniform(50.0, 300.0))
```
Tests in `tests/market/test_simulator.py` (and one through `SimulatorDataSource`): remove then re-add keeps the last price for an unknown and a seeded ticker; `cache.baseline` unchanged across the cycle; `session_change_percent` after re-add equals `(last/base - 1) * 100`. Massive needs no change: re-added tickers reprice from the provider on the next poll and the baseline is retained by the same cache.

**What else MKT-02 needs.** Nothing else on the backend: REST (`quote_fields(snap, ticker)`) and SSE (`sse_entry`) both read `snap.baselines`, so a late browser gets the same baseline. The remaining work is display (`formatChange`) and a test that proves two clients see the same baseline.

### Q2. Write path: one `BEGIN IMMEDIATE` helper (PLAT-05, PLAT-06)

**Facts from the code.** `connect()` is `con = sqlite3.connect(path, timeout=5, autocommit=True)` (`backend/app/db/core.py:25`). The identity table is exactly (`backend/app/db/schema.sql:71-80`):
```sql
CREATE TABLE IF NOT EXISTS operation_requests (
    user_id TEXT NOT NULL REFERENCES users_profile (user_id),
    request_id TEXT NOT NULL,
    operation TEXT NOT NULL,
    payload_hash TEXT NOT NULL,
    response_status INTEGER,
    response_body TEXT,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, request_id)
);
```
`users_profile.state_version INTEGER NOT NULL DEFAULT 0` (`schema.sql:4`). Phase 1 `init_db` already uses the `BEGIN IMMEDIATE ... COMMIT` pattern (`core.py:38,48`).

**Helper shape (proven by running it; scratch copy, not in the repo).** Prototype output:
```
add       (200, {'status': 'added', 'state_version': 1})
replay    (200, {'status': 'added', 'state_version': 1})
conflict  (409, {'detail': 'request id reused with a different request'})
endpoint  (409, {'detail': 'request id reused with a different request'})
remove    (200, {'status': 'removed', 'state_version': 2})
404       (404, {'detail': 'ZZZ is not on the watchlist'})
404 replay after state change: (404, {'detail': 'ZZZ is not on the watchlist'})
op rows   [('r1', 200), ('r2', 200), ('r3', 404)]
injected failure -> injected
after failure: QQQ listed: False | r4 row: False | version: 2
locked -> OperationalError | database is locked | SQLITE_BUSY | 5 | 0.11s
dup still waiting: True
holder (200, {'status': 'added', 'state_version': 3}) | duplicate (200, {'status': 'added', 'state_version': 3})
LLL listed: False | r6 row: False
HHH rows: 1 | version: 3 | journal: wal
```

```python
# backend/app/db/mutations.py (prescribed shape)
def payload_hash(operation: str, fields: dict) -> str:
    """Hash of operation plus validated business fields; the request ID is excluded."""
    canonical = json.dumps([operation, fields], sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode()).hexdigest()

def run_mutation(path, request_id, operation, fields, mutate, now_ms) -> tuple[int, dict]:
    """One transaction: identity check, mutation, stored response. Returns (status, body)."""
    digest = payload_hash(operation, fields)
    con = connect(path)
    try:
        con.execute("BEGIN IMMEDIATE")
        row = con.execute(
            "SELECT payload_hash, response_status, response_body FROM operation_requests "
            "WHERE user_id = 'default' AND request_id = ?", (request_id,)).fetchone()
        if row:
            con.execute("ROLLBACK")
            if row[0] != digest:
                return 409, {"detail": "request id reused with a different request"}
            return row[1], json.loads(row[2])
        status, body = mutate(con)               # business rejections return (400/404, {"detail": ...})
        con.execute("INSERT INTO operation_requests VALUES ('default', ?, ?, ?, ?, ?, ?)",
                    (request_id, operation, digest, status, json.dumps(body), iso_from_ms(now_ms)))
        con.execute("COMMIT")
        return status, body
    except BaseException:
        if con.in_transaction:
            con.execute("ROLLBACK")
        raise
    finally:
        con.close()
```

Rules this encodes (each from PLAN 7, "Transactions and Request Identity"):
- Identity is checked first, before any business state (a replayed 404 stays 404 after the state changes: proven above).
- Same ID, different operation or fields gives 409. Hash `[operation, fields]` where `operation` is the route template (`"POST /api/watchlist"`, `"DELETE /api/watchlist/{ticker}"`) and `fields` holds the normalised ticker. A different endpoint changes the hash, so one comparison covers both PLAN cases.
- Business rejections are stored as final responses (status 404 for removing an absent entry) and change nothing else; malformed requests never reach the helper because Pydantic returns 422 first, so no row is inserted.
- An unexpected exception rolls the whole transaction back, including the operation row (proven: `r4 row: False`), so a same-ID retry is safe.
- Two same-ID requests racing: the second blocks at `BEGIN IMMEDIATE` until the first commits, then sees the row and replays (proven: `dup still waiting: True`, then identical bodies).
- Watchlist add: `unchanged` when present (no `added_at` change, no `state_version` bump); otherwise INSERT plus `UPDATE users_profile SET state_version = state_version + 1 WHERE user_id = 'default' RETURNING state_version`. Remove: 404 when `DELETE ... rowcount == 0` else version bump and `removed`. Response bodies: `{request_id, ticker, status, state_version}` (PLAN 8).
- Normalise before hashing: uppercase the ticker, match `^[A-Z.]{1,10}$` (PLAN 8), canonicalise the request ID with `str(UUID(value))` so upper/lower-case UUIDs are one key. Use a Pydantic body model with `extra="forbid"`; the existing `install_error_handlers` already turns validation errors into 422 with a string `detail`.

**`added_at` ordering trap.** U-02 says a re-added ticker "goes to the end". The list is ordered by `(added_at, ticker)`. Seed rows are `now_ms + i` (`core.py:46`), so with a frozen test clock an add made "now" sorts BEFORE the seeds. Prescribe `added_ms = max(clock_ms, latest_added_ms + 1)` inside the transaction (read `MAX(added_at)` and parse it with a new `ms_from_iso` next to `iso_from_ms`). In production with the system clock this never triggers; it makes frozen-clock tests and the E2E fixture deterministic. [ASSUMED: PLAN does not state the guard; it only requires the order and the end-of-list behaviour in the UI-SPEC]

**503 mapping.** A lock timeout raises `sqlite3.OperationalError("database is locked")` with `e.sqlite_errorname == "SQLITE_BUSY"` and `e.sqlite_errorcode == 5` [VERIFIED: probe]. Add one handler in `install_error_handlers`: busy gives `error_response(503, "database busy, retry with the same request id")`, any other `OperationalError` gives the existing 500. Nothing began (the failure is at `BEGIN IMMEDIATE`), so no partial change exists. `GET` routes use WAL readers and never block behind a writer (Phase 1 measured 0.33 ms; `health` reads memory only).

**Deterministic barrier test (no 5 s sleep).** Make the timeout a module constant read by `connect()` (`BUSY_TIMEOUT_S = 5`, `sqlite3.connect(path, timeout=BUSY_TIMEOUT_S, ...)`) so tests can `monkeypatch.setattr(core, "BUSY_TIMEOUT_S", 0.05)`. Pattern, as proven above: thread 1 runs `run_mutation` with a `mutate` callback that does `inside.set(); release.wait(10)`, so it holds the write lock; the main thread then calls the route (or helper) with the 50 ms timeout and asserts 503 (helper level: `OperationalError` with `SQLITE_BUSY`) and that no watchlist row and no `operation_requests` row exists; then `release.set()` and thread 1 commits. A second thread with a long timeout and the SAME request ID proves the replay-after-wait path. All events, no `sleep` longer than a few tens of milliseconds. A 0.05 s timeout took 0.11 s to fail. [VERIFIED: probe]

**Route shape.** `async def` routes that `await asyncio.to_thread(run_mutation, ...)` and then, when the response changed state, call `market.nudge()` on the loop thread. Do not use `def` routes plus `nudge`: `asyncio.Event.set()` is not thread-safe from a worker thread. [ASSUMED: asyncio semantics from training knowledge; the design avoids the question by staying on the loop thread]

### Q3. PLAT-07: Host and Origin rules

**Rule (PLAN 2, verbatim):** "Requests whose `Host` is not `localhost` or `127.0.0.1` (any port) are rejected with 400, and POST/DELETE requests carrying an `Origin` that differs from the request's own host are rejected with 403, so web pages on other origins cannot drive the app." A request with no `Origin` header is allowed (curl, Playwright `request`, same-origin GETs).

**Probe results (Starlette 1.10.0, FastAPI 0.165.0):**
- `TrustedHostMiddleware(allowed_hosts=["localhost","127.0.0.1"])` matches Host correctly: `localhost`, `localhost:8000`, `127.0.0.1:8010`, `LOCALHOST:8000` pass; `[::1]:8000`, `testserver`, `localhost.evil.com`, `127.0.0.1.evil.com`, empty all give 400. But the body is `text/plain` `Invalid host header`, not `{"detail": ...}`, and it has no Origin rule. Not usable alone.
- A custom pure ASGI middleware passed every row, returned `application/json` bodies, rejected `Origin: http://evil.com`, `http://localhost:3000`, `null` and `http://127.0.0.1:8000` against `Host: localhost:8000` on POST and DELETE with 403, allowed a missing Origin, ignored Origin on GET, and an SSE stream passed through it unchanged (`SSE through middleware: 200 data: 0|data: 1|data: 2`). [VERIFIED: probe]

**Prescribed implementation** (`backend/app/api/local_only.py`; pure ASGI, never `BaseHTTPMiddleware`, because `BaseHTTPMiddleware` wraps the response body and is a known source of streaming problems; the pure ASGI class forwards `receive`/`send` untouched):
```python
LOCAL_HOSTS = {"localhost", "127.0.0.1"}
SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}

class LocalOnly:
    def __init__(self, app): self.app = app
    async def __call__(self, scope, receive, send):
        if scope["type"] == "http":
            headers = Headers(scope=scope)
            host = headers.get("host", "").lower()
            if host.partition(":")[0] not in LOCAL_HOSTS:
                return await error_response(400, "invalid host")(scope, receive, send)
            origin = headers.get("origin")
            if scope["method"] not in SAFE_METHODS and origin is not None \
                    and urlsplit(origin).netloc.lower() != host:
                return await error_response(403, "foreign origin")(scope, receive, send)
        await self.app(scope, receive, send)
```
`host.partition(":")[0]` is enough: `[::1]:8000` partitions to `[` and is rejected, matching the PLAN's two-name rule. `error_response` already exists in `app/api/errors.py:13`. Install with `app.add_middleware(LocalOnly)` in `create_app` (it must also guard the static mount, so it is app-wide). The check order is Host (400) then Origin (403). "Mutating" is every method not in `SAFE_METHODS`, which is a superset of POST/DELETE and matches the roadmap wording.

**What breaks, and the fixes**
| Breaks | Why | Fix |
|--------|-----|-----|
| All 13 `TestClient(app)` calls over `create_app` apps: `tests/test_main.py:40`, `tests/api/test_health.py:21,36,53,59`, `test_watchlist.py:67,81,94,119`, `test_errors.py:56,61,78`, `test_stream_route.py:19` | Starlette's default test host is `testserver`; probe printed `default TestClient host -> 400` | New `tests/client.py` with `def local_client(app): return TestClient(app, base_url="http://localhost")` and replace the calls. Do NOT add `testserver` to the production allow-list. (`test_errors.py:110` builds its own small app and is unaffected.) |
| `next dev` `/api` proxy for POST/DELETE | Next's proxy is created with `changeOrigin: true` (`frontend/node_modules/next/dist/server/lib/router-utils/proxy-request.js:32`), so Host becomes `127.0.0.1:8000` while the browser Origin stays `http://localhost:3000`: 403 | Mutation flows are verified by build-and-serve (`test/run-local.sh`, container). The dev proxy stays useful for reads and SSE. Document one line in `frontend` notes. Do not add a dev allow-list env var to production code. |
| Container smoke script | `curl http://127.0.0.1:8001/...` sends Host `127.0.0.1:8001`: passes | Optional new checks: `curl -s -o /dev/null -w '%{http_code}' -H 'Host: evil.test' $BASE/api/health` expects 400 and a POST with `-H 'Origin: http://evil.test'` expects 403. Capture the code with `-w`, never `curl | grep -q` under `pipefail` (open Phase 1 findings WR-01/02, reproduced as PIPESTATUS `23 0` in 01-10-SUMMARY). |
| E2E (`localhost:8010`, `localhost:8000`) | Chrome sends `Origin: http://localhost:8010` with Host `localhost:8010`: equal | No change. `page.route("**/api/watchlist")` in `fake-stream.ts` matches POST too; add a `route.request().method()` branch in any new fake. |

### Q4. MKT-05: what exists, what the reconcile loop needs

**Exists today** (read this session): `MarketData.start()` awaits `read_tracked()` once and calls `source.start(sorted(...))` (`service.py:42-44`); `read_tracked_tickers(path)` already returns `watchlist UNION positions` from committed rows (`core.py:83-93`), so held tickers are included without new SQL. `MarketData.feed_status` is `return self._source.feed_status` (`service.py:38-40`). Source behaviour:
- Simulator: `add_ticker` (async) adds to the sim and seeds the cache at once; `remove_ticker` also calls `self._cache.remove(ticker)`; `feed_status` is `starting` until `start()`, `healthy` after, `degraded` only when a `step()` raises.
- Massive: `add_ticker` appends to `self._tickers` ("will appear on next poll", no provider call); `remove_ticker` filters the list and calls `self._cache.remove`; `start()` never blocks on the provider; status comes from the poll loop.

**Needed (prescribed, all in `service.py`):**
1. `async def reconcile(self)`: `wanted = await self._read_tracked()` (already `to_thread`, outside any write transaction); `have = set(self._source.get_tickers())`; for each ticker in `sorted(wanted - have)` `await source.add_ticker(t)`, for each in `sorted(have - wanted)` `await source.remove_ticker(t)`. Wrap each call in `try/except Exception` that logs and records the failure (this is a legitimate boundary, not defensive code: PLAN says failures are retried on the loop). Set `self._reconcile_failed = bool(failures)`. A ticker whose add raised is still in `wanted - have` next pass, so retry needs no extra state.
2. `feed_status` becomes `"degraded" if self._reconcile_failed else self._source.feed_status`. The SSE `feed_status` event, `/api/health` and `/api/watchlist` all read `market.feed_status`, so the header Degraded word (already mapped in `Header.tsx` `FEED.degraded`) appears with no frontend change.
3. `nudge()`: `self._wake.set()` (an `asyncio.Event`). Routes call it after a committed change.
4. Loop task started in `start()` after `source.start`, cancelled in `stop()`: `while True: try: await asyncio.wait_for(self._wake.wait(), self._every) except TimeoutError: pass; self._wake.clear(); await self.reconcile()`. `reconcile_every` is a constructor argument (default 5.0, PLAN) so a test can use a small value; tests should mostly call `await market.reconcile()` directly, as PLAN 12 says for snapshots.
5. Never roll back a committed change when a subscription fails: the route has already returned 200 and committed; reconcile only adjusts the source. No provider or subscription call happens inside `run_mutation` (it only receives sync callbacks that touch SQLite).

**Held tickers proven without trading** (roadmap note): tests insert a `positions` row (the existing `test_held_unwatched_ticker_is_tracked_but_not_listed` already shows the pattern: `INSERT INTO positions (ticker, quantity, avg_cost, updated_at) VALUES ('ZZZ', 1.0, 10.0, '...')` via `connect(path)`). Test: add ZZZ to the watchlist, hold a position in it, remove it from the watchlist, `await market.reconcile()`, assert `ZZZ in source.get_tickers()`; delete the position row, reconcile, assert it is gone.

### Q5. E2E fixture, clock and restart

**Where it lives.** Phase 1 decided (SKELETON "E2E build target (C1)" and 01-RESEARCH Settled Decision 1): production image has no test code; a future `test/Dockerfile.e2e` starts `FROM finally`; the scripted source stays out of `app/`. So the fixture lives in `backend/tests/e2e_support/` (importable as `tests.e2e_support.app:app` locally; `backend/tests/__init__.py` exists). The Dockerfile copies only `backend/app` (`Dockerfile:16`), so the image cannot contain it.

**Shape (no change to production code needed).** `app.py` builds the objects first, then wraps `create_app`'s result in a thin ASGI outer that intercepts `/api/__test__/*`:
- `OffsetClock`: `system_clock() + offset`, with `advance(seconds)`. NOT a frozen clock: the browser compares quote times with its own `Date.now()` (`frontend/lib/quote-status.ts`: `now - fetchedAt > MAX_FETCH_AGE_MS`), so a clock frozen in 2025 (`ManualClock` default `1_763_305_200`) would make every quote locally stale. An offset clock stays near real time and still lets a control endpoint push the server past 60 s. [VERIFIED by reading quote-status.ts:13-27]
- `ScriptedSource(MarketDataSource)`: holds a `dict` of tracked tickers; `set_quote(ticker, price)` calls `cache.update`; `fail_subscriptions` flag makes `add_ticker`/`remove_ticker` raise; `feed_status` returns `healthy`. Quotes appear only when a control publishes them, so the "Waiting, then streaming" scenario (WATCH-02) is deterministic. The real simulator would price a new ticker in the same millisecond, so Waiting could not be observed with it.
- Controls (`POST /api/__test__/...`): `quote`, `fail-subscriptions` (on/off), `advance-clock`, `reset` (delete rows from every table in FK order inside `BEGIN IMMEDIATE`, then `init_db(path, now_ms)` to reseed, clear the flag). Cache baselines are session state and survive `reset`; a scenario that asserts a baseline uses a unique ticker or a restart.
- Local use: `E2E_LOCAL=1` mode in `test/playwright.config.ts` currently runs `uv run uvicorn app.main:app --port 8010` (`playwright.config.ts:16`). Add an `E2E_APP` env read so a run can start `tests.e2e_support.app:app` instead; name fixture specs `*.fixture.spec.ts` and `testIgnore` them in the default run. The default simulator specs from Phase 1 rely on moving prices and must keep running against the production module.

**Forcing and recovering a subscription failure (success criterion 4).** `POST fail-subscriptions on`, then add a ticker through the UI: the watchlist row appears (commit stayed), `GET /api/watchlist` feed_status and the header go to Degraded within one reconcile pass (the nudge makes it immediate, the 5 s loop is the backstop), `POST fail-subscriptions off`, within about 5 s the ticker is subscribed, the flag clears and the header returns to Healthy; `quote` then streams a price. Real time only; no clock control is required.

**Restart inside a Playwright test (success criterion 5).** Use the existing container pattern: `test/tests/resilience.spec.ts` already calls `execFileSync("docker", ["stop", "finally-e2e"])` then `start`, and is skipped in local mode (`test.skip(process.env.E2E_LOCAL === "1", ...)`). A restart scenario does the same with `docker restart finally-e2e` against the PRODUCTION image: a real restart yields a real new `session_id` and needs no fixture. Local-mode restart is not worth building (a Windows process tree under `uv run` makes kill-and-respawn fragile). The 01-10 summary proved `docker stop` with an open stream takes about 3.5 s.

**Overlay image: defer.** None of the five success criteria needs a scripted source inside a container, so `test/Dockerfile.e2e` can wait for Phase 7 (TEST-03). If the plan builds it anyway: `docker build -f test/Dockerfile.e2e .` works although `.dockerignore` excludes `test` (proven: a `COPY backend/tests/e2e_support` build with `test` ignored and `-f test/Dockerfile.e2e` succeeded, sha256 `94558386...`). Add `Dockerfile.* text eol=lf` to `.gitattributes`: the current rule `Dockerfile text eol=lf` does not match `Dockerfile.e2e` and this host has `core.autocrlf=true`. [VERIFIED: `.gitattributes` and `git config core.autocrlf` read this session]

**State reset between scenarios:** call `reset` in a Playwright `beforeEach`; one worker, no parallelism (already configured: `workers: 1`, `fullyParallel: false`).

### Q6. Lightweight Charts 5.3.0 (WATCH-05, main chart)

All names below were resolved against the real 5.3.0 `dist/typings.d.ts` (extracted from `npm pack`) or Context7 library rules for the v5 line. [VERIFIED: package + Context7 `/tradingview/lightweight-charts`]
- Create: `createChart(container, options)`; add series with `chart.addSeries(AreaSeries | LineSeries, options)`; both series types must be imported by name (tree-shaken). `chart.remove()` on cleanup. v4 names (`addLineSeries`, `setMarkers`, chart `watermark`) do not exist.
- `autoSize: true` on the main chart (container needs `relative min-h-0 min-w-0 overflow-hidden`); sparklines `autoSize: false` with explicit 72x40 `width`/`height`.
- Options confirmed in typings: `layout.attributionLogo: boolean` (typings.d.ts:3186, default true), `rightPriceScale.minimumWidth: number` (3828), `localization.timeFormatter` (3355), `timeScale.tickMarkFormatter` (4473). There is no `timezone` option: format in local time via `Intl.DateTimeFormat`/`Date` without shifting timestamps (matches UI-SPEC Typography).
- Time is `UTCTimestamp` seconds (`Math.floor(quoted_at_ms / 1000)`), strictly ascending. `series.update(point)` appends when `time > last`, replaces when equal, and THROWS `Cannot update oldest data, last time=..., new time=...` when older (message found in the 5.3.0 development bundle). Hence the UI-SPEC monotonic guard is required, not cosmetic.
- Series colour: `lineColor`, `topColor`, `bottomColor` on `AreaSeries`; switch with `series.applyOptions(...)` on status change only. `applyOptions` treats `undefined` as "not specified".
- Colour parsing: UI-SPEC says LC parses `rgba()` with commas; P1 flash tokens use space syntax. The two new tokens must be comma syntax: `--color-chart-fill-top: rgba(32, 157, 215, 0.28);`.
- **Tailwind trap (proven):** `--color-submit` is declared in `frontend/app/globals.css:18` but is absent from the built CSS `frontend/out/_next/static/chunks/*.css` (the emitted `--color-*` variables are accent, bg, down, flash-down, flash-up, line, line-subtle, muted, panel, primary, raised, text, up). Tailwind v4 drops theme variables nothing references. `getComputedStyle(...).getPropertyValue("--color-chart-fill-top")` would return `""`. Put every token JS reads (including `--color-primary`, which happens to be used, and `--color-panel`, `--color-line`, `--color-muted`, `--color-raised`, `--color-line-subtle`) inside `@theme static { ... }`, or declare the two new chart tokens in a plain `:root { }` rule. `@theme static` is documented: "use the static theme option to force all CSS variables into the final build". [CITED: tailwindcss.com theme docs via Context7 `/tailwindlabs/tailwindcss.com`] Add a Vitest-free guard: a Playwright assertion that `getComputedStyle(document.documentElement).getPropertyValue("--color-chart-fill-top")` is non-empty.
- **Prerender safety (proven):** `await import("lightweight-charts")` in plain Node with no `window` returns `createChart`, `AreaSeries`, `LineSeries` functions/objects without throwing (scratch install of 5.3.0). So a top-level `import { createChart } from "lightweight-charts"` inside a `"use client"` component is safe during `next build` prerender provided `createChart` is only called in `useEffect`. No `next/dynamic` needed. [VERIFIED: probe]
- **StrictMode:** React 19 dev double-invokes effects (mount, cleanup, mount). `createChart` in `useEffect` with `chart.remove()` in the cleanup, and symmetric subscribe/unsubscribe to the series store, is correct. Never create the chart in render or in a `useRef` initialiser.
- **Sparkline cost:** 10 rows give 10 small charts plus the main chart. PLAN and UI-SPEC fix this design; there is no allowed alternative. Keep cost low: `autoSize: false` (no ResizeObserver), update only the series of rows whose ticker appeared in the frame, call `fitContent()` after each append. Add a plan-level check that measures it (count `data-point-count` growth and a Playwright run on the real container) rather than assuming. [ASSUMED: performance is fine at 2 Hz; STACK.md also states 12 instances are fine]
- **Bounded buffer vs. series:** `update()` cannot drop the oldest point, so once the buffer is at 1,000 the series keeps growing unless rebuilt. Recommended: when the buffer is full call `series.setData(buffer)` (sparklines already call `fitContent()`, so no visible cost); for the main chart do the same, accepting that a user's pan state resets at that moment (about 17 minutes of one point per second). Phase 6 UI-07 owns the full bounds pass. [ASSUMED trade-off, flagged in Open Questions]
- **Attribution:** `attributionLogo: true` on the main chart only satisfies the Apache-2.0 link requirement ("Using this attribution logo is sufficient for meeting this linking requirement", typings.d.ts:3175-3186). Nothing may cover the bottom-left of the canvas (UI-SPEC).

### Q7. Frontend data flow (UI-04 and the rest)

**Current design (read this session).** `market-store.ts` has `createStore`/`useStore(s)` and module stores `quotesStore`, `connectionStore`, `feedStore`, `tickersStore`, `clockStore`. `stream-client.ts` is the only `EventSource` owner; its `onopen` does `feedStore.set(null)` (`stream-client.ts:30`), and `es.onmessage` does `quotesStore.set(JSON.parse(event.data))` with no filtering (`:38`). `WatchlistPanel.tsx` owns the GET with a 3 s retry loop in a `useEffect`, a `tickers` `useState` and `seedQuotes`. The price cell already resets `previous` to null when its quote disappears (`WatchlistRow.tsx:46-60`: `previous = next` with `next === null`), and `flashDirection(null, x, ...)` returns null (`flash.ts`), so clearing `quotesStore` on restart already prevents a flash on the first new price (UI-SPEC clear item 3).

**Where each new piece belongs**
| Concern | Home | Notes |
|---------|------|-------|
| Applied `session_id` | module variable in `lib/restart.ts`, NOT `feedStore` | `onopen` nulls `feedStore` on every (re)connect, so it cannot carry the previous session. `decideRestart(applied, eventSessionId)`: `null` applied -> not a restart; different id -> restart; same id -> not. |
| Clear on restart (order fixed by UI-SPEC) | `stream-client.ts` `feed_status` listener calls one `onRestart()` | quotes, buffers and series, mutation message, applied watchlist version = none, `generation += 1` (cancels the retry loop), then refetch |
| Frame filter | pure `filterFrame(frame, displayed, appliedSession)` called in `es.onmessage` | drops tickers not displayed and entries whose `session_id` differs; displayed set comes from `keepBuffer(ticker, watched, held)` with `held = new Set()` (the Phase 3 handoff is data only) |
| Watchlist list, version, generation, `listStale`, selection, mutation message | `lib/watchlist-sync.ts` (store + loop, no React) and `lib/watchlist-state.ts` (pure functions) | `WatchlistPanel` becomes a view; the initial load moves into `startWatchlist()` returning a cleanup |
| Refetch triggers | one `refetch()` entry point called by: initial load, mutation outcome, network-error reconcile, restart, `feed_status.state_version > appliedVersion` | one retry loop at a time; each GET records `generation` when issued and is discarded whole if it changed |
| Series buffers | `lib/series.ts` (`Map<ticker, Point[]>` plus `appendPoint`), updated imperatively from the frame handler | components subscribe per ticker; `data-point-count` set imperatively |
| Mutations | `watchlist-sync.ts` `addTicker`/`removeTicker`: `crypto.randomUUID()` per user action, one retry with the SAME id only when `fetch` rejects (network error) | `crypto.randomUUID` needs a secure context; `http://localhost` and `http://127.0.0.1` qualify. [ASSUMED from training knowledge] |
| `data-session-id` on `feed-status` | `Header.tsx` `State` gets an extra attribute from the applied session | UI-SPEC test hook |

**Pure functions needing Vitest tests** (all listed in the UI-SPEC "Pure logic" paragraph; put each in `lib/*.ts` with a sibling `*.test.ts`, the existing `include: ["lib/**/*.test.ts"]` picks them up): `formatChange`; ticker normalise + regex; `appendPoint` (older dropped, equal replaced, greater appended, 1,000 cap); `resolveSelection`; `decideRestart`; `outcomeMessage` (every message at most 40 chars with a 10-char ticker); version guard (lower discarded, equal/higher applied, none after restart); generation guard (response issued before a restart is discarded even with a higher version, no `listStale`); message-line derivation; `keepBuffer` with empty and non-empty `held`; refetch trigger decision; list diff to announcer text and the selected-removed message; Remove `tabIndex` rule; frame filter. Vitest runs in `environment: "node"` with no jsdom, so keep React and DOM out of these modules (`crypto.randomUUID` exists in Node 24).

### Anti-Patterns to Avoid
- **`BaseHTTPMiddleware` for Host/Origin:** wraps the response and has a record of breaking streaming; use pure ASGI. [ASSUMED from training knowledge; the pure ASGI probe passed an SSE stream]
- **A `TEST_MODE` flag or `/api/test/*` route in `app/`:** PLAN 12 forbids test controls in the production app; the fixture goes in `backend/tests/e2e_support/`.
- **Calling `source.add_ticker` from the route inside or before commit:** violates "no subscription call inside a write transaction"; always commit, then nudge.
- **Per-tick React state for quotes, series or `data-point-count`:** existing design writes straight to the DOM; keep it.
- **Letting a mutation response change the list:** UI-SPEC: only a `GET` changes the list or the applied version.
- **Reading chart colours from JS without `@theme static`:** proven to return empty.
- **`curl ... | grep -q` under `pipefail` in new smoke checks:** use `-w '%{http_code}'`.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Request validation and 422 bodies | manual JSON/field checks | Pydantic body model (`extra="forbid"`) + the existing `install_error_handlers` | Already yields `{"detail": "<string>"}` with no echoed input |
| Idempotency table | a second table or in-memory dict | the existing `operation_requests` rows inside `run_mutation` | Survives restart; PLAN says rows live for the DB lifetime |
| Lock waiting | retry loops or sleeps | SQLite's busy timeout via `connect(timeout=...)` | Waiting at `BEGIN IMMEDIATE` is exactly what makes same-ID duplicates replay |
| Host matching | regex on `Host` | `partition(":")` against a 2-element set | Probe covers `[::1]`, uppercase, suffix tricks |
| Chart rendering | canvas/SVG sparklines | `lightweight-charts` 5.3.0 | PLAN-fixed; handles resize, time axis, crosshair |
| SSE reconnect/backoff | custom polling | the existing `stream-client.ts` | Phase 1 owns it |
| UUIDs | hand-rolled | `crypto.randomUUID()` (browser), `uuid` stdlib not needed server-side (Pydantic `UUID`) | |

**Key insight:** the hard parts (atomic identity + mutation + stored response; one version guard; one generation guard) are small *if* each lives in exactly one function. Every bug class in this phase comes from two code paths each doing a slightly different copy of the same check.

## Project Constraints (from CLAUDE.md)

From `D:/projects/finally/CLAUDE.md`, `.claude/CLAUDE.md`, `backend/CLAUDE.md` and the user's global CLAUDE.md. Plans must comply; PLAN.md wins over everything.
- Simple, incremental, short modules and functions; no over-engineering; no defensive programming (use try/except only at real boundaries, here: per-ticker subscription calls and the SQLite busy mapping).
- `uv run xxx`, `uv add xxx` only; never `python3`/`pip`. Latest library APIs. No emojis in code, logs or print statements. Docstrings concise.
- Root cause before fix, prove with evidence (WR-04 is proven above).
- Every new API router is included before `create_not_found_router()` in `create_app`; every error is `{"detail": "<string>"}`.
- No provider, LLM or subscription call inside a write transaction; one execution per intended action.
- Test controls and the scripted source must not live in `backend/app/` or the production image.
- Secrets only via `--env-file`; do not read `.env`.
- Chart colours come from CSS custom properties through one helper; no hex literal in a component (P1 review rule, UI-SPEC).
- Frontend: no state library; module stores plus `useSyncExternalStore`; no ESLint; no `next/image`, no `next/font/google`.
- GSD workflow: file changes happen through GSD commands (this research writes only `02-RESEARCH.md`).

## UI-SPEC versus PLAN and built code

No contradiction with PLAN.md was found. Items the planner must handle explicitly:
1. **Applied-session storage** (UI-SPEC "Detection") conflicts in effect with the built `onopen` handler, which nulls `feedStore` on every open. Resolved above (module variable). [VERIFIED: `frontend/lib/stream-client.ts:28-32`]
2. **Frame filter before the first `feed_status`**: the spec says entries whose `session_id` differs from the applied session are ignored. Before the first event the applied session is null; apply the filter only when it is non-null. The REST GET can legitimately arrive before the first `feed_status`.
3. **Refetch trigger on first connect**: "if `state_version` is higher than the applied one" has no applied value until the first GET is applied. Trigger only when the applied version is non-null, otherwise the initial load and the first `feed_status` double-fetch. [ASSUMED: reasoning, harmless if folded into the single loop]
4. **Chart time**: build points from the numeric `timestamp` SSE field (`Math.floor(entry.timestamp)`), not from `quoted_at`. It is the legacy numeric source time (`quotes.py:36` `"timestamp": q.quoted_at if q else None`) and avoids a second `Date.parse` (Phase 1 acceptance grep requires exactly one, in `quote-status.ts`).
5. **Simulator add shows Waiting for almost no time**: `SimulatorDataSource.add_ticker` seeds the cache immediately (`simulator.py:249-250`). The "Waiting" state in E2E is only observable with the scripted source; in the live app the row streams within one reconcile pass.
6. **Massive end-of-day mode**: the quote time is a fixed 16:00 ET close (`massive_client.py:222`), so `appendPoint` keeps replacing one point and charts stay in `collecting`. Acceptable; Massive is not verified live (project decision).

## Common Pitfalls

### Pitfall 1: Frozen clock sorts a new ticker first
**What goes wrong:** with `ManualClock` the add's `added_at` equals or precedes the seed rows (`now + i` ms), so the new row lands at the top and "goes to the end" fails in tests.
**How to avoid:** compute `max(clock_ms, latest_added_ms + 1)` inside the transaction; test with a frozen clock.
**Warning signs:** a test passes only after `clock.advance(...)`.

### Pitfall 2: Every existing route test returns 400 after PLAT-07
**What goes wrong:** `TestClient(app)` uses Host `testserver`. [VERIFIED: probe `default TestClient host -> 400`]
**How to avoid:** land the middleware and the `tests/client.py` helper in the same commit; replace the 13 call sites listed in Q3.

### Pitfall 3: Chart tokens read as empty strings
**What goes wrong:** Tailwind v4 drops unreferenced `@theme` variables. [VERIFIED: `--color-submit` absent from built CSS]
**How to avoid:** `@theme static` (or a plain `:root` block) for every variable JS reads; assert non-empty in a Playwright check.

### Pitfall 4: `series.update` throws on an older time
**What goes wrong:** `Cannot update oldest data`; the whole stream callback dies and every later point is lost. [VERIFIED: message in the 5.3.0 bundle]
**How to avoid:** all appends go through `appendPoint`, which returns drop, replace or append; only append and replace reach the chart; selection change uses `setData`.

### Pitfall 5: Old GET answered after a restart
**What goes wrong:** the version persists across restarts and a replaced database can lower it, so the version guard alone cannot discard a pre-restart response.
**How to avoid:** the generation integer from the UI-SPEC; capture it when the GET is issued, compare when it settles.

### Pitfall 6: `asyncio.Event.set()` from a worker thread
**What goes wrong:** a nudge from a `def` route (threadpool) may not wake the loop. [ASSUMED]
**How to avoid:** `async def` routes, `await to_thread(run_mutation)`, then `market.nudge()` on the loop thread.

### Pitfall 7: Treating the reconcile failure as a source failure
**What goes wrong:** only `source.feed_status` is exposed, so a failing `add_ticker` never shows Degraded.
**How to avoid:** `MarketData.feed_status` ORs the reconcile flag; test through `price_events` (the `feed_status` event changes) and `/api/health`.

### Pitfall 8: Dev proxy POST returns 403
**What goes wrong:** `changeOrigin: true` makes Host differ from Origin. [VERIFIED: proxy-request.js:32]
**How to avoid:** verify mutation UI through `bash test/run-local.sh`; keep `next dev` for reads and SSE.

### Pitfall 9: Fake stream swallows POST
**What goes wrong:** `installFakeStream` fulfils `**/api/watchlist` for every method with a GET body; a new add test against it never reaches a mutation fake.
**How to avoid:** branch on `route.request().method()` in a new helper rather than editing existing specs.

### Pitfall 10: Windows and shell traps that make a verify command unrunnable
- Git Bash rewrites leading-slash arguments for docker: prefix `MSYS_NO_PATHCONV=1` (already in `run-container.sh`, `container-smoke.sh`). [VERIFIED: scripts read this session; 01-10-SUMMARY]
- `curl | grep -q` under `set -o pipefail` can exit 23; capture with `-w '%{http_code}'` (open findings WR-01/02).
- Excluded TCP port ranges on this host (`netsh interface ipv4 show excludedportrange protocol=tcp`): 1462, 5357, 49856-49955, 50000-50059, 50510-50609, 55316-55415, 55430-55529, 56006-56105, 56316-56515, 64492-64591. 8000, 8001, 8010 are free; choose any new test port outside these. [VERIFIED: netsh run this session]
- `core.autocrlf=true`: `.gitattributes` forces LF only for `*.sh`, `Dockerfile`, `.dockerignore`, `.env.example`. `git check-attr` shows `test/Dockerfile.e2e: text: unspecified`. Add `Dockerfile.* text eol=lf` if an overlay file is created. [VERIFIED]
- `channel: "chrome"` needs an installed Google Chrome (open IN-03); present on this host (Phase 1 specs ran).
- `fastapi.testclient` prints `StarletteDeprecationWarning: Using httpx with starlette.testclient is deprecated; install httpx2 instead` on Starlette 1.10.0; it is a warning, not a failure (217 tests pass). Do not chase it in this phase. [VERIFIED: probe output]
- Do not run `next dev` or `next build` in a way that writes outside `frontend/.next`/`frontend/out`; `test/run-local.sh` rewrites `backend/static` (gitignored at `.gitignore:219`).
- Docker Desktop is reachable on this host (server 29.9.3); a Dockerfile under the ignored `test/` directory works with `-f`. [VERIFIED: probe]

## Code Examples

### Reconcile and feed status (service.py additions)
```python
# Source: derived from backend/app/market/service.py and the Q4 design above
async def reconcile(self) -> None:
    """Make the source's tickers equal the committed watchlist union positions."""
    wanted = await self._read_tracked()
    have = set(self._source.get_tickers())
    failed = False
    for ticker in sorted(wanted - have):
        failed |= not await self._apply(self._source.add_ticker, ticker)
    for ticker in sorted(have - wanted):
        failed |= not await self._apply(self._source.remove_ticker, ticker)
    self._reconcile_failed = failed

@property
def feed_status(self) -> FeedStatus:
    return "degraded" if self._reconcile_failed else self._source.feed_status
```

### Append with the monotonic guard (frontend/lib/series.ts)
```typescript
// Source: UI-SPEC "Data buffers"; error text verified in lightweight-charts 5.3.0 bundle
export interface Point { time: number; value: number }
export const MAX_POINTS = 1000;

/** Returns what to do with the chart series: "drop", "replace" or "append". Mutates nothing. */
export function appendPoint(points: Point[], next: Point): { points: Point[]; action: "drop" | "replace" | "append" } {
  const last = points.at(-1);
  if (last && next.time < last.time) return { points, action: "drop" };
  if (last && next.time === last.time) return { points: [...points.slice(0, -1), next], action: "replace" };
  return { points: [...points, next].slice(-MAX_POINTS), action: "append" };
}
```

### Chart creation under StrictMode (component)
```typescript
// Source: Context7 /tradingview/lightweight-charts library rules (v5); typings verified in 5.3.0
useEffect(() => {
  const chart = createChart(containerRef.current!, { autoSize: true, layout: { attributionLogo: true, ...theme.layout } });
  const series = chart.addSeries(AreaSeries, { lineColor: theme.primary, topColor: theme.fillTop, bottomColor: theme.fillBottom, lineWidth: 2 });
  series.setData(bufferFor(ticker));              // selection change: setData, then live update()
  const off = subscribe(ticker, (point) => series.update(point as never));
  return () => { off(); chart.remove(); };       // symmetric: StrictMode mounts twice
}, [ticker]);
```

### Origin and Host test (backend/tests/api/test_local_only.py)
```python
# every row from the probe becomes a parametrized case; client = local_client(app) then override Host/Origin per request
@pytest.mark.parametrize("host", ["testserver", "localhost.evil.com", "[::1]:8000", ""])
def test_foreign_host_is_400_json(host): ...
def test_foreign_origin_on_post_and_delete_is_403(): ...   # http://evil.com, http://localhost:3000, null
def test_missing_origin_and_get_with_foreign_origin_pass(): ...
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `addLineSeries`, `series.setMarkers`, chart `watermark` | `chart.addSeries(LineSeries)`, `createSeriesMarkers`, watermark primitives | Lightweight Charts 5.0 (2025-01) | v4 snippets mislead; this phase uses only `createChart`, `addSeries`, `update`, `setData`, `applyOptions`, `fitContent`, `remove` |
| Hand-rolled SSE `StreamingResponse` | `fastapi.sse` `EventSourceResponse` | FastAPI 0.135 | Already adopted in Phase 1 |
| `TrustedHostMiddleware` for local-only apps | Custom pure ASGI when JSON bodies and Origin rules are required | n/a | See Q3 |
| Tailwind v3 config theme (always emitted) | v4 `@theme` emits only referenced variables; `@theme static` forces all | Tailwind 4.0 | Pitfall 3 |

**Deprecated/outdated:** `lightweight-charts` v4 API names above; `request.is_disconnected()` polling (already dropped).

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | `added_at = max(clock_ms, latest + 1)` is acceptable beyond what PLAN states (PLAN only fixes the order and the UI-SPEC says re-added rows go last) | Q2 | Low; production behaviour is unchanged, only frozen-clock ordering is fixed. Confirm in plan review. |
| A2 | `asyncio.Event.set()` from a threadpool thread is unsafe, so routes are `async def` plus `to_thread` | Q2, Pitfall 6 | Low; the prescribed design is correct either way |
| A3 | `crypto.randomUUID()` is available on `http://localhost` and `http://127.0.0.1` (secure context) | Q7 | Medium: if missing, the add form fails at runtime; E2E would show it at once |
| A4 | Ten sparkline instances plus the main chart at 2 Hz stay smooth | Q6 | Medium (UX only); measure in the E2E/container check; fall back to coalescing updates with `requestAnimationFrame` |
| A5 | Rebuilding a series with `setData(buffer)` when the buffer is full, accepting a pan reset on the main chart, is acceptable until Phase 6 | Q6 | Low |
| A6 | `BaseHTTPMiddleware` is a streaming hazard | Anti-patterns | None; pure ASGI was proven instead |
| A7 | The container overlay image (`test/Dockerfile.e2e`) may be deferred to Phase 7 because no Phase 2 success criterion needs a container-side fixture (SKELETON said "Phase 2") | Q5 | Medium: the user may want it now; cost is small, the Dockerfile and the `.gitattributes` line are both specified |
| A8 | First-event rules (no refetch trigger while the applied version is null; no session filtering while the applied session is null) are the intended reading of the UI-SPEC | UI-SPEC vs code | Low |

## Open Questions (RESOLVED)

1. **Overlay image now or in Phase 7?**
   - Known: C1 (01-RESEARCH) put `test/Dockerfile.e2e` in Phase 2; the roadmap says TEST-03 completes in Phase 7; the five success criteria are provable with a local fixture app plus `docker restart` of the production image.
   - Unclear: whether the user wants the container fixture exercised now.
   - Recommendation: defer, record it in the plan as a deliberate scope call (A7).
   - RESOLVED: deferred to Phase 7 with TEST-03 (02-06 "Decisions taken at planning", A7). The fixture app itself is built in 02-06; criterion 4 is proven there against local uvicorn, criterion 5 in 02-11 against the production image.
2. **`setData` at the 1,000-point cap on the main chart** resets the user's pan once; alternative is to let the main series grow until Phase 6. Recommendation: apply `setData` at the cap (A5).
   - RESOLVED, against the recommendation: the main chart keeps using `update` at the cap, because the UI-SPEC allows `setData` only on a selection change (02-10 "Decisions taken at planning" and Task 2). Sparklines redraw from their buffer at the cap (02-09 "Decisions taken at planning"). The drawn bound of the main chart belongs to UI-07 in Phase 6.
3. **Package pin age.** 5.3.0 is 20 days old; 5.2.1 is a soaked fallback. Recommendation: 5.3.0 behind the human-verify checkpoint, as fixed by STACK.md and UI-SPEC.
   - RESOLVED: exactly 5.3.0, behind the blocking human approval of 02-02 Task 2; 5.2.1 only if the human asks for it there (02-02 "Decisions taken at planning"). The lock changes only after the approval is committed (02-02 Task 3).

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| uv | backend tests, uvicorn | yes | 0.13.8 | -- |
| Python 3.13 venv (`backend/.venv`) | backend tests | yes | 3.13 (217 tests pass in 3.08 s) | -- |
| Node / npm | frontend, Playwright | yes | 24.21.0 / 11.19.0 | -- |
| Vitest | pure-logic tests | yes | 5.1.2 (50 tests pass, 554 ms) | -- |
| Docker daemon | container E2E, restart scenario | yes | 29.9.3 | local-mode E2E for everything except restart |
| Google Chrome | Playwright `channel: "chrome"` | yes (Phase 1 specs ran) | not re-probed | Playwright Chromium (`npx playwright install chromium`, drop `channel`) |
| npm registry access | one new package | yes | `lightweight-charts@5.3.0` resolved | -- |

No missing dependency blocks execution.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Backend | pytest 9.2.0, pytest-asyncio 1.5.0 (`asyncio_mode = "auto"`), `testpaths = ["tests"]` (`backend/pyproject.toml`); baseline 217 passed in 3.08 s |
| Frontend unit | Vitest 5.1.2, `environment: "node"`, `include: ["lib/**/*.test.ts"]`; baseline 50 passed |
| E2E | Playwright 1.65.1, system Chrome, `workers: 1`, `fullyParallel: false` |
| Quick run (backend) | `cd backend && uv run pytest -q tests/<path>::<test>` |
| Full backend | `cd backend && uv run pytest -q && uv run ruff check app tests` |
| Frontend | `npm --prefix frontend test` and `npm --prefix frontend run typecheck` |
| E2E local | `bash test/run-local.sh <spec>` (port 8010, throwaway DB) |
| E2E container | `bash test/run-container.sh <spec>` (port 8000, container `finally-e2e`) |

### Phase Requirements to Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| MKT-02 | remove then re-add keeps last price (unknown and seeded ticker), baseline unchanged, change % from baseline | unit | `uv run pytest tests/market/test_simulator.py tests/market/test_simulator_source.py -q` | extend existing |
| MKT-02 | second client / late GET sees the same `session_baseline` | API | `uv run pytest tests/api/test_watchlist_mutations.py -q` | Wave 0 |
| MKT-05 | reconcile adds/removes from committed state; held ticker survives watchlist removal; failed add retried and `degraded`, recovers | unit | `uv run pytest tests/market/test_service_reconcile.py -q` | Wave 0 |
| MKT-05 | `feed_status` event and `/api/health` report degraded | unit | `uv run pytest tests/market/test_stream.py tests/api/test_health.py -q` | extend existing |
| PLAT-05 | replay returns stored status/body; different payload or endpoint 409; replay of a stored 404; two racing same-ID requests give one execution | unit + API | `uv run pytest tests/db/test_mutations.py tests/api/test_watchlist_mutations.py -q` | Wave 0 |
| PLAT-06 | injected failure rolls back everything including the operation row; locked DB gives 503 with no row and no state change (50 ms timeout, barrier events) | unit + API | `uv run pytest tests/db/test_mutations.py -q` | Wave 0 |
| PLAT-07 | foreign Host 400 JSON; foreign Origin on POST/DELETE 403 JSON; no Origin ok; GET with foreign Origin ok; SSE still streams | API | `uv run pytest tests/api/test_local_only.py -q` | Wave 0 |
| WATCH-02 | add commits at once; unchanged add keeps `added_at` and version; new row sorts last; row shows Waiting then streams | API + E2E | `uv run pytest tests/api/test_watchlist_mutations.py -q`; `E2E_LOCAL=1` fixture spec | Wave 0 |
| WATCH-05 | `appendPoint` rules; sparkline `data-point-count` grows; clicking a row changes chart header and `chart-state` | Vitest + E2E | `npm --prefix frontend test`; `bash test/run-local.sh chart.spec.ts` | Wave 0 |
| UI-04 | restart decision, clear order, generation guard (Vitest); container `docker restart` shows the strip, clears quotes and charts, new `data-session-id` | Vitest + E2E (container) | `npm --prefix frontend test`; `bash test/run-container.sh restart.spec.ts` | Wave 0 |

Success criterion 4 (degraded then recovered) is an E2E fixture scenario: `bash test/run-local.sh` with `E2E_APP=tests.e2e_support.app:app` and a `*.fixture.spec.ts` file.

### Sampling Rate
- **Per task commit:** the single new test file for that task (seconds).
- **Per wave merge:** `cd backend && uv run pytest -q && uv run ruff check app tests`; `npm --prefix frontend test && npm --prefix frontend run typecheck`.
- **Phase gate:** full backend and frontend suites, `bash test/run-local.sh` (all default specs, 40 passed and 1 skipped at the end of Phase 1), fixture specs, then `bash test/run-container.sh` including the restart spec; `bash test/container-smoke.sh` stays green. Report what was run.

### Wave 0 Gaps
- [ ] `backend/tests/client.py` (`local_client`) and replacement of the 13 `TestClient(app)` call sites (blocks every API test once PLAT-07 lands)
- [ ] `backend/tests/db/test_mutations.py`, `backend/tests/api/test_watchlist_mutations.py`, `backend/tests/api/test_local_only.py`, `backend/tests/market/test_service_reconcile.py`
- [ ] `backend/tests/e2e_support/` (`__init__.py`, `app.py`) and the `E2E_APP` switch plus `testIgnore` rule in `test/playwright.config.ts`
- [ ] `frontend/lib/*.test.ts` for each pure function listed in Q7
- [ ] `BUSY_TIMEOUT_S` constant in `db/core.py` so tests can lower the timeout
- [ ] `lightweight-charts@5.3.0` install after the human-verify checkpoint

## Security Domain

Security enforcement is enabled; ASVS level 1; block on high.

### Applicable ASVS Categories
| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | no (single-user, unauthenticated by PLAN) | Out of scope; mitigated by loopback-only publish plus Host check |
| V3 Session Management | no (no sessions) | -- |
| V4 Access Control | yes | `LocalOnly` middleware: Host allow-list (400) and mutating-Origin equality (403) |
| V5 Input Validation | yes | Pydantic body/query/path models, `extra="forbid"`, ticker `^[A-Z.]{1,10}$` after uppercasing, UUID parse, 422 `detail` string with no echoed input (existing `validation_detail`) |
| V6 Cryptography | partly | SHA-256 from stdlib for the payload hash (integrity of identity, not secrecy); no custom crypto |
| V7 Error handling | yes | JSON `{"detail": "<string>"}`; the unexpected-error handler returns a fixed string; 503 busy message carries no SQL text |
| V13 API | yes | idempotent mutations, 409 on reuse, replay returns the stored body |
| V14 Config | yes | no `.env` in the image (Phase 1), test controls only in `backend/tests/` |

### Known Threat Patterns
| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| DNS rebinding to the local API | Spoofing | Host allow-list, 400 for anything but `localhost`/`127.0.0.1` |
| Cross-site request forgery from another origin (form POST, `text/plain` fetch) | Tampering | Mutating requests with a foreign `Origin` get 403; non-simple requests also fail the 404 `OPTIONS` preflight |
| `Origin: null` (sandboxed frames) | Spoofing | `null` differs from Host, so 403 (probe row) |
| Replay or double submit of a mutation | Tampering / Repudiation | `operation_requests` identity inside the write transaction |
| Request-ID reuse with a different payload to overwrite a stored response | Tampering | payload hash mismatch gives 409 and stores nothing |
| SQL injection via ticker | Tampering | parameterised queries only (`?`), regex-validated ticker |
| Stored/reflected XSS via ticker text | Tampering | React escapes text; ticker regex permits letters and dots only |
| Information leak in errors | Information disclosure | fixed 500 string, busy message without SQL |
| Test fixture reachable in production | Elevation of privilege | fixture lives in `backend/tests/`; the image copies only `backend/app`; Phase 7 smoke asserts `/api/__test__/*` is the JSON 404 |
| Package supply chain (new npm dependency) | Tampering | exact pin, human-verify checkpoint, `--ignore-scripts`, lockfile review (project precedent: lockfiles approved before first install) |
| Unbounded watchlist growth by the (local) user | Denial of service | Not specified by PLAN; local single user; no mitigation in this phase |

## Sources

### Primary (HIGH confidence)
- Repo files read this session: `backend/app/{main.py, market/{service,simulator,cache,interface,massive_client,stream,quotes,factory,clock}.py, db/{core.py,schema.sql}, api/{watchlist,errors}.py}`, `backend/tests/{conftest.py,manual_clock.py,test_main.py,api/test_watchlist.py}`, `backend/pyproject.toml`, `frontend/{lib/market-store.ts,stream-client.ts,types.ts,quote-status.ts,format.ts,flash.ts,connection.ts, components/*,app/page.tsx,app/globals.css,next.config.ts,package.json,vitest.config.ts}`, `test/{run-local.sh,run-container.sh,container-smoke.sh,playwright.config.ts,tests/resilience.spec.ts,tests/fake-stream.ts}`, `Dockerfile`, `.dockerignore`, `.gitattributes`, the Phase 1 research, skeleton, review disposition and summaries, and the project research PITFALLS/STACK files.
- Probes (scratch directory outside the repo, all re-runnable): WR-04 reproduction against the repo venv; `run_mutation` prototype covering replay, 409, stored 404, injected rollback, lock contention with a 50 ms timeout, racing same-ID duplicate; Host/Origin middleware matrix for `TrustedHostMiddleware` and the custom class plus SSE pass-through; `npm pack`/`npm install` of `lightweight-charts@5.3.0` with Node import test and typings grep; `docker build -f` with an ignored `test/` directory; `netsh` excluded ports; `git check-attr`.
- npm registry: `npm view lightweight-charts` (5.3.0, Apache-2.0, dependency `fancy-canvas` 2.1.0, release dates) and `npm view fancy-canvas`.
- gsd package-legitimacy seam output for `lightweight-charts` and `fancy-canvas`.

### Secondary (MEDIUM confidence)
- Context7 `/tradingview/lightweight-charts` (library rules for the v5 line, `addSeries`, `update`, `applyOptions`, timezone formatter, `fitContent`, `minimumWidth`); the library has no indexed 5.3.0 docs, so every name was re-checked against the 5.3.0 typings.
- Context7 `/tailwindlabs/tailwindcss.com` (`@theme static`); the docs are served for the current line, the behaviour was independently proven on the built CSS.

### Tertiary (LOW confidence)
- Training knowledge only: `asyncio.Event` thread-safety, `crypto.randomUUID` secure-context rule, `BaseHTTPMiddleware` streaming history (see Assumptions Log).

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - one new package, both packages checked on the registry and by install in scratch; seam verdict SUS handled by a checkpoint
- Architecture: HIGH - backend design proven by running prototypes; frontend design follows the approved UI-SPEC and the existing store pattern
- Pitfalls: HIGH - 8 of 10 reproduced or read from code; remaining are labelled `[ASSUMED]`

**Research date:** 2026-11-30
**Valid until:** 2026-12-30 (stable stack; re-check `lightweight-charts` latest tag and the legitimacy verdict at install time)

