# Pitfalls Research

**Domain:** Local single-user AI trading workstation: FastAPI + SSE, SQLite WAL in a Docker named volume, Next.js static export, Lightweight Charts, LiteLLM/OpenRouter/Cerebras structured outputs, Playwright E2E, Windows host
**Researched:** 2026-11-29
**Overall confidence:** HIGH for items tagged VERIFIED (reproduced locally against the pinned backend venv: Python 3.13.18, FastAPI 0.128.7, Starlette 0.52.1, Pydantic 2.12.5, uvicorn 0.40.0, LiteLLM 1.111.1); MEDIUM for DOCS-only; MEDIUM/LOW for items tagged KNOWN (community knowledge not re-verified; Docker daemon was not running, so no container behavior was tested).

Tags used below: **[VERIFIED]** reproduced here, **[DOCS]** confirmed in current official docs, **[KNOWN]** widely reported, not re-verified here.

Phase names are by topic because no roadmap exists yet. The topics used in the mapping table:

- **Market integration** (quoted_at/fetched_at, clock, baseline, feed_status, reconciler)
- **Backend foundation** (FastAPI app, lifespan, SQLite layer, validation/error mapping, static serving)
- **Trading and idempotency** (trade service, request IDs, watchlist mutations)
- **Valuation and history** (portfolio, snapshots, history endpoint)
- **Live terminal UI** (SSE client, stores, watchlist, header, trade bar)
- **Charts and portfolio visualization** (Lightweight Charts, treemap, P&L chart)
- **Chat and LLM** (schema, provider call, journaling, recovery, UI)
- **Container and scripts** (Dockerfile, .dockerignore, start/stop scripts)
- **E2E harness** (deterministic fixtures, Playwright, smoke check)

---

## Critical Pitfalls

### Pitfall 1: Wrong sqlite3 transaction mode, so "BEGIN IMMEDIATE" does not protect the read-validate-write cycle

**What goes wrong:** Cash/share validation reads a stale balance, two buys overspend, or a rollback silently does nothing.

**Why it happens:** Python's sqlite3 has three modes and the default one is the wrong one for this contract.
- Legacy mode (`isolation_level` set, `autocommit` default) only opens a transaction implicitly before INSERT/UPDATE/DELETE, never before SELECT. With `isolation_level="IMMEDIATE"` the balance SELECT still runs outside any transaction. [VERIFIED: `in_transaction` is False after SELECT, True only after INSERT]
- With `autocommit=True` (Python 3.12+, the right mode) and a manual `BEGIN IMMEDIATE`, `conn.rollback()` and `conn.commit()` do nothing. A "rolled back" failure leaves the transaction open on the connection. [VERIFIED: after `rollback()` the connection was still `in_transaction=True` and the insert was still pending; only the SQL statements `ROLLBACK`/`COMMIT` worked]
- A DEFERRED transaction that reads then writes fails instantly with "database is locked" when another connection committed in between; the 5 s busy timeout is not honored for that upgrade. [VERIFIED: 0.00 s]
- `foreign_keys` is OFF by default on every new connection. [VERIFIED: `PRAGMA foreign_keys` returned 0]

**How to avoid:**
- One tiny module owns connections: `sqlite3.connect(path, autocommit=True, timeout=5)`, then per-connection `PRAGMA foreign_keys=ON`, `PRAGMA busy_timeout=5000` (explicit even though `timeout=5` sets it [VERIFIED]), and `journal_mode=WAL` once at init.
- One `write_tx()` context manager: `execute("BEGIN IMMEDIATE")`, yield, `execute("COMMIT")`, and on any exception `execute("ROLLBACK")`. Never call `conn.commit()`/`conn.rollback()`/`with conn:` in this mode.
- Reads that must be consistent (snapshots, portfolio GET) use `BEGIN` ... `COMMIT` explicitly so cash and positions come from one WAL snapshot.
- Map `sqlite3.OperationalError` with message "database is locked" to 503; do not map other OperationalErrors to 503.
- Write-failure injection test (PLAN 12): raise between the cash UPDATE and the trade INSERT and assert `conn.in_transaction` is False afterward, not just that rows are absent.

**Warning signs:** `in_transaction` True after an error path; "cannot start a transaction within a transaction" on the next request; a test that injects a failure passes only because the test connection was closed; intermittent "database is locked" with no 5 s delay.

**Phase to address:** Backend foundation (the DB layer), proven again in Trading and idempotency.

---

### Pitfall 2: Sharing one sqlite3 connection across threads or async tasks

**What goes wrong:** Either `ProgrammingError: SQLite objects created in a thread can only be used in that same thread`, or (after "fixing" it with `check_same_thread=False`) one request's statements land inside another request's open transaction and are committed or rolled back by it.

