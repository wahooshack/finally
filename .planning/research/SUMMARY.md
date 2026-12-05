# Project Research Summary

**Project:** FinAlly (Finance Ally), AI trading workstation
**Domain:** Local single-user AI trading workstation (FastAPI + SSE + SQLite WAL, Next.js static export, LiteLLM/OpenRouter chat that executes trades)
**Researched:** 2026-11-29
**Confidence:** MEDIUM-HIGH overall. Backend structure and SQLite/FastAPI idioms HIGH (verified locally); frontend store layout MEDIUM; chat provider path LOW until one live call is made.

## Executive Summary

FinAlly is a single-process, single-user, loopback-only trading simulator. One uvicorn worker owns an in-memory price cache, market feed, reconciler and snapshot loop; SQLite (WAL) holds state; SSE pushes prices; a statically exported Next.js app is served by FastAPI; LLM chat journals every executed action. Experts keep each transaction as one synchronous function (`BEGIN IMMEDIATE`, no awaits inside, one connection per call via `asyncio.to_thread`), route REST and chat through one shared trade service, and inject a clock into every timer and freshness check so rules are testable.

Recommended approach: vertical slices in the order the project asked for (live terminal, then trading, then AI). The market core exists and is tested (101 tests). Slice 1 adds the quote lifecycle, the FastAPI app, the full schema and a Docker skeleton. The full schema lands once because PLAN has no migration step. Chat comes last. Pin LiteLLM exactly. Use FastAPI native SSE.

Key risks: (1) transaction and idempotency correctness; (2) the chat provider path (Cerebras strict mode rejects Pydantic's default union; OpenRouter falls back to other providers unless routing is pinned); (3) PLAN ambiguities that must be settled before the schema is created; (4) LiteLLM supply-chain exposure on a machine holding a live OpenRouter key.

## Key Findings

### Recommended Stack
- Python 3.13 + uv (`uv sync --frozen`); raise `requires-python` and ruff target from 3.12 to 3.13.
- FastAPI 0.165.0 (floor `>=0.135.0`): native `fastapi.sse.EventSourceResponse` (named events, `: ping`, cancellation on disconnect). Starlette 1.10.0 transitive; existing 101 market tests pass on it.
- sqlite3 stdlib, not aiosqlite or an ORM: `sqlite3.connect(path, timeout=5, autocommit=True)`, explicit `BEGIN IMMEDIATE`/`COMMIT`/`ROLLBACK`, `PRAGMA foreign_keys=ON` per connection, WAL set at init. No `conn.commit()`/`rollback()` or legacy `isolation_level` on write paths.
- uvicorn 0.55.0 `[standard]`, one worker, `--timeout-graceful-shutdown 3`.
- LiteLLM exact pin (version decision in C2): `await acompletion(..., timeout=30, num_retries=0, max_retries=0)` inside `asyncio.timeout(30)`; `extra_body={"provider": {"order": ["cerebras"], "allow_fallbacks": False, "require_parameters": True}}`; `LITELLM_LOCAL_MODEL_COST_MAP=True` in the image.
- Next.js 16.4.6, React 19.3.1, TypeScript 7.0.2, Tailwind 4.3.5 (CSS-first `@theme` with PLAN colors), lightweight-charts 5.3.0 (v5 API: `addSeries(LineSeries)`, `createSeriesMarkers`). No ESLint (incompatible with TS 7). No `next/image`, `next/font/google`, Server Actions, or `rewrites` in the export build.
- Tests: pytest 9.2.0, pytest-asyncio 1.5.0, httpx; Vitest 5.1.2 (node env, pure logic only); Playwright 1.65.1 in `test/` with `workers: 1`, `fullyParallel: false`, Chromium only.
- Build notes: `.dockerignore` (`.env*` except `.env.example`, `**/.venv`, `**/node_modules`, `.next`, `db/`, `.git`, `.planning`, `planning`); absolute static dir from `__file__`, mounted last; full Tailwind class names; DB on the named volume, never a Windows bind mount.

### Expected Features
**Must have (table stakes; all of PLAN.md is v1):** watchlist grid with live prices, flash (green/red plus glyph, ~500 ms fade), session change % from backend baseline, per-row sparklines since page load; detail chart for selected ticker; add/remove watchlist with `^[A-Z.]{1,10}$` validation and "waiting for quote" state; buy/sell bar with inline errors mapped from codes (`not_tracked`, `insufficient_cash`, `insufficient_shares`, `quote_unavailable`, `quote_stale`, 503 "busy") and a one-line receipt (not a dialog); positions table with "Sell all" sending the exact returned quantity; header total (null unless every holding is fresh), cash, profit, connection dot with text, feed condition, source age; treemap (hand-rolled divs; size = weight, color = P&L, label in tile) and P&L line chart with $10,000 reference line, gaps and labeled reset boundaries; chat panel with persisted history, 4,000-char bound with counter, inline action results from backend data only; dark theme, glyphs beside colors, keyboard operation, 1024x768 baseline.

**Differentiators:** AI executes trades without confirmation (do not add a dialog); backend-authored completion text; ordered multi-action plans with per-action outcomes and `completed`/`partial`/`failed`; journaled chat with startup recovery; idempotent mutations via request IDs; honest valuation propagation; multi-tab sync and restart detection via `feed_status`.

**Defer (v2+ or v1.x):** trade history panel (v1.x); suggested-prompt chips (v1.x); reset portfolio, alerts, realized/day P&L, ticker search, sortable watchlist, CSV export, AI approval toggle, benchmark line.
**Refuse:** confirmation dialogs, limit orders, chat token streaming, second charting library, zero-substitution for missing quotes, auto-retry of LLM or trades, a second LLM call to summarize.

### Architecture Approach
One transaction = one synchronous function run by one `asyncio.to_thread` call on a connection opened for that call. Nothing awaits inside a transaction. The market package has no SQL; the database never imports market code. Wiring is two injected callables (`read_tracked`, `read_state`) plus `capture_quote` (in-memory cache read under a lock, no I/O; safe inside a transaction).

Major components:
1. `market/` (existing + design): `PriceCache` (clock, session baseline, quotes, version), sources, freshness predicate, `MarketData` service (feed status, reconcile every 5 s and on `nudge()`, `capture_quote`, `snapshot()`), `stream.py` (per-connection `price_events` generator).
2. `app/db/`: `connection.py` (`connect`, `write()`, `Database.call/run`, busy to 503 via `sqlite_errorname`), `schema.sql` (all PLAN section 7 tables), `init.py` (WAL, idempotent seed, prune).
3. `operations.py`: idempotency `begin`/`finish` in the same write transaction as the mutation; canonical hashing.
4. `portfolio/`: `trading.apply_trade(con, capture, ...)` shared by REST and chat (returns `Executed | Rejected`, never raises for business rejections); `valuation.py` pure, used by GET portfolio, snapshots, chat context; `service.py` wrappers.
5. `watchlist.py`, `snapshots.py` (loop ticks each second, decides by market clock; `snapshot_once()` testable directly).
6. `chat/`: `schemas.py` (strict wire model), `llm.py` (`plan()`: LiteLLM or mock), `context.py` (32,000-char bound), `journal.py` (four writes plus recovery), `runner.py` (shielded task), `summary.py`.
7. `api/` routers with `extra=forbid` models and `{"detail": str}` errors; `main.py` with `create_app(...)` and lifespan.
8. Frontend: single `EventSource` owner; quote store separate from REST; bounded series buffers; versioned REST resources refusing lower `state_version`; pure `lib/` modules tested without React. Client staleness = worse of server status and local age.

Test seam: `create_app(db_path, clock, source_factory, extra_routers)`. Per-scenario isolation via fresh container/volume or fresh DB; no in-process cache reset (baselines are process-lifetime by design).

### Critical Pitfalls
1. **Wrong sqlite3 transaction mode.** Legacy `isolation_level` opens no transaction before SELECT; with `autocommit=True`, `conn.rollback()` does nothing and a failed write leaves the transaction open. Fix: one `write_tx()` with explicit SQL statements; failure-injection test asserts `conn.in_transaction` is False.
2. **Shared connection across threads/tasks** (`check_same_thread=False` lets statements land in another request's transaction). Fix: connection per operation in the worker thread; no sync SQLite in `async def` or the SSE generator.
3. **Idempotency as check-then-insert outside the lock.** Fix: lookup, hash comparison, `operation_requests` insert, mutation and stored response all in one `BEGIN IMMEDIATE`; canonical lowercase `str(uuid)`; two-connection barrier tests; never store 422/503/rolled-back responses; do store business 400s.
4. **Two price reads, two clocks.** Fix: one immutable quote per action, passed through; freshness rechecked inside the transaction with the injected clock; lint for `time.time(` and `datetime.now(` in `app/`.
5. **Float money rules.** Fix: positive-form guards (`math.isfinite(x) and 0 < x <= cash`); reject operations that leave a value numerically unchanged; `math.fsum`; no `round()` on stored values; "Sell all" sends the raw number.
6. **Default FastAPI 422/500.** Default 422 is a list, echoes `input`; literal `NaN` in body gives 500 text/plain. Fix: handlers for `RequestValidationError`, `HTTPException`, bare `Exception` returning `{"detail": "<string>"}` without `input`; strict numeric fields; validation matrix test.
7. **Ticker normalization.** `"aaplı".upper()` becomes valid `AAPLI`; `$` accepts trailing newline. Fix: strip, `isascii()` before `.upper()`, `re.fullmatch`; one shared `Ticker` type including LLM actions.
8. **Cerebras strict schema rejects Pydantic's discriminated union** (`oneOf`, `pattern`, `maxItems`, `maxLength`). Fix: wire model with plain `anyOf` of `Literal`-tagged members, `extra="forbid"`, no bounds; internal strict model validated server-side; schema-lint unit test; `require_parameters: true`.
9. **Chat cancellation leaves `running` rows** that wedge the one-active-chat rule. Fix: detached task in a strong-reference set, awaited via `asyncio.shield`; `try/finally` finalization; active-chat derived from null-response `operation_requests`; startup recovery; test each journal state directly.
10. **SSE shutdown and generator hazards.** Fix: `--timeout-graceful-shutdown 3`; re-raise cancellation; map non-finite values to null before serializing; timed `docker stop` test with two open streams.
11. **EventSource misconceptions.** Named events need `addEventListener("feed_status")`; non-200 or wrong content type closes permanently; StrictMode double-opens; ~6 connections per origin on HTTP/1.1. Fix: recreate on `readyState === CLOSED` with backoff; close in effect cleanup; one module-level client.
12. **Re-render storm / flash noise at 2 Hz.** Fix: external store with `useSyncExternalStore`; flash only on price delta, triggered imperatively; charts updated outside React.
13. **StaticFiles `html=True` swallows API 404s.** Fix: `/api/{path:path}` JSON 404 before the static mount; smoke test asserts `application/json`.
14. **Lightweight Charts v5 rules.** Unique ascending second timestamps; no `null` values; `setData` per tick resets range; same-second P&L snapshots collide. Fix: whitespace `{ time }` points for gaps and boundaries; `update()` with monotonic guard; pure dedupe helper; `chart.remove()` on cleanup.
15. **Secrets and platform hygiene.** No `.dockerignore`; Windows `backend/.venv`; Docker `--env-file` keeps quotes and inline comments; CRLF breaks `.sh`; named volume may be root-owned for non-root. Fix: `.dockerignore` first, `.gitattributes` (`*.sh text eol=lf`), unquoted `.env.example`, `chown /app/db` in image, `MSYS_NO_PATHCONV=1`, ASCII-only `.ps1`.
16. **Test routes in the production image.** Fix: separate build target; smoke test asserts test routes are JSON 404 in the prod image.

Moderate: silent death of snapshot/reconcile loops (wrap bodies, report `degraded`); timestamp format drift (use `utc_ms()` producing `...sssZ`); Massive free-plan EOD staleness every weekend (explain in UI); multi-tab refetch storms (coalesce, key by `id`); CSRF and DNS rebinding on the unauthenticated API (`TrustedHostMiddleware` plus Origin check; not in PLAN).

## Implications for Roadmap

Target: **7 phases**, in the order the project specified. Each ends runnable with tests green.

### Phase 1: Market Foundation, App Shell and Container Skeleton
- **Rationale:** Everything depends on the quote lifecycle, one clock, the DB layer and the SSE contract. Docker skeleton early because container-only problems are cheaper to find early.
- **Delivers:** clock, freshness predicate, `quoted_at`/`fetched_at`, session baseline, `feed_status` (`starting`/`healthy`/`degraded`), reconcile loop, rewritten `stream.py` (named `feed_status` first, 0.5 s quotes, 1 s status recompute, heartbeat); `app/db/` with full schema and WAL, idempotent seed; `create_app`; `/api/health`; `GET /api/watchlist`; `/api/*` JSON 404; static mount; one-worker Dockerfile with placeholder page; `.dockerignore`; `.gitattributes`; Python 3.13 floor; market tests updated in the same commits.

### Phase 2: Live Terminal in the Browser
- **Rationale:** The first visible result requested. Pure frontend plus read-only endpoints; can start against PLAN section 8 fixtures.
- **Delivers:** UI contract (`/gsd-ui-phase`) first; Next.js scaffold (export mode, Tailwind theme, PLAN colors); quote and series stores; `EventSource` client with backoff; header (connection dot, feed status, source age, market mode); watchlist with flash, sparklines, session %, selection; main chart; restart detection (`session_id` change clears caches, shows notice); Vitest for `flash`, `buffer`, `status`, `format`; Playwright smoke (fresh start, streaming, reconnect).

### Phase 3: Watchlist Mutations and Request Identity
- **Rationale:** First write path; proves WAL, `BEGIN IMMEDIATE`, idempotent replay, `state_version`, `nudge`, cross-tab sync without money math.
- **Delivers:** `operations.py`; watchlist add/remove (`added`/`unchanged`/`removed`; 404 on absent removal); `nudge()` plus 5 s reconciler with degraded status; 503 on lock timeout with no stored row; add/remove UI with `aria-live`; two-tab Playwright; barrier race tests for same-ID requests.

### Phase 4: Trading and Valuation
- **Rationale:** Depends on watchlist, freshness and idempotency; money math is pure and property-testable.
- **Delivers:** `trading.apply_trade` (ticker state, one captured quote, freshness recheck, guards, weighted average cost, exact liquidation, auto watchlist add in the same transaction, `state_version`); pure `valuation.py`; `GET /api/portfolio`, `POST /api/portfolio/trade`; trade bar with disabled-with-reason controls, positions table, header cash/total, receipts; failure-injection atomicity test; overlapping buy/sell tests across connections.

### Phase 5: Portfolio Visualization and History
- **Rationale:** Needs valuation and per-session IDs; the chart cannot be correct before snapshots record `session_id` and `market_mode`.
- **Delivers:** `snapshots.py` (startup snapshot, 30 s cadence, once-per-session first-priced extra snapshot, 7-day prune, `(recorded_at, id)` ordering); `GET /api/portfolio/history` (24 h cutoff on injected clock); treemap (pure squarified layout, unit-tested); P&L chart with reference line, whitespace gaps, boundary notes; persistence-across-restart test.

### Phase 6: AI Chat
- **Rationale:** Last; composes trade, watchlist, valuation and idempotency. Least-verified part of the stack.
- **Delivers:** chat schema and four-write journal; active-chat check via null-response rows; `chat_revision` in `feed_status`; `llm.py` mock first (PLAN 9 rules exact), then LiteLLM (lazy import, `acompletion`, deadline, no retries, provider pinned); wire/internal schema split with schema-lint test; actions through the same `apply_trade`; backend summary text; startup recovery tested per journal state; `GET`/`POST /api/chat` with 409 handling; chat panel with action cards and running state; one manual live OpenRouter check with an action-producing message.

### Phase 7: Hardening, E2E and Delivery
- **Delivers:** test-only E2E fixture in a separate build target (see C1), deterministic scripted source and controlled clock; Playwright scenarios from PLAN 12 (`workers: 1`, web-first assertions, `127.0.0.1` baseURL); timed `docker stop` with open streams; persistence across `docker restart`; start/stop scripts (`.ps1` verified on this host; `.sh` to spec, LF, ASCII); clean-container smoke check (`/api/health`, `/`, static assets, JSON 404, one worker, loopback port, no `.env` in image); concise README; keyboard-only and text-cue scenarios at 1024x768.

### Phase Ordering Rationale
- Live terminal before trading: read-only feed plus `feed_status` gives visible value and tests the SSE contract every later phase depends on.
- Watchlist mutations before trading: a trade auto-adds a ticker and needs the quote lifecycle, idempotency and `nudge`.
- Valuation before visualization and chat: snapshots, history and chat context all call `valuation.py`.
- Chat last: reuses `apply_trade`, watchlist and idempotency.
- Full schema in phase 1 even though chat tables are used in phase 6: no migration step.

### Research Flags
Needs deeper research (`/gsd-plan-phase --research-phase <N>`):
- **Phase 1:** verify `--timeout-graceful-shutdown` with open SSE in the real image (0.43 shutdown change unreconciled); settle schema decisions (B1, A4, B3, B6) before `schema.sql`.
- **Phase 2:** UI contract required first; spike dev-mode SSE through a Next proxy or choose direct `API_BASE`; verify Lightweight Charts Apache-2.0 attribution.
- **Phase 6:** live provider spike before planning: strict `anyOf` schema accepted by `openai/gpt-oss-120b` via Cerebras; `reasoning_effort="low"` returns content; `extra_body["provider"]` takes effect through LiteLLM 1.110.2. Fallback: flat action object with server-side strict union.
- **Phase 7:** hands-on Windows Docker run (daemon not running during research; container behavior is DOCS/KNOWN only).

Standard patterns (skip research-phase): Phase 3 (SQLite pattern, race tests specified); Phase 4 (math fully specified in PLAN 8); Phase 5 (treemap and Lightweight Charts patterns documented).

## Decisions Needed

### Researcher conflicts
| # | Conflict | Recommendation |
|---|----------|----------------|
| C1 | **E2E delivery.** ARCHITECTURE: production image with command override (`uvicorn tests.e2e_app:app`), tests inside the image. PITFALLS: separate build target that excludes test code; prod smoke asserts test routes are 404. STACK: separate entrypoint selected by container command. PLAN 12: test controls must not be exposed in the normal production app. | Use PITFALLS: `--target e2e` adds the test module; the prod target excludes `tests/` and the module. Decide before the phase 1 Dockerfile. |
| C2 | **LiteLLM version.** STACK pins `==1.110.2` (uploaded 2026-11-20, not yanked, after the 1.107.0 compromise). PITFALLS verified behavior on 1.111.1 (published 2026-11-29, no soak). | Pin 1.110.2 unless 1.111.x has soaked at least a week at install time. Re-check PyPI and the LiteLLM security page on install day. Never a blind `uv lock --upgrade`; use `--upgrade-package`. |
| C3 | **SSE implementation.** STACK: native `EventSourceResponse` (FastAPI >=0.135). ARCHITECTURE: hand-rolled, because it assumed 0.128.7 and needs an injected clock. | Native `EventSourceResponse` with `raw_data=json.dumps(..., allow_nan=False)`; keep `price_events` a pure generator driven by the injected clock. Heartbeat is FastAPI's `: ping` (interval is a module constant; monkeypatch in tests). |
| C4 | **Per-connection vs shared state reads.** ARCHITECTURE: each connection reads state once per second. PITFALLS: one broadcaster. | Start per-connection; hoist only if profiling shows it. Contract unchanged. |
| C5 | **Chat provider schema.** STACK: plain `anyOf` accepted (schema verified; provider behavior untested). ARCHITECTURE: LOW, flat fallback. PITFALLS: wire model separate from internal model. | Plain `anyOf` wire model plus internal strict model; prove in the phase 6 spike; flat fallback only if the spike fails. |
| C6 | **Heartbeat.** PLAN: "every 15 seconds." ARCHITECTURE B5: idle-only never fires with a 0.5 s tick. | Send `: ping` every 15 s regardless (confirm in tests against FastAPI's idle-based default); state the rule in PLAN. |

### PLAN.md issues (carried forward from ARCHITECTURE.md)
| ID | Issue | Recommendation | Decide before |
|----|-------|----------------|---------------|
| B1 | `chat_sequence` cannot satisfy PLAN (sequences set on insert; updates never raise the max). Other tabs miss completion. | Add `chat_revision INTEGER NOT NULL DEFAULT 0` to `users_profile`, incremented on every chat journal write; expose in `feed_status`. | Phase 1 |
| B2 | Check order: "stale/unavailable rejected whatever the ticker state" vs `not_tracked`/`insufficient_shares` for untracked tickers with no quote. Stale plus insufficient shares unspecified. | Order: ticker state, then freshness, then shares/cash. Amend PLAN. | Phase 4 |
| B3 | "Server time" undefined for `added_at`, `executed_at`, `recorded_at`, cutoff. | All = injected clock `market.now()`. | Phase 1 |
| B4 | "First transition to fully priced" once per session or every transition? | Once per backend session (in-memory flag); state in PLAN. | Phase 5 |
| B5 | Heartbeat unconditional vs idle-only. | Resolve as C6. | Phase 1 |
| B6 | Seed rows share `added_at`; ordering becomes alphabetical, not PLAN order. | Seed `added_at` 1 ms apart in PLAN order, or accept alphabetical and fix E2E. | Phase 1 |
| B7 | `(recorded_at, id)` ties under frozen clock make ordering flaky. | Tests advance the clock; production never ties. | Phase 5 |
| B8 | Browser clock vs server clock staleness can disagree. | Worse-of server status and local age; server authoritative for execution. | Phase 2 |
| B9 | Chat check order implicit. | Identity first (stored response or 409 "still running"), then active-chat check inside T1. | Phase 6 |
| B10 | `GET /api/chat` returns `running` messages with partial actions. | Render progress state, not an error. | Phase 6 |
| B11 | Live frontend total vs REST `total_value` can differ for a frame. | Header uses live total; E2E asserts REST after settling or with the non-ticking scripted source. | Phase 4 |
| A1 | PLAN 6 lists done items (unrounded prices, per-call router); `change`/`change_percent` still rounded to 4 places. | Remove done items; drop rounding in properties. | Phase 1 |
| A2 | `create_stream_router(price_cache)` no longer sufficient. | Update to `create_stream_router(market, read_state)`; rewrite four `test_stream.py` tests. | Phase 1 |
| A3 | `MarketDataSource` lacks `market_mode`/`feed_status`; simulator `add_ticker` no-op before `start()`; `PriceCache.update` reads `time.time()`. | Follow MARKET_DATA_DESIGN 4 to 9; keep `is_valid_quote` importable from `cache.py`. | Phase 1 |
| A4 | DB path: `db/finally.db` at repo root locally vs `/app/db/finally.db` in container; `parents[2]` differs in image. | Add `DB_PATH` setting (default repo root locally; `ENV DB_PATH=/app/db/finally.db` in Dockerfile). Amend PLAN 5. | Phase 1 |
| A5 | PLAN 4 puts schema in `backend/db/`; `pyproject` packages only `app`. | Use `backend/app/db/`; amend PLAN 4. | Phase 1 |
| A6 | `pyproject` says Python `>=3.12`, ruff `py312`; PLAN says 3.13. | Bump before `uv sync --frozen` is relied on. | Phase 1 |
| A8 | Current SSE emits only cached tickers; design also emits tracked tickers without quotes. | Keep design; update existing assertion. | Phase 1 |

### Additional decisions
- **Host/Origin protection** (not in PLAN): `TrustedHostMiddleware(["localhost","127.0.0.1"])`, reject mutating requests with foreign `Origin`. Recommend yes. Phase 1.
- **UI copy** for simulator resets and Massive weekend staleness. Phase 2.
- **Dev-mode frontend proxy** (rewrites unsupported in export): conditional config or direct `API_BASE`. Phase 2.

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH overall; MEDIUM for LiteLLM pin and Cerebras schema | Versions checked against registries 2026-11-29. Pin is a soak-time judgment (C2). Live schema acceptance unverified (C5). Linux `npm ci` of Windows lock proven only by first Docker build. |
| Features | MEDIUM | Domain norms from training knowledge and secondary sources; AI-copilot references are vendor pages (LOW to MEDIUM). Scope is well-grounded because PLAN.md is authoritative. |
| Architecture | HIGH for backend and transactions (sqlite3 experiment on 3.13); MEDIUM for frontend stores; LOW for chat structured-output union | Shutdown with open SSE is MEDIUM (to prove in phase 1). |
| Pitfalls | HIGH for locally verified items; MEDIUM for DOCS-only; LOW-MEDIUM for KNOWN (Docker/Windows, env-file, Playwright, EventSource limits) | Docker daemon not running during research; container and Windows script behavior untested. |

**Overall confidence:** MEDIUM-HIGH. Backend and transaction design can be planned with confidence; chat provider path, Windows container behavior and frontend component details need validation in their phases.

### Gaps to Address
- **Live provider (phase 6):** one manual OpenRouter/Cerebras call with an action-producing message. Check response provider is Cerebras, strict schema accepted, `reasoning_effort="low"` returns content, `extra_body` routing takes effect. Fallback: flat action object.
- **Docker/shutdown on Windows (phases 1 and 7):** `docker stop` with open SSE, `docker restart` persistence, volume ownership, `MSYS_NO_PATHCONV`, excluded port ranges on 8000, clean-machine `start_windows.ps1` run.
- **Linux `npm ci` (phase 2):** regenerate lock if native optional packages are missing.
- **Dev SSE through Next proxy (phase 2):** spike, or rely on build-and-serve (E2E always uses the built export).
- **Massive mode** unverified live (accepted in PROJECT.md); weekend EOD staleness explained in UI.
- **Supply chain (ongoing):** LiteLLM had two PyPI compromises in 2026; install only from `uv.lock` with hashes; check the security page at install time.

## Sources

### Primary (HIGH)
- `planning/PLAN.md` (contract); `.planning/PROJECT.md` (scope)
- `backend/app/market/*.py`, `planning/MARKET_DATA_DESIGN.md`, `planning/MARKET_DATA_SUMMARY.md` (as cited)
- PyPI JSON API and npm registry, 2026-11-29
- FastAPI SSE docs and 0.165.0 source; Context7 `/websites/fastapi_tiangolo`
- Python 3.13 sqlite3 docs; local experiments on Python 3.13.18
- OpenRouter provider routing and structured-output docs; OpenRouter endpoints API
- Cerebras structured-outputs docs
- Next.js static export docs; Context7 `/vercel/next.js`
- Lightweight Charts v5 docs; Context7 `/tradingview/lightweight-charts`
- Tailwind v4 docs; uv Docker guide
- LiteLLM 1.110.2 sdist source
- WHATWG HTML Standard, Server-sent events
- Local experiments 2026-11-29: sqlite3 modes, Pydantic schema emission, FastAPI 422/404/500 with `StaticFiles(html=True)`, ticker Unicode case mapping

### Secondary (MEDIUM)
- Uvicorn settings and release notes; Docker run reference (docker/cli#3630); Context7 Next.js and Lightweight Charts; Nielsen Norman Group treemap guidance; heatmap conventions (TradingView, Finviz, Robinhood, FYERS)

### Tertiary (LOW)
- Vendor and broker pages on AI trade approval; community reports on Git Bash path conversion, PowerShell 5.1 native errors, Windows excluded ports, Docker env-file quoting (KNOWN, not run); LiteLLM incident write-ups

---
*Research completed: 2026-11-29*
*Ready for roadmap: yes, after the phase 1 decisions (C1, C2, B1, A4, A6, B3, B6) are settled*