**Why it happens:** FastAPI runs sync handlers and `asyncio.to_thread` work on a thread pool; a module-level connection is touched by different threads. [VERIFIED: default raises ProgrammingError; with `check_same_thread=False`, thread B's INSERT executed inside thread A's `BEGIN IMMEDIATE`, `in_transaction` was True for B, and A's `ROLLBACK` swept it away.]

**How to avoid:**
- Open a connection per operation inside the function that runs in the worker thread (SQLite connections are cheap; this is the simple choice for a single-user app), or use one dedicated writer thread with a queue. Never a shared global connection.
- Never `await` between `BEGIN IMMEDIATE` and `COMMIT`. The transaction body is plain synchronous code; the quote is captured before it from the in-memory cache (no I/O).
- Do not call sync sqlite3 from `async def` handlers or from the SSE generator directly. A 5 s lock wait there freezes every SSE stream and the heartbeat. Use `def` route handlers (threadpool) or `asyncio.to_thread`.

**Warning signs:** SSE ticks stall exactly when a trade is slow; sporadic missing rows after concurrent requests; `check_same_thread=False` anywhere in the diff.

**Phase to address:** Backend foundation.

---

### Pitfall 3: Idempotency implemented as check-then-insert outside the write lock

**What goes wrong:** Two same-ID requests (frontend "retry once on network error" while the first is still executing, or a double click) both pass a SELECT, both execute, one trade is double-applied or the second dies on a PRIMARY KEY error and returns 500.

**Why it happens:** The identity check happens before `BEGIN IMMEDIATE`. Also, request IDs and payload hashes are not canonical.

**How to avoid:**
- Order inside the single `BEGIN IMMEDIATE` transaction: (1) look up `(user_id, request_id)`; (2) if present, compare operation + payload hash and return stored status/body or 409; (3) otherwise INSERT the `operation_requests` row, run the business logic, store the response, COMMIT. The write lock serializes the two racers, so the second sees the first's committed row.
- Canonicalize before hashing: normalized ticker, `side`, quantity as `repr(float)` after validation (so `1` and `1.0` hash equal), operation = method + route template. For DELETE the ticker comes from the path.
- Canonicalize the request ID: Pydantic's lax `UUID` accepts uppercase, 32-hex without dashes, braces, and `urn:uuid:` forms [VERIFIED], so the same ID in two spellings becomes two requests. Store `str(uuid)` (lowercase canonical) everywhere.
- Never store a response for: 422 (before any row), 503 lock timeout, or an unexpected rollback. Do store business 400s (stale quote, insufficient cash) as final; a same-ID retry must replay them even if state changed.
- Test with two real connections and `threading.Barrier` releasing both requests at once, for manual/manual, chat/manual, and same-ID/different-payload cases.

**Warning signs:** Any `SELECT ... request_id` that runs before the BEGIN; IntegrityError surfacing as 500; replay returning a different `state_version` than the original response.

**Phase to address:** Trading and idempotency.

---

### Pitfall 4: Two reads of the price, and freshness checked on a different clock than it is displayed

**What goes wrong:** A fill uses a price that differs from the one validated (the simulator ticks every 500 ms), or REST says `fresh` while SSE says `stale`, or tests that advance the fake clock only move one of the two.

**Why it happens:** `cache.get_price()` is called once for the cost check and once for the fill; some code uses `time.time()` directly. The existing `PriceCache.update()` calls `time.time()` inline, and `is_valid_quote(price, ts, now)` takes `now` from it.

**How to avoid:**
- One frozen `Quote` object (price, quoted_at, fetched_at) captured once per action and passed through the whole service function; the trade row stores exactly its timestamps. Freshness is rechecked on that object with the injected clock inside the transaction. Reading the in-memory cache is allowed in the transaction; network and `await` are not.
- All freshness, status, snapshot, SSE status recompute, and cache validation code reads `clock()`; grep for `time.time(` and `datetime.now(` in `app/` as a lint step.
- Unit-test the matrix: source age 23h59 vs 24h01, fetch age 59 s vs 61 s, future timestamp +4 s vs +6 s, price NaN/0/negative/1e10.

**Warning signs:** A mock buy test passes with exact price math only because the simulator was stopped; a trade row's `quoted_at` differs from `GET /api/watchlist` at the same instant.

**Phase to address:** Market integration (clock, predicate), enforced in Trading and idempotency.

---

### Pitfall 5: Float money handling bugs the contract explicitly forbids

**What goes wrong:** Buying power granted by tolerance, positions deleted below an epsilon, "Sell all" leaving a residual or being rejected, NaN accepted by an inverted comparison, silent no-op cash updates.

**Why it happens (specific to this contract):**
- A guard written as the negation of the reject case, `if not (cost > cash): proceed`, lets NaN through, because NaN compares False in both directions. Write every guard as a positive assertion on the allowed case: `if not (math.isfinite(cost) and 0 < cost <= cash): reject`.
- `cash - cost == cash` for tiny cost or huge cash is a silent no-op [VERIFIED: `1e16 + 1.0 == 1e16`]. The contract requires rejecting an operation that leaves a changed value numerically unchanged: compare `new_cash != cash` and `new_qty != qty` after computing.
- Summation: `sum([0.1]*10)` happened to give 1.0 here, but use `math.fsum` for valuation as the contract says (stable summation) [VERIFIED fsum available/behaves].
- Exact full liquidation (`requested == held`) only works if the frontend sends the full-precision quantity. A formatted 8-decimal string/`toFixed(8)` does not round-trip [VERIFIED: `float("%.8f" % 0.123456789) != 0.123456789`], leaving a residual or exceeding the holding. The "Sell all" control must send the number from the API response untouched. JS `JSON.stringify` and Python `json` both round-trip doubles exactly.
- Partial-sell residuals such as 5.5e-17 shares are legitimate and must stay. The UI shows the `<0.00000001` cue and Sell all still works.
- SQLite stores NaN as NULL [KNOWN]; a NOT NULL column catches it, but validate finite before any bind.
- Percent fields: frontend recomputation vs backend `pnl_percent` differ in the last ulps; assert with tolerance in tests, never display-round before arithmetic.

**How to avoid:** Pure functions `compute_buy(cash, pos, quote, qty)` / `compute_sell(...)` returning new values or a typed rejection, property-tested with Hypothesis-style edge values (1e-300, 1e12, 1e9 price, 0.1+0.2 sequences) including the unchanged-value and exact-liquidation cases. No `round()` on stored values. No tolerance constants in service code.

**Warning signs:** `round(` or `abs(a - b) < 1e-` inside `app/portfolio`; a test named "sell all" that uses a literal like `0.5` but never a value produced by prior arithmetic.

**Phase to address:** Trading and idempotency; "Sell all" encoding in Live terminal UI.

---

### Pitfall 6: Default FastAPI validation violates the error contract (and one input crashes it)

**What goes wrong:** The contract requires 422 with a string `detail` for every malformed request. Defaults give lists, wrong status codes, or a 500.

**Why it happens / evidence [all VERIFIED on FastAPI 0.128.7]:**
- Default 422 shape is `{"detail": [{type, loc, msg, input}, ...]}`, a list, not a string.
- A body containing the JSON literal `NaN` (Python's `json.loads` accepts it) makes the default 422 response itself fail to serialize (`allow_nan=False` in `JSONResponse`) and returns **500 text/plain**. The 422 handler echoes `input`.
- A 5000-digit integer returns **400** `{"detail":"There was an error parsing the body"}` (Python int-string limit), not 422.
- Lax mode accepts `true` for a float field and `"1.5"` as 1.5. Strict mode rejects both but accepts `1` for float (what you want).
- `extra="forbid"` works for bodies; unknown query parameters (DELETE `?request_id=`) are silently ignored unless the query model forbids extras.
- A model-level `strict=True` rejects a canonical UUID string in Python-mode validation (`is_instance_of`), so do not put a global strict config on models with UUID fields; use `StrictFloat`/`Field(strict=True)` on the numeric and `bool` fields, and verify a canonical UUID still validates.
- Any unhandled exception returns text/plain "Internal Server Error", not `{"detail": ...}`.
- A `text/plain` body containing valid JSON is rejected with 422 in this version (good: it also blocks the cross-site "simple request" trick).

**How to avoid:**
- Register handlers for `RequestValidationError`, `HTTPException`/`StarletteHTTPException`, and bare `Exception`, all returning `{"detail": "<string>"}`. Build the string from `loc` + `msg`; never include `input`.
- Body field types: `quantity: Annotated[float, Field(strict=True, gt=0, le=1e12, allow_inf_nan=False)]`, `side: Literal["buy","sell"]`, `ticker` custom validator, `request_id` as UUID canonicalized, `model_config = ConfigDict(extra="forbid")`. Verify rejection of: bool, numeric string, NaN, Infinity, 1e999, 5000-digit int, extra field, missing field, wrong content type, empty body, truncated JSON.
- Contract tests assert status AND that `detail` is a `str` for each case above.

**Warning signs:** A 500 in a validation test; `detail` of type list; handler code calling `jsonable_encoder(exc.errors())`.

**Phase to address:** Backend foundation (error mapping, shared types), exercised by every route phase.

---

### Pitfall 7: Ticker normalization admits non-ASCII look-alikes; regex `$` admits a trailing newline

**What goes wrong:** `^[A-Z.]{1,10}$` is the contract. `.upper()` runs Unicode case mapping before the regex, so inputs the contract should reject become valid tickers; or a Python-`re` `$` accepts `"AAPL\n"`.

**Why it happens:** [VERIFIED] `"\u0131".upper() == "I"` (dotless i), `"\u017f".upper() == "S"` (long s), `"\u00df".upper() == "SS"`, so `"aapl\u0131"` normalizes to a valid `AAPLI`. Python `re.match(r"^[A-Z.]{1,10}$", "AAPL\n")` matches; `fullmatch` and Pydantic's Rust-regex `pattern` do not.

**How to avoid:** Strip, then require `str.isascii()` BEFORE `.upper()`, then `re.fullmatch`. Use one shared `Ticker` annotated type for body, path, query and LLM actions so the hash input and the cache key are identical everywhere. Also apply it to DB-loaded and LLM-provided tickers. Test with the three look-alikes above, whitespace, newline, lowercase, `AAPL.`, empty, 11 chars.

**Phase to address:** Backend foundation (shared types), reused in Chat and LLM.

---

### Pitfall 8: SSE shutdown hang, swallowed cancellation, and blocking work in the stream generator

**What goes wrong:** `docker stop` takes the full 10 s then SIGKILLs (lifespan shutdown and cleanup never run); Ctrl+C hangs; the generator dies mid-stream on NaN and the client reconnect-loops.

**Why it happens:**
- Uvicorn stops accepting, then waits for in-flight responses; an infinite SSE response never finishes, so shutdown waits until `--timeout-graceful-shutdown` expires (default: none). [DOCS: option exists, "after this timeout the server will start terminating requests"] Whether newer uvicorn emits `http.disconnect` to streaming responses on shutdown is unclear: release notes show a change in 0.43 that other sources show reverted; the repo currently locks 0.40.0 and PyPI shows 0.55.0 (2026-11-28). Treat built-in behavior as unreliable and test it.
- The existing `_generate_events` catches `asyncio.CancelledError` and returns normally. That hides cancellation from the server task group. Re-raise it (or use `try/finally` only).
- The existing loop uses `json.dumps(..., allow_nan=False)`; any NaN reaching it raises inside the generator. Fine for the cache (validates), dangerous once REST-shaped quote fields and nullable values are added.
- Adding "recompute status once a second" and "read `state_version`/`chat_sequence` from the DB" inside each client's generator means N tabs times a sync SQLite read per second on the event loop.

**How to avoid:**
- Run uvicorn with `--timeout-graceful-shutdown 3` (or similar), exec-form `CMD`, exactly one worker, and set an app-level `shutting_down` flag from a signal-aware lifespan hook that the generator checks each loop. Acceptance test: start the container, hold two EventSource connections open, time `docker stop` (< 5 s) and assert startup recovery had nothing to finalize.
- One background broadcaster task computes `feed_status`, `state_version`, `chat_sequence` once per second (DB reads via `to_thread`) and publishes to per-client queues; clients only format and yield.
- Order on connect: `retry:` line, then the named `feed_status` event, then the first quote map. Heartbeat as a comment line (`: ping`) every 15 s. Build payloads through one function that maps non-finite to `None` before `dumps`.
- Do not use `Connection: keep-alive` tricks or compression middleware on the stream path (GZip middleware buffers SSE [KNOWN]); do not add `GZipMiddleware` globally.

**Warning signs:** "Waiting for connections to close" in logs; container exit code 137; a test suite that hangs at teardown with an open stream; SSE ticks slipping past 500 ms when a write transaction is open.

**Phase to address:** Market integration (stream.py changes), verified in Container and scripts.

---

### Pitfall 9: EventSource client misconceptions (named events, permanent failure, StrictMode, connection limit)

**What goes wrong:** `feed_status` never arrives, the indicator says "reconnecting" forever, dev builds open two streams, tabs hang.

**Why it happens / facts:**
- Named events (`event: feed_status`) never reach `onmessage`; they require `addEventListener("feed_status", ...)`. [DOCS: WHATWG spec] The plain price map arrives via `onmessage`.
- Per spec, a response whose status is not 200 or whose content type is not `text/event-stream` **fails the connection permanently** (`readyState === CLOSED`, no auto-retry); only plain network errors reconnect. [DOCS] During a backend restart the port refuses connections (retried) but any 4xx/5xx during startup (or a proxy error page in dev) kills the stream. The UI must watch `readyState` in `onerror`: CONNECTING = yellow, CLOSED = red and the app must create a new EventSource itself with backoff.
- React StrictMode (on by default in Next dev) runs effects twice: two EventSources unless the effect cleanup calls `close()`. Fast Refresh does the same on edits.
- HTTP/1.1 caps ~6 connections per origin per browser; each tab holds one SSE stream, so a 6th tab starves `fetch` calls on that origin. [KNOWN] Document the limit; optionally let non-visible tabs close their stream.
- `EventSource` cannot read response headers or bodies on error, so the client cannot distinguish a restart from a 500. Use the `feed_status` `session_id` for restart detection (as the contract does), not HTTP signals.
- Stale-quote aging must tick on a client timer; do not rely on SSE messages to trigger it (contract: quote-age timers must work while disconnected).

**How to avoid:** One module-level SSE client class (connect, close, backoff, listeners) kept outside React render; a hook subscribes in an effect with cleanup. Unit-test the state machine with a fake EventSource, including a CLOSED-after-error case.

**Phase to address:** Live terminal UI.

---

### Pitfall 10: Price-flash and re-render load from 500 ms full-map ticks

**What goes wrong:** Every row flashes every tick, the UI janks, the treemap and charts re-render twice a second, chart state resets.

**Why it happens:**
- The server resends the whole map whenever any ticker changes, and each entry carries `direction`/`change` of the *previous tick*. A client that flashes when `direction === "up"` flashes every unchanged ticker on every message. The existing core can emit an entry whose price did not change.
- Putting `prices` in `useState`/Context at the root re-renders the entire tree at 2 Hz (x2 in StrictMode dev).
- Toggling a flash class through state causes one React render per cell per change.

**How to avoid:** Hold quotes in a plain external store; components read one ticker through `useSyncExternalStore` with a memoized per-ticker snapshot (a selector returning a fresh object each call triggers "getSnapshot should be cached" infinite loops). Flash only when `price !== previousClientPrice` for that ticker; trigger it imperatively (restart a CSS animation via ref/`element.animate`) not through React state. Coalesce multiple SSE messages per animation frame. Treemap/positions subscribe to portfolio data plus a throttled valuation selector, not raw quotes. Chart series are updated imperatively from the store, outside React.

**Warning signs:** React DevTools profiler showing App re-rendering at 2 Hz; all ten rows flashing after reconnect; CPU of the tab pegged on a laptop.

**Phase to address:** Live terminal UI (store design before any panels are built).

---

### Pitfall 11: Client-side staleness computed against the browser clock, and "ignore lower state_version" misapplied

**What goes wrong:** All prices show stale at once; UI stops updating after an E2E DB reset or a backend restart onto a fresh volume; legitimate refetches are dropped.

**Why it happens:**
- Computing age as `Date.now() - quoted_at` mixes the server clock with the browser clock. It breaks with the E2E fake clock (server pinned to a fixed date), and with real drift: Docker Desktop's WSL2 VM clock is known to lag after the Windows host sleeps [KNOWN], which in Massive mode makes provider quote times look "in the future" to the backend.
- The contract says ignore a response whose `state_version` is lower than the applied one. Using `<=` drops same-version refetches that exist only to pick up new quote status; and after a DB reset (E2E fixture) or a different volume, `state_version` goes backward forever while the tab stays open.

**How to avoid:** Derive age as `(server_now_at_message - quoted_at)` plus local monotonic elapsed since that message was received (`performance.now()`); give SSE/REST responses a server `as_of`/event time or reuse `fetched_at`. Compare versions with strict `<` and reset the applied versions whenever `session_id` changes. Use Playwright's `page.clock` for browser-side aging in tests while the server clock fixture moves in lockstep.

**Phase to address:** Live terminal UI; the server-time field choice in Market integration.

---

### Pitfall 12: Cerebras strict schemas reject what Pydantic and LiteLLM emit for a discriminated union

**What goes wrong:** The real provider returns a 400 or unenforced free text for the action schema while mock mode passes every test.

**Why it happens [VERIFIED locally with LiteLLM 1.111.1; limits from Cerebras docs]:**
- `Field(discriminator="type")` over action models generates `oneOf` + `discriminator`. Cerebras strict mode does not support `oneOf`, `allOf`, `pattern`, `format`, `minItems`/`maxItems`, and (model-dependent) `minLength`/`maxLength`; unions must be `anyOf` and not at the root. Schema text is limited to 5,000 characters, depth 10; every object needs `additionalProperties: false`. [DOCS: inference-docs.cerebras.ai structured outputs]
- LiteLLM's `response_format=PydanticModel` sends the schema untouched with `strict: true`, so `pattern` (ticker), `maxLength` (message 4000), and `maxItems` (10 actions) go straight through. A plain `Union[...]` of `Literal`-typed models yields `anyOf` and no `discriminator`, which is the strict-safe shape.
- OpenRouter treats `response_format` as a soft preference unless `require_parameters: true`; if no provider supports it, the request still succeeds with the format silently not enforced. With only `order: ["cerebras"]` (the cerebras skill's snippet), `allow_fallbacks` defaults to true, so a Cerebras outage can route to another provider. [DOCS: OpenRouter provider routing]

**How to avoid:**
- Use two models: a wire model for the provider (plain `Union`, `Literal` type tags, no bounds, `extra="forbid"`, small) and the strict internal model (discriminated union, ticker pattern, quantity range, `max_length`s) that validates the response server-side. Never trust constrained decoding as validation; "validate the complete response before executing anything" is the real guard.
- `extra_body={"provider": {"order": ["cerebras"], "allow_fallbacks": False, "require_parameters": True}}`. Decide explicitly whether a Cerebras outage should fail the turn (matches the failure contract) or fall back.
- A unit test that dumps the wire schema and asserts none of `oneOf, allOf, pattern, minItems, maxItems, maxLength, format` appear and every object has `additionalProperties: false`.
- The one required manual live check (PROJECT.md) must send a message that produces an action list (for example "buy 1 AAPL and add MSFT"), not "hello", or it will not exercise the schema.

**Warning signs:** `finish_reason == "length"`, `message.content is None` (gpt-oss puts reasoning elsewhere), schema 400s only in live runs.

**Phase to address:** Chat and LLM; flag for phase-level research (live provider behavior).

---

### Pitfall 13: LiteLLM "no retries, 30 second deadline" is not what the defaults give

**What goes wrong:** A provider hiccup produces 3x the calls and up to ~90+ s of waiting while the chat lock is held; a blocking `completion()` freezes SSE.

**Why it happens:** [VERIFIED] LiteLLM's OpenAI-compatible path uses `DEFAULT_MAX_RETRIES = 2` (SDK-level retries) in addition to the separate `num_retries` knob; `litellm.num_retries` defaults to None. [DOCS: `num_retries` is LiteLLM's own loop, `max_retries` is the provider SDK's] `timeout` is a per-request/phase httpx timeout, not a total deadline. The sync `completion()` blocks the event loop for the whole call.

**How to avoid:** `await litellm.acompletion(..., num_retries=0, max_retries=0, timeout=30.0)` wrapped in `async with asyncio.timeout(30)` for the true deadline; map any exception (including `TimeoutError`, `litellm` exceptions, `ValidationError`, `finish_reason=="length"`, empty content) to the single failed-turn finalization. Pass `timeout` as a float. Check the exact-wording failure message in a test. Also keep `litellm` debug logging off and never log request headers (API key).

**Phase to address:** Chat and LLM.

---

### Pitfall 14: Chat operation cancelled or lost, leaving a `running` row that wedges the app

**What goes wrong:** A client disconnect, an exception type that bypasses `except Exception`, or shutdown cancels the handler after some actions committed. The assistant row stays `running`; the "one active chat" rule 409s every new message until a restart.

**Why it happens:**
- `asyncio.CancelledError` is a `BaseException`; `except Exception:` finalization is skipped. Middleware based on `BaseHTTPMiddleware` can cancel the endpoint when the client goes away [KNOWN]. The contract says a client timeout must not cancel the server operation.
- `asyncio.create_task()` results held only by the event loop can be garbage collected mid-run (asyncio keeps weak references) [DOCS: asyncio docs recommend holding a reference].
- Deriving "active" from an in-memory flag that is not cleared on failure, rather than from the DB state.

**How to avoid:**
- The HTTP handler starts the chat operation as a detached task stored in a module-level set (strong reference, discard on done) and awaits it via `asyncio.shield`; the operation itself runs `try/finally` so finalization always executes, with its DB work inside the finalization path.
- Derive "chat active" from `operation_requests` rows with null response (the same source recovery uses) plus an in-process lock for fast rejection; clear the lock in `finally`.
- Recovery (before the lifespan yields): one transaction per interrupted request that marks `pending` actions `skipped`, computes status, writes content and `operation_requests` response with the same JSON shape as the live path, and is idempotent when run twice. Decide and test the empty-plan case explicitly: a crash before the plan was journaled has zero actions, which the status rule would call `completed`; it should be `failed` (nothing happened, and the text says interrupted).
- Test recovery by constructing each journal state in the DB (after step 1, after step 2, after action k, before finalization) and running recovery, not by killing a process.

**Warning signs:** Any `except Exception` that is the only finalizer; chat tests that never cancel the task; a completed chat whose stored response differs in shape from the live one.

**Phase to address:** Chat and LLM.

---

### Pitfall 15: StaticFiles `html=True` shadows API 404s, and Next export routes do not map to files

**What goes wrong:** `GET /api/typo` returns an HTML page with 404; the frontend `fetch().json()` throws a parse error instead of seeing `{"detail": ...}`. Deep links 404. The app crashes at import when `static/` does not exist.

**Why it happens [VERIFIED with Starlette 0.52.1]:**
- With `html=True` and a `404.html` present (Next's export emits one), any unmatched path, including `/api/nope`, returns the Next 404 page with `text/html`.
- `html=True` serves `/about` only from `about/index.html`; Next emits `about.html` unless `trailingSlash: true`. A single-page app avoids this, but any extra route breaks silently. [DOCS: Next static export file layout]
- `StaticFiles(directory="static")` is resolved against the process working directory and raises `RuntimeError` at construction if missing (local dev, unit tests, CI without a frontend build).

**How to avoid:** Register all `/api` routers, then an `/api/{path:path}` catch-all that returns the JSON 404 (and 405) in the contract shape, then mount static last. Use an absolute path from `Path(__file__)` and either skip the mount when the directory is absent or use `check_dir=False`. Keep one page (no client routing) or set `trailingSlash: true`. The Docker smoke test asserts `/api/nope` is `application/json`.

**Phase to address:** Backend foundation (error catch-all) and Container and scripts (smoke check).

---

### Pitfall 16: Next dev proxy configuration conflicts with static export

**What goes wrong:** `npm run dev` cannot reach the API, or the dev server errors on startup.

**Why it happens:** `rewrites`, `redirects`, `headers` are unsupported with `output: "export"`, and using them in `next dev` errors. [DOCS: Next static exports, "Unsupported Features"] The contract assumes same-origin `/api/*`. Dev servers also buffer streamed responses when compression is on [KNOWN].

**How to avoid:** In `next.config.ts`, set `output: "export"` only for `NODE_ENV === "production"` and add the dev-only `rewrites()` to `http://127.0.0.1:8000` otherwise (with `compress: false`); or, simpler, point dev EventSource and fetch directly at the backend port through one `API_BASE` constant defaulting to `""`. Do not add CORS to the backend; the contract says none. Also `images: { unoptimized: true }` or avoid `next/image`.

**Phase to address:** Live terminal UI (project scaffold).

---

### Pitfall 17: Lightweight Charts v5 rules broken by tick data, snapshots, and React

**What goes wrong:** Runtime assertion errors, charts that double-render in dev, flat or smeared P&L lines, gaps that bridge.

**Facts [DOCS from the library's own skill/maintainer notes, current v5 line]:**
- Series times must be strictly ascending and unique; time is `UTCTimestamp` in **seconds**. `update(point)` appends if `time > last` and replaces if equal; an older time throws. `setData` on every tick resets the visible range.
- Gaps are whitespace points (`{ time }` only); `null`/`NaN` values are invalid.
- v5 API: `chart.addSeries(LineSeries, opts)` (not `addLineSeries`), markers/watermarks are primitives. Create once in an effect, `chart.remove()` in cleanup, `autoSize: true`, client-only code (dynamic import or effect-only).

**Specific traps in this plan:**
- Two P&L snapshots can be less than one second apart (startup registration snapshot plus the "first fully priced" extra snapshot). Converted to second-resolution times they collide and `setData` throws. Dedupe per second keeping the later point before `setData`.
- 500 ms ticks produce two points per second. Use the client arrival time floored to seconds and `update()`; skip a point whose second is lower than the last (never throw); do not use the server `quoted_at` (Massive end-of-day mode repeats the same timestamp for hours).
- Session boundaries and invalid valuations are whitespace points; one whitespace point per boundary is enough to break the line. Label boundaries with a primitive or HTML overlay, not a series marker.
- StrictMode double-invokes effects: without `chart.remove()` two canvases stack in the same container. Ten sparklines plus a main chart means ten ResizeObservers; create them once and reuse across ticker selection (call `setData` from the bounded buffer when the selection changes).
- A container with zero height at mount yields an invisible chart; give the wrapper an explicit height.
- Time labels render in UTC; use a `localization.timeFormatter` if local time is desired (no timezone option exists).

**Phase to address:** Charts and portfolio visualization; the dedupe helper should be a pure, unit-tested function.

---

## Moderate Pitfalls

### Pitfall 18: Unhandled background-task failures silently stop snapshots or reconciliation

**What goes wrong:** One exception in the 30 s snapshot loop or 5 s reconciler kills the task silently; history stops, subscriptions never recover, health stays "ok".
**Prevention:** The loop body goes in `try/except Exception: log` inside the `while`, retrying next iteration; keep task references; cancel and await them in lifespan shutdown. Test by invoking one iteration directly (as the plan says) and one iteration that raises. Report reconciler failures in `feed_status = degraded`. Do DB work with `to_thread`.
**Phase:** Market integration (reconciler), Valuation and history (snapshots).

### Pitfall 19: Timestamp format drift breaks ordering and the contract

**What goes wrong:** `datetime.isoformat(timespec="milliseconds")` yields `+00:00`, not `Z` [VERIFIED]; microsecond variants and unpadded fractions break lexicographic ordering that `(recorded_at, id)` sorts rely on.
**Prevention:** One `utc_ms(dt)` helper producing fixed-width `YYYY-MM-DDTHH:MM:SS.mmmZ` used for DB writes, REST, and snapshots; everything flows from the injected clock. Chat ordering uses `sequence`, not timestamps. Add a regex contract test over every response.
**Phase:** Backend foundation.

### Pitfall 20: Massive free-plan (end-of-day) mode is never tradable on weekends

**What goes wrong:** The EOD source stamps quotes at 16:00 US/Eastern of the session day (see `massive_client.py`), so with the 24 h source-age rule everything is `stale` from Saturday 16:00 until the market reopens; demos show "Trading disabled" with a healthy feed.
**Prevention:** This follows the contract; surface the reason in the UI ("market closed, quote older than 24 hours") and state it in the README; keep simulator the default. Not verifiable live (PROJECT.md accepts this).
**Phase:** Market integration (messaging), Live terminal UI.

### Pitfall 21: Multi-tab sync produces refetch storms or overwrites in-flight UI

**What goes wrong:** Every chat journal write raises `chat_sequence`, so a tab refetches `/api/chat` mid-request and replaces its optimistic "loading" bubble; each state bump triggers two refetches (portfolio and watchlist) per tab; the initiating tab refetches its own mutation.
**Prevention:** Coalesce refetches (single in-flight, trailing run); apply a refetched chat list only if it contains a sequence not yet rendered or a status change; skip refetch when the event's `state_version` equals the one just applied from a mutation response; key chat messages by `id`.
**Phase:** Live terminal UI, Chat and LLM.

### Pitfall 22: Unauthenticated localhost trading API reachable from any visited website

**What goes wrong:** A malicious page can POST to `http://localhost:8000` (CSRF) or use DNS rebinding so the browser treats an attacker domain as same-origin, then trade and spend LLM credits.
**Prevention:** Keep the loopback-only publish. Add `TrustedHostMiddleware(allowed_hosts=["localhost","127.0.0.1"])` and reject mutating requests whose `Origin` is present and not the app origin. JSON-only bodies with strict content-type already stop simple-form CSRF (text/plain was rejected [VERIFIED]). Never add `CORSMiddleware("*")`. Include in the smoke test.
**Phase:** Backend foundation. (Confidence MEDIUM on DNS rebinding applicability; the mitigation is cheap.)

### Pitfall 23: Secrets and the Windows venv leak into the image

**What goes wrong:** `COPY . .` bakes `.env` (contains the OpenRouter key) and the Windows `backend/.venv` (1,600 files of Windows binaries) into the image; the Linux container then imports Windows packages or the build is huge.
**Why it happens:** There is currently no `.dockerignore`, and `backend/.venv` exists on this machine. [VERIFIED: directory present, no `.dockerignore`]
**Prevention:** `.dockerignore` before the first Dockerfile: `.env`, `.env.*`, `!.env.example`, `**/.venv`, `**/node_modules`, `**/.next`, `frontend/out`, `.git`, `db/`, `*.db*`, `.claude`, `.codex`, `.planning`, `planning`, `**/__pycache__`. CI check: `docker build` then `docker run --rm finally ls -a /app` shows no `.env`; layered history shows no key.
**Phase:** Container and scripts.

### Pitfall 24: Two `.env` parsers with different rules

**What goes wrong:** Production uses `docker run --env-file .env`; local dev uses `uv run --env-file ../.env`. A file that works for one breaks the other: Docker keeps quotes literally and does not support inline comments (`# ...` after a value becomes part of the value), while dotenv-style parsers strip quotes and comments. [DOCS: Docker run reference on comments; KNOWN: docker/cli#3630 on quotes] A key of `"sk-or-..."` (quoted) is sent with quote characters and the provider rejects it; `MASSIVE_API_KEY=` empty is correctly treated as unset, but `MASSIVE_API_KEY=""` is a two-character non-empty key under Docker and flips the app into Massive mode.
**Prevention:** `.env.example` documents "no quotes, no inline comments, no spaces around =". Treat whitespace/quote-only values as empty in the config loader (`.strip().strip('"\'')`) for `MASSIVE_API_KEY`. E2E passes explicit `-e MASSIVE_API_KEY=` (with the `=`; without it Docker copies the host variable). Check `LLM_MOCK` as `.lower() == "true"`.
**Phase:** Container and scripts, Market integration (config).

### Pitfall 25: CRLF line endings corrupt shell scripts and entrypoints on Windows

**What goes wrong:** `start_mac.sh` committed or checked out with CRLF fails with `bad interpreter: /bin/bash^M`; the same for any shell entrypoint copied into the image.
**Why:** `core.autocrlf=true` here and no `.gitattributes`. [VERIFIED]
**Prevention:** Add `.gitattributes` with `*.sh text eol=lf`, `Dockerfile text eol=lf`, `*.ps1 text eol=crlf` (or leave PowerShell alone), `*.py text eol=lf`. Avoid a shell entrypoint entirely (exec-form `CMD`). Add a test that greps scripts for `\r`.
**Phase:** Container and scripts (first commit that adds scripts).

### Pitfall 26: Docker named volume permissions and the wrong volume type for SQLite WAL

**What goes wrong:** If the container runs as non-root, a fresh named volume mounted at `/app/db` can be root-owned and SQLite cannot create `finally.db`/`-wal`/`-shm`. Bind-mounting a Windows path to `/app/db` puts SQLite on a network-style filesystem where WAL's shared-memory file is unreliable. Backing up only `finally.db` loses committed data still in the `-wal` file.
**Prevention:** Keep the named volume (as specified). If a non-root user is used, `mkdir -p /app/db && chown app:app /app/db` in the image before the volume is first mounted (Docker initializes an empty named volume from the image path). Ignore `*.db-wal` and `*.db-shm` in `.gitignore`. The smoke test writes a trade, `docker restart`s, and checks persistence.
**Phase:** Container and scripts.

### Pitfall 27: Signals, PID 1, and `uv run` in the container CMD

**What goes wrong:** `CMD ["uv", "run", ...]` adds a wrapper process and may sync or fetch at runtime; SIGTERM may not reach uvicorn, producing the 10 s `docker stop` delay and unclean exits.
**Prevention:** Build with `uv sync --frozen --no-dev` (and `--no-install-project` in a cached layer first), then `CMD [".venv/bin/uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1", "--timeout-graceful-shutdown", "3"]` or `uv run --no-sync`. `--frozen` fails if `uv.lock` is stale: `pyproject` still says `requires-python >=3.12` while the plan pins 3.13; fix before the Dockerfile exists.
**Phase:** Container and scripts.

### Pitfall 28: Windows PowerShell and Git Bash script behavior

**What goes wrong:**
- `.ps1` scripts will not run under the default Restricted execution policy; document `powershell -ExecutionPolicy Bypass -File scripts/start_windows.ps1` [KNOWN].
- PowerShell does not stop on a native command's non-zero exit; every `docker` call needs a `$LASTEXITCODE` check. Windows PowerShell 5.1 with `$ErrorActionPreference = "Stop"` turns docker's stderr progress output into a terminating error when redirected [KNOWN]; PowerShell 7.4+ has `$PSNativeCommandUseErrorActionPreference`.
- Working directory: `--env-file .env` resolves against the caller's cwd; start with `Set-Location (Join-Path $PSScriptRoot "..")`.
- Git Bash (the shell tool agents use on this machine) rewrites leading-slash arguments to `C:/Program Files/Git/...`, which breaks `-v` and container paths; prefix `MSYS_NO_PATHCONV=1` for docker commands run there. [KNOWN]
- Idempotence: `docker rm -f finally` exits non-zero when absent (ignore); decide "build if not built" with `docker image inspect finally`; opening the browser immediately shows a refused-connection page, so poll `/api/health` first.
- Port 8000 can be inside a Windows excluded port range (Hyper-V/WinNAT) [KNOWN]; detection: `netsh int ipv4 show excludedportrange protocol=tcp`; make the port a variable.
**Prevention:** Keep scripts ASCII-only (Windows PowerShell 5.1 misreads UTF-8 without BOM), and add a real clean-machine run of `start_windows.ps1` to the smoke checklist (macOS script is unverified by decision).
**Phase:** Container and scripts.

### Pitfall 29: E2E fixtures that ship in the production image, or a fake clock that only half works

**What goes wrong:** A `TEST_MODE=true` flag enables `/api/test/*` in the same image users run; or the deterministic market source works but the snapshot loop, SSE status recompute, or browser still use real time.
**Prevention:**
- Build the fixture into a separate Docker target (`--target e2e`) with its own entrypoint module (`app.e2e_main:app` wraps the prod app and adds the control router); the prod target does not contain the module and the smoke test asserts `/api/test/reset` returns the JSON 404 and the module is absent. Never gate on an env var in the prod image.
- The fixture exposes: set quote (with quoted_at), advance clock, run one snapshot iteration, reset DB (new `session_id`, versions back to 0), drop all SSE connections, and restart-in-place. The fake clock must feed the same `clock()` used by freshness, snapshots, and `feed_status` recompute; asyncio sleeps stay real, so loops must be callable once on demand.
- The Playwright fixture passes `-e LLM_MOCK=true -e MASSIVE_API_KEY=` explicitly and never relies on the host `.env`.
- Isolation note: a fresh volume per scenario is slower than an in-process reset; prefer the reset endpoint inside the e2e target and reserve volume recreation for restart scenarios.
**Phase:** E2E harness, with hooks designed in Market integration (injectable clock, source) so no later refactor is needed.

### Pitfall 30: Playwright against a streaming app

**What goes wrong:** `waitForLoadState("networkidle")` never settles (open SSE); assertions on 500 ms flash classes are flaky; `localhost` vs `127.0.0.1` adds delay or refusals because the container publishes IPv4 loopback only; shared state across tests.
**Prevention:** Use web-first assertions that auto-wait on visible text, never `networkidle`. Assert flash by price text and direction glyph, not CSS class timing (disable animations in the E2E build). Use `http://127.0.0.1:8000` as baseURL (contract text says localhost; keep the container publish on 127.0.0.1 and align). `workers: 1`, `fullyParallel: false`. For SSE reconnection, have the fixture sever connections server-side rather than `context.setOffline` (which does not model a backend restart). Two-tab test uses two pages in one context.
**Phase:** E2E harness.

### Pitfall 31: Tests that cannot run, or that leak state between cases

**What goes wrong:** `fastapi.testclient.TestClient` raises because `httpx` is not installed [VERIFIED: ModuleNotFoundError]; module-level `PriceCache`/tasks leak across tests; lifespan never runs without `with TestClient(app)`; pytest-asyncio function-scoped loops close under tasks created at import.
**Prevention:** `uv add --dev httpx` first. Build the app in a `create_app(settings, clock, source)` factory (no module-level singletons besides `app = create_app()`); tests pass a fake source and in-memory/tmp DB; always use `with TestClient(...)` or `httpx.ASGITransport` plus a lifespan manager.
**Phase:** Backend foundation.

---

## Minor Pitfalls

### Pitfall 32: Existing core adjustments that break the 101 passing tests
Changing `PriceUpdate`/`PriceCache.update()` (adding `quoted_at`/`fetched_at`, clock, baseline) will fail existing tests wholesale. Change in small increments, keep `timestamp` as a derived alias, update tests in the same commit, and run `uv run pytest` after each step. The existing `PriceCache.update` rejects a quote only if strictly older than the cached one, so repeated identical quotes advance `fetched_at` only if the code explicitly updates it; add a test for "same quote, new fetched_at".

### Pitfall 33: Static asset caching and rebuild confusion
Starlette sends ETag/Last-Modified for static files; hashed `_next/static` assets are safe, `index.html` is the risk after a rebuild without restarting the container. Always rebuild the image; do not bind-mount `static/` in dev unless intended.

### Pitfall 34: Windows MIME registry for local (non-Docker) runs
Python's `mimetypes` reads the Windows registry; a machine with a wrong `.js` mapping serves scripts as `text/plain` and the browser refuses them [KNOWN]. The Docker path is unaffected; if local static serving is used, register `.js`/`.css` explicitly.

### Pitfall 35: `useSyncExternalStore` and Tailwind dark theme details
Selector snapshots must be referentially stable; Tailwind classes built from string concatenation are purged in production builds. Use full class names (or a safelist) for flash up/down colors.

---

## Technical Debt Patterns

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|----------|-------------------|----------------|-----------------|
| One shared sqlite3 connection with `check_same_thread=False` | Avoids thread errors quickly | Transactions leak between requests [VERIFIED]; corrupts atomicity guarantees | Never |
| Legacy `isolation_level` mode | Familiar defaults | SELECT is outside the transaction; `rollback()` semantics differ | Never for write paths |
| Default FastAPI 422 | Zero code | Wrong shape; NaN input returns 500 [VERIFIED] | Never |
| Pydantic discriminated union passed directly as `response_format` | Concise | Strict provider rejects `oneOf`/`pattern`/`maxItems` [VERIFIED] | Never (use wire model plus internal model) |
| Mock-mode-only LLM testing | Fast, deterministic | Hides provider schema and routing failures | Only in CI, with one live check retained |
| Root-level React state/Context for prices | Easy to write | 2 Hz full-tree re-renders | Never; fix before panels multiply |
| Test controls behind an env flag in the prod image | One image to build | Trading/reset endpoints in users' containers | Never |
| `time.time()` sprinkled in services | Convenient | Fake-clock tests silently disagree with REST/SSE | Never after the clock exists |
| Hand-written `.sh` with CRLF on Windows | Edits in any editor | `bad interpreter` on mac/Linux | Never; add `.gitattributes` first |
| Skipping `.dockerignore` until "later" | Faster first build | `.env` and Windows `.venv` baked into layers | Never |

## Integration Gotchas

| Integration | Common Mistake | Correct Approach |
|-------------|----------------|------------------|
| LiteLLM to OpenRouter | Assume `timeout=30` and `num_retries=0` mean one 30 s attempt; SDK still retries twice [VERIFIED] | `max_retries=0`, `num_retries=0`, `asyncio.timeout(30)`, `acompletion` |
| OpenRouter to Cerebras | Only `order: ["cerebras"]`: fallbacks on, response_format a soft hint [DOCS] | Add `allow_fallbacks: false`, `require_parameters: true` |
| Cerebras strict schema | Pydantic default schema (`oneOf`, `pattern`, `maxItems`) [VERIFIED] | Separate strict-safe wire model; validate again server-side |
| uvicorn | No graceful-shutdown timeout; infinite SSE blocks exit [DOCS] | `--timeout-graceful-shutdown`, shutdown flag in the generator, test `docker stop` time |
| EventSource | `onmessage` for named events; assume auto-retry on all errors [DOCS] | `addEventListener("feed_status")`; recreate on `readyState === CLOSED` |
| Lightweight Charts v5 | v4 API (`addLineSeries`), `null` for gaps, ms times, `setData` per tick [DOCS] | `addSeries(LineSeries)`, whitespace points, seconds, `update()` |
| Next export | `rewrites` for dev proxy [DOCS: unsupported] | Conditional config or direct `API_BASE` |
| Starlette StaticFiles | Mounted `/` with `html=True` swallows unknown `/api/*` as HTML [VERIFIED] | Explicit `/api/{path:path}` JSON 404 before the mount |
| Docker `--env-file` | Quoted values, inline comments [DOCS/KNOWN] | Unquoted `KEY=value`, loader strips stray quotes |
| Massive (Polygon) free plan | Treat EOD close as a live quote | Contract's 24 h rule marks it stale on weekends; explain in UI |

## Performance Traps

| Trap | Symptoms | Prevention | When It Breaks |
|------|----------|------------|----------------|
| Sync sqlite in `async def` or SSE generator | SSE stalls while a write holds the lock | `def` handlers / `to_thread`; one broadcaster does the 1 Hz DB read | First concurrent trade plus open stream |
| Per-client generator doing JSON + DB + status | CPU grows with tabs | One broadcaster, per-client queue | 3+ tabs (modest) |
| `setData` on each tick | Chart scroll jumps, high CPU | `update()` with monotonic time guard | Immediately (500 ms ticks) |
| 10 sparklines plus main chart each own ResizeObserver and re-create on render | Layout thrash | Create once; update imperatively | Dev StrictMode first |
| Unbounded price buffers | Memory growth over hours | 1,000 points per ticker, 100 symbols LRU (contract) | After ~8 minutes at 2 Hz per ticker |
| Treemap recompute at 2 Hz | Jank | Throttle valuation selector to 1 Hz; layout is a pure memoized function of positions + prices rounded to cents | Many holdings |
| `litellm` import cost | Slow cold start, large image | Import lazily inside the chat module, not at app import; skip import in mock mode if startup time matters | Every start |

## Security Mistakes

| Mistake | Risk | Prevention |
|---------|------|------------|
| `.env` copied into build context | OpenRouter key in image layers | `.dockerignore` (Pitfall 23) |
| No Host/Origin check on a no-auth trading API | CSRF / DNS rebinding trades and LLM spend | `TrustedHostMiddleware` plus Origin check on mutations (Pitfall 22) |
| `-p 8000:8000` instead of `127.0.0.1:8000:8000` | App exposed on LAN with no auth | Scripts hardcode the loopback mapping; smoke test checks `docker port` |
| Logging full LiteLLM requests or exceptions | API key or portfolio data in logs | Keep debug logging off; log error class and request_id only |
| Echoing validation `input` back in 422 | Reflects NaN (500) and large payloads | String-only `detail` without `input` (Pitfall 6) |
| Trusting model-supplied tickers/quantities | Bad plan executes | Same shared types and service validation as REST; backend-only IDs and outcomes |
| Test endpoints in production image | Anyone local can reset or set prices | Separate build target (Pitfall 29) |

## UX Pitfalls

| Pitfall | User Impact | Better Approach |
|---------|-------------|-----------------|
| Color-only gain/loss and connection state | Fails the stated accessibility baseline | Arrow/sign glyphs plus text labels; status dot has a text label |
| Flash on every tick or on reconnect | Visual noise, looks broken | Flash only on price delta |
| Showing zero or last price as total when a holding is stale | Misleading valuation (contract forbids) | Null total with "stale/unavailable" text; table keeps all rows |
| "Sell all" uses a rounded display string | Residual dust or `insufficient_shares` | Send the raw API number |
| Buy button enabled for an unavailable/stale ticker | Guaranteed 400 | Disable with a reason tooltip/text; server stays authoritative |
| Mutation control not disabled while pending | Double submit (idempotency masks it but UX confusing) | Disable and show pending text; new UUID per user action, reused only for the one network retry |
| Chat shows the model's pre-execution claim | User believes a rejected trade executed | Render only backend-generated summary and per-action results |
| Simulator restart looks like a market crash | Confusion on P&L chart | Gap plus labeled session boundary and the explanatory note (contract) |
| Header total flickers between value and null | Looks buggy | Debounce transitions for ~1 s only for display of "pricing..." not for correctness |

## "Looks Done But Isn't" Checklist

- [ ] **Write transactions:** `conn.in_transaction` is False after every error path; a lock-timeout test returns 503 with no row in `operation_requests`.
- [ ] **Idempotency:** same-ID race test (two connections, barrier) yields one trade and identical bodies; request ID spelled uppercase/no-dash replays the same result.
- [ ] **Validation matrix:** bool, numeric string, NaN, Infinity, 1e999, 5000-digit int, extra field, wrong content type, empty body, truncated JSON, ticker look-alikes all return 422 with a string `detail`; none return 500.
- [ ] **Unknown API path:** `/api/nope` returns JSON 404 from the built image, not HTML.
- [ ] **SSE contract:** `feed_status` is the first event on every connection (including zero tracked tickers); heartbeat at 15 s; `docker stop` completes in under 5 s with a stream open.
- [ ] **Reconnect behavior:** killing the container flips the indicator to yellow then green after restart, and the new `session_id` clears caches (manual and E2E).
- [ ] **Price flash:** unchanged tickers do not flash after a message that changed other tickers.
- [ ] **Charts:** startup plus first-priced snapshots less than 1 s apart render without an assertion; dev StrictMode shows one canvas per container.
- [ ] **Real provider:** one live chat that produces an action list through Cerebras succeeded with the production wire schema; a schema-lint unit test exists.
- [ ] **Chat recovery:** each journal state (after user/assistant insert, after plan, after action k, before finalize) recovers to a finalized message and replays on same-ID retry; an empty-plan crash is `failed`.
- [ ] **Container hygiene:** no `.env`, no `.venv`, no `node_modules` in the image; non-root can write `/app/db`; one uvicorn worker; `docker port` shows 127.0.0.1 only.
- [ ] **Scripts:** run twice in a row without error; fail loudly with a non-zero exit when Docker is down; no `\r` in `.sh`; ASCII-only `.ps1`.
- [ ] **E2E isolation:** prod image has no test routes; scenario reset yields session_id change and version reset without a browser reload issue.
- [ ] **Timestamps:** every REST timestamp matches `^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$`.

## Recovery Strategies

| Pitfall | Recovery Cost | Recovery Steps |
|---------|---------------|----------------|
| Wrong transaction mode discovered late | MEDIUM | Introduce `write_tx()`, replace all `conn.commit()` calls, rerun atomicity and concurrency tests |
| Duplicate trades from racy idempotency | HIGH | Add UNIQUE guards already in schema; migrate logic into the locked transaction; audit trades table for duplicate `(request_id)` |
| Provider schema rejected live | LOW | Switch to wire model; add schema-lint test; rerun live check |
| `running` chat rows wedged | LOW | Restart (recovery finalizes); then fix cancellation shielding |
| `.env` or `.venv` in an image | MEDIUM | Rotate the OpenRouter key, add `.dockerignore`, rebuild, delete old images |
| CRLF scripts | LOW | `.gitattributes`, `git add --renormalize .` |
| Test routes shipped | MEDIUM | Split build targets; republish; rotate nothing (local app) |
| Frontend re-render storm | MEDIUM | Move prices to the external store; touch every consumer |
| Snapshot loop died silently | LOW | Wrap loop body; history gap is acceptable and shown as a gap |

## Pitfall-to-Phase Mapping

| Pitfall | Prevention Phase | Verification |
|---------|------------------|--------------|
| 1, 2 sqlite transaction mode and threading | Backend foundation | `write_tx` unit tests; injected-failure test asserts `in_transaction` False; concurrent writers on separate connections |
| 3 idempotency races | Trading and idempotency | Barrier test, canonical ID/hash tests, 503 not stored |
| 4 single quote capture and one clock | Market integration, Trading and idempotency | Fake-clock freshness matrix; trade quote timestamps equal captured quote |
| 5 float rules | Trading and idempotency | Edge-value tests: unchanged cash, exact liquidation, NaN guards, residuals |
| 6 validation and error shape | Backend foundation | Parametrized contract test over the full malformed-input matrix |
| 7 ticker normalization | Backend foundation | Look-alike/newline cases in the shared type's tests |
| 8 SSE shutdown and generator hazards | Market integration, verified in Container and scripts | Timed `docker stop` with open streams; NaN payload test |
| 9 EventSource client | Live terminal UI | Fake-EventSource state machine tests; Playwright reconnect scenario |
| 10 re-render load and flash | Live terminal UI | Profiler check at 2 Hz; unit test flash only on delta |
| 11 browser clock and version guard | Live terminal UI | Tests for server-time aging, strict `<`, reset on session change |
| 12, 13 LLM schema, retries, deadline | Chat and LLM (research flag) | Schema-lint test; timeout test with a hanging fake; live action-list check |
| 14 chat cancellation and recovery | Chat and LLM | State-by-state recovery tests; same-ID replay |
| 15, 16 static serving and Next dev proxy | Backend foundation, Live terminal UI scaffold | `/api/nope` JSON; `npm run dev` reaches API and SSE |
| 17 chart rules | Charts and portfolio visualization | Pure dedupe/gap-builder unit tests; StrictMode manual check |
| 18 background task failure | Market integration, Valuation and history | One-iteration-raises test; health shows degraded |
| 19 timestamp format | Backend foundation | Regex contract assertion |
| 20 weekend staleness messaging | Market integration, Live terminal UI | Text cue test with fake clock at +25 h |
| 21 multi-tab refetch | Live terminal UI, Chat and LLM | Two-page Playwright scenario with a chat in flight |
| 22 Host/Origin checks | Backend foundation | Request with foreign Host header returns 400/403 |
| 23-28 container, env, CRLF, volume, signals, scripts | Container and scripts | Clean-container smoke check; script re-run; `docker history` inspection |
| 29, 30 E2E determinism and Playwright | E2E harness | Prod image lacks fixtures; scenario passes with `workers: 1` repeatedly |
| 31 test harness readiness | Backend foundation | `uv add --dev httpx`; app factory with injected clock/source |

## Phase-Level Research Flags

- **Chat and LLM:** needs a short spike against the live provider (schema acceptance, `reasoning_effort`, token limits, fallback decision) before planning.
- **Container and scripts:** needs a hands-on pass on this Windows host (Docker daemon was not running during this research; every Docker/PowerShell claim above is DOCS/KNOWN, not tested here).
- **E2E harness:** design the test target and clock/source injection points during Market integration planning, otherwise the harness forces a refactor later.
- Standard patterns, unlikely to need research: trading math, REST routes, positions table, treemap layout.

## Sources

- Local experiments (2026-11-29) in the backend venv: sqlite3 `autocommit`/`isolation_level` behavior, cross-thread use, deferred upgrade, Pydantic strict vs lax, NaN/huge int/UUID forms, ticker Unicode case mapping, FastAPI 422/404/500 behavior with `StaticFiles(html=True)`, Pydantic/LiteLLM schema emission for a discriminated union, LiteLLM `DEFAULT_MAX_RETRIES`. HIGH.
- Cerebras structured outputs (strict-mode supported/unsupported keywords and limits): https://inference-docs.cerebras.ai/capabilities/structured-outputs.md . HIGH.
- OpenRouter provider routing (`order`, `allow_fallbacks`, `require_parameters`, soft `response_format`): https://openrouter.ai/docs/guides/routing/provider-selection . HIGH.
- LiteLLM retries (`num_retries` vs `max_retries`): https://docs.litellm.ai/docs/routing and https://docs.litellm.ai/docs/completion/reliable_completions . MEDIUM (timeout semantics not documented; confirmed in installed source).
- Lightweight Charts v5 maintainer notes (time, whitespace, update, React cleanup, SSR): Context7 `/tradingview/lightweight-charts` (library rules and SKILL.md). HIGH.
- WHATWG HTML Standard, Server-sent events (status/content-type failure, named events): https://html.spec.whatwg.org/multipage/server-sent-events.html . HIGH.
- Next.js static exports (unsupported features, file layout, 404.html): https://nextjs.org/docs/app/guides/static-exports (last updated 2026-08-09). HIGH.
- Uvicorn settings (`--timeout-graceful-shutdown`): https://uvicorn.dev/settings/ ; releases: https://github.com/Kludex/uvicorn/releases (latest 0.55.0, 28 Nov). The 0.43 shutdown-disconnect change and its apparent revert were not reconciled. MEDIUM.
- Docker run reference (`--env-file`, no inline comments): https://docs.docker.com/reference/cli/docker/container/run/ ; quote handling issue docker/cli#3630 (https://github.com/docker/cli/issues/3630) and compose#8388. MEDIUM.
- Git Bash path conversion for Docker (`MSYS_NO_PATHCONV=1`): community guides and https://github.com/moby/moby/issues/12751 . MEDIUM.
- Repo state checked: `D:/projects/finally/backend/app/market/stream.py`, `cache.py`, `massive_client.py`, `pyproject.toml`, `core.autocrlf=true`, no `.gitattributes` or `.dockerignore`, `backend/.venv` present.

---
*Pitfalls research for: local AI trading workstation (FastAPI/SSE/SQLite/Next export/Docker on Windows)*
*Researched: 2026-11-29*
