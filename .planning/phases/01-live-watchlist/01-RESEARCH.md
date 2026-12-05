# Phase 1: Live Watchlist - Research

**Researched:** 2026-11-29
**Domain:** FastAPI native SSE + SQLite WAL + Next.js 16 static export, delivered as one Docker container (Windows 11 dev host)
**Confidence:** MEDIUM-HIGH. Backend, SSE, SQLite, Next build and browser reconnect behavior were proven by running. Everything that needs the Docker daemon (image build, `docker stop`, volume ownership, port publishing) is unproven because the daemon is not running.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- **D-01:** Phase 1 renders the full final grid. The areas for later phases (chart, heatmap, P&L, positions, trade history, trade bar, chat) are framed panels with their titles. Later phases fill panels in place, so the layout does not shift. The mockup the user chose: header on top; watchlist on the left; chart above heatmap + P&L above positions + trades in the middle; AI chat on the right. The mockup did not place the trade bar; the UI contract does. Reversibility: costly, every later UI phase builds into this grid.
- **D-02:** Every empty panel shows the same muted line, "Not available yet", from one shared component. Each phase removes its own placeholders.
- **D-03:** The header keeps the total value and cash slots in their final places, as "Total --" and "Cash --", until Phase 3 provides the portfolio API. No hardcoded amount.
- **D-04:** At 1440 x 900 and larger everything fits without page scroll. Below that the chat column starts collapsed and the lower panels scroll, while header and watchlist stay in view. It must work at 1024 x 768.
- **D-05:** The interactive chat collapse control comes with chat in Phase 5. In Phase 1 the collapsed state depends on size only.

### Claude's Discretion
The user was offered these areas and chose not to discuss them:
- Watchlist row (density, source time as clock or age, non-color flash cue, waiting and stale appearance): `/gsd-ui-phase 1`, within PLAN 2, 6 and 10. (Settled by the approved 01-UI-SPEC.md.)
- Header status (wording, when reconnecting becomes disconnected, what source age means across 10 tickers, rows while disconnected): `/gsd-ui-phase 1`, within PLAN 2, 6 and 10. Connection, feed and source age stay separate. (Settled by 01-UI-SPEC.md.)
- Running it (start commands before Phase 7 scripts, missing `.env`, dev loop, E2E build target C1): research and planning, within PLAN 5, 11 and 12. C3, C4 and C6 likewise. (Settled in "Settled Decisions" below.)

### Deferred Ideas (OUT OF SCOPE)
None. Discussion stayed within phase scope. Not in this phase: watchlist editing, sparklines, charts, trading, portfolio API, chat, start/stop scripts.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| MKT-01 | Every quote shows source time and `fresh`/`stale`/`unavailable`, from one predicate on one injectable clock | `freshness.py` + `PriceCache(clock=...)`; frontend local check is the worse-of rule (UI-SPEC B8). Tests: Decision 6 table, Validation map |
| MKT-03 | Browser receives quotes for all tracked tickers incl. those without a quote, and status changes without a price change | `MarketData.sse_payload` over tracked union cache; 1 s status recompute in the stream generator (Decision 2, Pattern 1) |
| MKT-04 | `feed_status` event first on every connection and on change, plus 15 s heartbeat | Native `fastapi.sse` with generator-owned unconditional heartbeat (Decision 2, proven by running) |
| PLAT-01 | Empty volume gets full schema and seed, repeated starts change nothing | `app/db/schema.sql` + `init_db` (Code Examples, proven idempotent by running) |
| PLAT-03 | `/api/health` reports market mode, feed status, session ID | `create_app` health route over `MarketData` (Pattern 3) |
| WATCH-01 | 10 default tickers in PLAN order with live prices | Seed `added_at` 1 ms apart from integer milliseconds (float-sum collides, measured); `GET /api/watchlist` ordered `(added_at, ticker)` |
| WATCH-04 | Flash green/red and fade, with non-color cue | Imperative flash, triangle glyph, `data-flash` hook (UI-SPEC); pure `flash.ts` for Vitest |
| UI-02 | Connection, feed, source age shown separately | Connection state machine from real Chrome run (Pitfall 1); feed from `feed_status` event; source age local |
| DEL-01 | One container on loopback 8000 with named volume | Dockerfile skeleton, run recipe (Decisions 4, 5). Unproven until Docker runs |
| DEL-03 | Secrets never in image; `.env.example` documents every variable | `.dockerignore`, explicit COPY, `.env.example` (Code Examples) |
</phase_requirements>

## Project Constraints (from CLAUDE.md)

- `planning/PLAN.md` is the contract and wins over every other document. Stack is fixed: FastAPI on Python 3.13 with uv, Next.js TypeScript static export, SQLite, Tailwind, Lightweight Charts, SSE via `EventSource`.
- Python: `uv run` / `uv add` only, never bare `python` or `pip`. Do not over-engineer and do not program defensively. Short modules and functions, clear docstrings, sparing comments, no emojis anywhere (code, logs, prints).
- Use latest library APIs. Use Context7 for library docs (done for Next.js and FastAPI SSE).
- Identify and prove root cause before fixing. Work in small validated increments.
- One container, one port 8000, exactly one worker, published on `127.0.0.1` only. Secrets only at runtime via `--env-file`; `.env` never enters the build context.
- No provider, LLM or subscription call inside a write transaction (no writes in Phase 1 beyond init and seed).
- Visual: dark theme, accent `#ecad0a`, blue `#209dd7`, purple `#753991`, text or symbols alongside color.
- GSD workflow enforcement: file changes go through a GSD command. Phase 1 must not install `litellm` (Phase 5 concern, supply-chain exposure).
- `backend/CLAUDE.md` documents `uv sync --extra dev`, `to_dict()` and `update(..., timestamp=None)`; it must be updated in the same commits as the changes below.
- Never read `.env`; the Secret read guard hook blocks commands containing that token.

## Summary

The market core exists and is tested (101 tests passed here against the committed lock). Phase 1 turns it into a running app: quote lifecycle (injectable clock, `quoted_at`/`fetched_at`, freshness predicate, session id, baseline), a native-SSE stream with `feed_status` first, a SQLite layer with the full PLAN 7 schema and idempotent seed, a small FastAPI app (health, watchlist read, stream, static mount), a Next.js 16 static page implementing the approved UI-SPEC, and a Dockerfile. I proved the load-bearing technical unknowns by running them; the rest is the container, which cannot be proven until the Docker daemon is started.

Three findings change the project research. First, FastAPI's `: ping` is idle-only (read in source, then proven: zero pings in 7 s with a 2 s interval while quotes flowed every 0.5 s), so the 15 s heartbeat must be yielded by the generator itself. Second, `uvicorn` without `--timeout-graceful-shutdown` hangs forever on SIGTERM with an open SSE stream (proven on Linux, uvicorn 0.40.0), and exits in about 3.1 s with the flag. Third, in real Chrome the `EventSource` never reaches `CLOSED` while the backend is down: it stays `CONNECTING` and fires an `error` event about once per second, so the UI-SPEC "15 s since the first error" timer must not restart on each error.

**Primary recommendation:** Build in this order: (1) repo hygiene plus Python 3.13 and dependency bump, (2) DB layer and walking skeleton served from the container, (3) quote lifecycle and native-SSE stream v2 with the market tests updated in the same commits, (4) the UI to the approved contract, (5) container verification, gated behind a human checkpoint that starts Docker Desktop.

## Evidence Ledger (what was run versus read)

| Item | How established |
|------|-----------------|
| Baseline backend tests: 101 pass on committed lock (FastAPI 0.128.7, Starlette 0.52.1, uvicorn 0.40.0, Python 3.13.18) | RAN, scratch copy of `backend/` |
| After `uv add "fastapi>=0.135.0"`: FastAPI 0.165.0, Starlette 1.10.0, 101 pass; adds `opentelemetry-api` transitive | RAN, scratch copy |
| Native `fastapi.sse` wire output; unconditional generator heartbeat every 3 s with 0.5 s ticks; `retry:` rides on the first event | RAN (uvicorn on Windows, httpx client) |
| Native idle ping never fires while data flows (0 pings in 7 s, interval patched to 2 s) | RAN; also READ `fastapi/routing.py` (`anyio.fail_after(_PING_INTERVAL)` resets per item) and docs ("when there hasn't been any message") |
| Generator `finally` runs on client disconnect (no `is_disconnected()` polling needed) | RAN |
| `TestClient.stream()` drives the infinite SSE route and exits cleanly | RAN |
| SIGTERM with 2 open SSE streams: hangs indefinitely without the flag; exits in ~3.1 s with `--timeout-graceful-shutdown 3`, lifespan shutdown runs, also as emulated PID 1 (`unshare -p`) | RAN on Linux (WSL2 Ubuntu 26.04, Python 3.13.18, uvicorn 0.40.0). Not Docker |
| `uv sync --frozen --no-dev` of the Windows-generated `uv.lock` on Linux | RAN in WSL2 |
| `npm ci` of a Windows-generated `package-lock.json` on Linux; native `swc-linux-x64-gnu`, `oxide-linux-x64-gnu`, `lightningcss-linux-x64-gnu` present; `next build`, `tsc`, `vitest` pass | RAN in WSL2 (glibc, Node 24.21.0), minimal dependency set. Not `node:24-slim` |
| `next dev` proxy to the backend: works with `compress: false`; with default compression 0 bytes in 6 s; `output: 'export'` + `rewrites` together only warn (dev and build) | RAN, Next 16.4.6 |
| Real Chrome (Playwright `channel: "chrome"`): reconnect behavior across a backend kill and restart | RAN |
| SQLite schema from PLAN 7, WAL, idempotent seed, FK and CHECK enforcement, read cost 0.28 ms, reads not blocked by an open writer, snapshot reads need explicit `BEGIN` | RAN |
| Float-sum seed timestamps collide (50 of 200,000 bases); integer milliseconds never | RAN |
| StaticFiles: `/api/nope` is `text/html` 404; `/api/health` not shadowed; traversal attempts 404; `/docs` and `/openapi.json` are 200 by default | RAN |
| `localhost` falls back from `::1` to `127.0.0.1` in curl, Node fetch and Chrome | RAN |
| Git Bash rewrites a bare `/app` argument to `C:/Program Files/Git/app`; `finally-data:/app/db` is untouched; `MSYS_NO_PATHCONV=1` fixes | RAN (native Node printing argv) |
| `uv run --env-file <missing>` fails with "No environment file found" | RAN |
| Base image tags `node:24-slim`, `python:3.13-slim-trixie`, `ghcr.io/astral-sh/uv:0.13.10` exist | RAN (registry HTTP APIs) |
| Port 8000 free and outside Windows excluded ranges (1462, 5357, 50000-50059) | RAN (`netstat`, `netsh`) |
| Docker daemon | NOT running (`docker info`: cannot connect to `dockerDesktopLinuxEngine`). Not started |
| `docker stop` timing, named-volume ownership, image build, loopback publishing, missing `--env-file` error text | NOT PROVEN. Marked `[ASSUMED]`; plan verifies early |

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Quote freshness and status (`fresh`/`stale`/`unavailable`) | API / Backend | Browser (local worse-of check) | One predicate on the injected clock is authoritative; browser ages quotes only to cover a disconnected stream (B8) |
| Quote generation and cache | API / Backend | none | Single worker owns the cache and source |
| Tracked-ticker set (watchlist union positions) | Database | API / Backend | Committed state decides; market package holds no SQL |
| `feed_status` and `session_id` | API / Backend | Browser | Backend computes; browser shows and clears caches on a new `session_id` (Phase 2) |
| `state_version` / `chat_revision` | Database | API / Backend (stream reads) | Committed counters on `users_profile`, read once a second per connection |
| Connection state (connecting/connected/reconnecting/disconnected) | Browser | none | Only the `EventSource` knows |
| Source age header value | Browser | none | Computed from `quoted_at` and the browser clock, UI-SPEC |
| Price flash | Browser | none | Imperative DOM update, not React state per tick |
| Schema, seed, WAL | Database | API / Backend (lifespan) | Created at startup, idempotent |
| Static page and assets | CDN / Static (FastAPI StaticFiles) | none | Same origin, one port |
| Heartbeat | API / Backend (generator) | none | Transport concern, wall time, not the market clock |

## Standard Stack

### Core (Phase 1 only)
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Python | 3.13 (`.python-version` is `3.13`; local uv Python 3.13.18) | Runtime | Fixed by PLAN |
| FastAPI | `>=0.135.0` (resolves 0.165.0) | HTTP, native SSE, static mount | 0.135 added `fastapi.sse`. Lock today holds 0.128.7 so the lock must change |
| Starlette | 1.10.0 (transitive) | ASGI | Pulled by FastAPI; existing 101 tests pass on it |
| uvicorn[standard] | `>=0.40` (lock holds 0.40.0) | ASGI server, one worker | Shutdown behavior below was proven on 0.40.0; re-run the stop test if the lock moves to 0.55 |
| sqlite3 | stdlib | Persistence | `autocommit=True`, explicit `BEGIN IMMEDIATE`; no extra dependency |
| Next.js | 16.4.6 | Static export page | `[VERIFIED: npm registry]` `npm view next version` = 16.4.6 |
| React / React DOM | 19.3.1 | UI | `[VERIFIED: npm registry]` |
| TypeScript | 7.0.2 | `tsc --noEmit` | `[VERIFIED: npm registry]`; `tsc` passed in the scratch scaffold |
| Tailwind CSS + `@tailwindcss/postcss` | 4.3.5 | Styling, CSS-first `@theme` | `[VERIFIED: npm registry]`; built in scratch scaffold |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| httpx | 0.29.0 (dev) | Starlette `TestClient` | Route tests for the stream and health |
| pytest / pytest-asyncio / pytest-cov / ruff | current (move to `[dependency-groups] dev`) | Tests, lint | `uv run pytest` then works without `--extra dev` (proven) |
| vitest | 5.1.2 with `vite` 8.4.0 (peer) | Frontend pure-logic tests | `environment: 'node'`; passed in scratch |
| `@types/node` | `^24` (24.19.4) | Node typings | Not 26.x |
| `@types/react` / `@types/react-dom` | 19.3.3 / 19.3.0 | Typings | Required by TS |
| `@playwright/test` | 1.65.1 | `test/` E2E (fresh start, SSE resilience) | Own `test/package.json`; Chromium only |

Not in Phase 1: `lightweight-charts` (first chart is Phase 2), `litellm` (Phase 5), `aiosqlite`, any ORM, any state library.

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Native `fastapi.sse` | Hand-rolled `StreamingResponse` | Rejected: native gives named events, `retry`, cancellation cleanup and comment frames; the heartbeat gap is closed by yielding a comment |
| Phase-gated `next.config.ts` | `output: 'export'` plus rewrites in one object | Works but prints two warnings on every dev start and build |
| `--no-install-project` in Docker | Install the project wheel | Project install needs `README.md` (hatchling fails without it, proven); not needed at runtime because uvicorn imports `app` from the working directory |

**Installation:**
```bash
# backend/ (edits pyproject.toml and uv.lock; run in the real tree during execution)
uv add "fastapi>=0.135.0" "uvicorn[standard]>=0.40"
uv add --dev httpx
# then hand-edit pyproject: requires-python ">=3.13", ruff target-version "py313",
# delete [project.optional-dependencies], keep dev tools in [dependency-groups] dev
uv lock

# frontend/ (hand-scaffolded, see Architecture)
npm install next@16.4.6 react@19.3.1 react-dom@19.3.1
npm install -D typescript@7.0.2 "@types/node@^24" @types/react@19.3.3 @types/react-dom@19.3.0 \
  tailwindcss@4.3.5 @tailwindcss/postcss@4.3.5 vitest@5.1.2 vite@8.4.0
```

**Version verification:** `npm view` returned next 16.4.6, react 19.3.1, react-dom 19.3.1, typescript 7.0.2, tailwindcss 4.3.5, @tailwindcss/postcss 4.3.5, vitest 5.1.2, vite 8.4.0, @types/react 19.3.3, @types/react-dom 19.3.0, @types/node@24 24.19.4 (2026-11-29). `uv add "fastapi>=0.135.0"` resolved 0.165.0 and httpx 0.29.0.

## Package Legitimacy Audit

Run with `gsd query package-legitimacy check`. Every `SUS` below is caused only by recency of the latest release (`too-new`) or by PyPI exposing no download counts (`unknown-downloads`, `no-repository` metadata). None has a postinstall script, none is deprecated, none is missing a source repo on npm. These are long-established mainstream packages, so I judge them false positives, but the gate is stated as a rule, so the planner adds ONE `checkpoint:human-verify` that reviews the lockfile diffs (`uv.lock`, `package-lock.json`) before first install, rather than one per package.

| Package | Registry | Latest published | Downloads/wk | Source Repo | Verdict | Disposition |
|---------|----------|------------------|--------------|-------------|---------|-------------|
| react, react-dom | npm | 2026-10-14 | 253M / 239M | github.com/react/react | OK | Approved |
| typescript | npm | 2026-07-08 | 416M | microsoft/TypeScript | OK | Approved |
| @types/react-dom | npm | 2026-09-09 | 193M | DefinitelyTyped | OK | Approved |
| next | npm | 2026-11-09 | 84M | vercel/next.js | SUS (too-new) | Keep; lockfile checkpoint |
| tailwindcss, @tailwindcss/postcss | npm | 2026-11-06 | 173M / 55M | tailwindlabs/tailwindcss | SUS (too-new) | Keep; lockfile checkpoint |
| vitest | npm | 2026-11-25 | 178M | vitest-dev/vitest | SUS (too-new) | Keep; lockfile checkpoint |
| @types/node, @types/react | npm | 2026-11-26 / 2026-11-25 | 629M / 230M | DefinitelyTyped | SUS (too-new) | Keep; pin `^24` for node |
| fastapi, uvicorn, httpx, pytest-asyncio, ruff, massive, numpy | PyPI | 2026-11-12 to 11-28 | n/a | per PyPI | SUS (too-new, unknown-downloads) | Keep; fastapi/uvicorn/numpy/massive already in the existing lock |
| tzdata, rich, pytest, pytest-cov | PyPI | older | n/a | per PyPI | SUS (unknown-downloads) | Already installed and in the lock |

**Packages removed due to SLOP:** none.
**Packages flagged SUS:** the above; one grouped lockfile review checkpoint is sufficient. Package names came from the project STACK research and Context7/official docs; all resolved on the registries this session.

## Settled Decisions (CONTEXT hand-offs)

### 1. C1: E2E build target. Decision: overlay image, not a build stage
Build the production image from a plain `Dockerfile` with no test code and no knowledge of tests. The E2E image is a separate file `test/Dockerfile.e2e` that starts `FROM finally:latest`, copies the fixture module (scripted source, `ManualClock`, `/api/__test__` router, E2E `create_app` wiring), and overrides `CMD` to `uvicorn e2e_support.app:app ...`. Production never contains test code by construction, the smoke test (Phase 7) runs against the exact production image, and there is no trap where the last stage in a multi-stage file silently becomes the default `docker build` target. `--target e2e` (SUMMARY's recommendation) is the fallback; it is correct only if `prod` is the final stage.
- Phase 1 consequence: the Dockerfile has two stages (`frontend`, runtime). No E2E file is needed yet. The controlled clock and scripted source first matter in Phase 2 (ROADMAP). Phase 1 only keeps the seam: `create_app(db_path, clock, source_factory)` (Pattern 3) and keeps `ScriptedDataSource` out of `app/` (put it under `backend/tests/` when written).
- Not proven: Docker was down. The decision rests on how Docker builds, not on a run.

### 2. C3/C6: native SSE and the unconditional heartbeat. Decision: native `fastapi.sse`, generator yields its own heartbeat
Use `@router.get("/prices", response_class=EventSourceResponse)` on an `async def` generator that yields `ServerSentEvent`. Use `raw_data=json.dumps(..., allow_nan=False, separators=(",", ":"))`, never `data=` (which JSON-encodes a string a second time). Send `event="feed_status"` first with `retry=1000` on that first event. Yield `ServerSentEvent(comment="heartbeat")` whenever 15 s of wall time has passed since the last heartbeat, regardless of other traffic. FastAPI's own `: ping` stays as a backstop for an idle generator and must not be relied on.
- Proven by running: with ticks every 0.5 s the generator heartbeat appears every 3 s (patched interval); the native ping never appeared (0 in 7 s with its interval patched to 2 s). The native interval is `fastapi.routing._PING_INTERVAL`, imported by name into `routing.py`, so a test must patch `fastapi.routing._PING_INTERVAL`, not `fastapi.sse`.
- Cadence uses `time.monotonic` (an injectable `mono` parameter), not the market clock. Reason (a bug in MARKET_DATA_DESIGN 14.2): with a frozen `ManualClock` in E2E, a market-clock cadence never fires, so cross-tab `state_version` changes and heartbeats would stop. Freshness still uses the market clock through `market.snapshot()`.
- Drop `request.is_disconnected()` polling and the `except CancelledError` block: a `try/finally` in the generator ran on client disconnect (proven).
- Do not wrap `read_state()` in try/except: WAL readers did not block behind an open writer (0.33 ms measured).

### 3. C4: state reads. Decision: per connection, once a second, through `asyncio.to_thread`
Each connection reads `SELECT state_version, chat_revision FROM users_profile WHERE user_id='default'` on a fresh connection. Measured 0.28 ms per call including connect and close; with N tabs that is N such reads per second. A shared broadcaster adds a task lifecycle and no measurable benefit. The generator needs the read anyway for the first event. Keep the contract identical so hoisting later changes nothing.

### 4. Running before the Phase 7 scripts exist
- Image: `docker build -t finally .` (context is the repo root; `.dockerignore` mandatory).
- Run: `docker run -d --name finally -v finally-data:/app/db -p 127.0.0.1:8000:8000 --env-file .env finally`. Stop: `docker stop finally && docker rm finally` (volume stays).
- Missing `.env`: `--env-file` needs the file to exist (the lead's note; the CLI error text could not be checked because the daemon is down, `[ASSUMED]`). Recipe: `[ -f .env ] || cp .env.example .env` (Git Bash) or `if (-not (Test-Path .env)) { Copy-Item .env.example .env }` (PowerShell). Phase 1 needs no secrets: `OPENROUTER_API_KEY` is unused until Phase 5, `MASSIVE_API_KEY` empty means the simulator.
- Git Bash: prefix `MSYS_NO_PATHCONV=1` for `docker` commands. Proven: a bare `/app` argument became `C:/Program Files/Git/app`; `finally-data:/app/db` survived, but `-w /app` or `docker exec ... /app/...` would not.
- Dev loop, backend: `cd backend && uv run --env-file ../.env uvicorn app.main:app --reload` per PLAN 5. `uv run --env-file` fails hard if the file is missing (proven), so create `.env` from the example first or omit the flag (all defaults work).
- Dev loop, frontend: `cd frontend && npm run dev` on port 3000 with the phase-gated config (Code Examples). Proven: SSE flows through the dev proxy only with `compress: false`. Backend and frontend run side by side; open `http://localhost:3000`.
- Production-like local run without Docker: `npm run build` then copy `frontend/out` to `backend/static` and run uvicorn; the app serves it from an absolute path (`Path(__file__)`), and skips the mount when the directory is absent so pytest and `--reload` work without a build.

### 5. "Verify early" items
| Item | Status | What to do in the plan |
|------|--------|------------------------|
| `docker stop` with an open stream | uvicorn behavior PROVEN on Linux; Docker-level timing NOT proven | Use exec-form `CMD` (uvicorn is PID 1) with `--timeout-graceful-shutdown 3`; first container task opens a stream (`curl -N`), times `docker stop`, expects under 5 s |
| Named-volume ownership | NOT proven. Docs say an empty named volume is populated from the image path ("these files or directories are propagated (copied) into the volume by default", docs.docker.com/engine/storage/volumes); the page says nothing about ownership | Create `/app/db` in the image, `chown` it to the runtime user, then verify a write on a fresh volume. If it fails, fall back to running as root (loopback-only, no secrets in image) |
| Linux `npm ci` from the Windows lock | PROVEN on glibc Linux, minimal deps. Real image still unproven | The first image build is the final proof; if it fails with a missing `*-linux-x64-gnu` package, regenerate the lock |
| Dev-mode SSE without export rewrites | PROVEN (needs `compress: false`) | Phase-gated `next.config.ts` |
| Python lock on Linux | PROVEN (`uv sync --frozen` of the Windows lock) | none |
| Daemon down | Mark every container task as requiring a human action checkpoint "start Docker Desktop" | Order non-Docker work first |

### 6. Existing market tests that must change (A2, A3, A6, A8)
Computed by applying the minimal model and cache change to a scratch copy and running the suite: 25 failures, 76 pass. Failure set below; the other files pass unchanged but need additive tests.

| File | Must change (same commit as the source change) |
|------|-----------------------------------------------|
| `tests/market/test_models.py` (11 fail) | All of `test_price_update_creation`, `test_change_calculation`, `test_change_negative`, `test_change_percent_up`, `test_change_percent_down`, `test_change_percent_zero_previous`, `test_direction_up`, `test_direction_down`, `test_direction_flat`, `test_immutability` construct with `timestamp=`: use `quoted_at=` and `fetched_at=`. `update.timestamp == ...` still passes through the alias. `test_to_dict` is deleted and replaced by a `quotes.py` serializer test. Add: change and change_percent not rounded. Use `(price - previous) / previous * 100`: the design's `(p/prev - 1) * 100` yields `89.99999999999999` and breaks `== 90.0` (proven) |
| `tests/market/test_cache.py` (12 fail) | Rename kwarg `timestamp=` to `quoted_at=` in `test_custom_timestamp`, `test_invalid_price_rejected` (5 params), `test_invalid_timestamp_rejected` (3), `test_older_quote_does_not_overwrite_newer`, `test_same_timestamp_refetch_accepted`, `test_zero_timestamp_kept`. Keep `quoted_at` optional (defaults to the clock) so the ~15 positional `update(t, p)` calls keep working; keep `None` for rejected and out-of-order quotes and keep accepting `0.0` (the design's stricter `0 < quoted_at` would break `test_zero_timestamp_kept`; a 0.0 quote is simply stale by age). Add: `fetched_at == clock()` with `ManualClock`, baseline set on first quote and kept by `remove()`, new `session_id` per cache, re-fetch of an identical quote advances `fetched_at` only |
| `tests/market/test_stream.py` (2 fail, all 4 rewritten) | `test_each_router_is_distinct` (signature becomes `create_stream_router(market, read_state)`), `test_empty_cache_sends_empty_map`, `test_removing_last_ticker_sends_empty_map`, `test_partial_removal_sends_remaining` (they call `_generate_events` and `to_dict`; A2). New expectations (A8): first event is `feed_status` even with nothing tracked; a tracked ticker with no quote appears with status `unavailable` and null price; an empty tracked set sends `{}`; a status-only frame after the clock advances 61 s with no cache version change; `feed_status` re-sent when `state_version` changes; heartbeat after the interval with `tick=0` and a fake `mono`; one `TestClient` route test (proven pattern) |
| `tests/market/test_simulator_source.py` (pass) | Add (A3): `ManualClock` check `quoted_at == fetched_at == clock()`; `feed_status` `starting` then `healthy`, `degraded` when `step()` raises (the existing `test_exception_resilience` injects no failure); `add_ticker` before `start()` (today a no-op, `if self._sim and ...`) |
| `tests/market/test_massive.py` (pass) | `massive_client.py:162` passes `timestamp=timestamp`: change to `quoted_at=` in the same commit or every poll test breaks. Add: `market_mode == "massive"`, `feed_status` `starting`, `healthy` after a good or empty poll, `degraded` after a failed poll. `_poll_once` returns early for an empty ticker set (`massive_client.py:136-137`), which must set `healthy` |
| `tests/market/test_factory.py`, `test_simulator.py` | Pass unchanged. Optional `env=` parameter on the factory |
| `tests/conftest.py` | Unchanged. The `event_loop_policy` fixture override is deprecated in pytest-asyncio 1.5 (warning only) |
| `market_data_demo.py` | Not affected (grep: no `to_dict`, no `timestamp=`) |
| `pyproject.toml` / `uv.lock` (A6) | `requires-python >=3.13`, ruff `py313`, `fastapi>=0.135.0`, `uvicorn[standard]>=0.40`, dev tools to `[dependency-groups]`, add `httpx`; `uv lock --check` passed in scratch and the suite then runs with plain `uv run pytest` |
| `backend/CLAUDE.md`, `backend/README.md` | Update `--extra dev`, `update(...)` signature, `PriceUpdate` fields, router signature |

Keep the stream test seam: `price_events` is an async generator taking `market`, `read_state`, `tick`, `status_every`, `heartbeat_every`, `mono`; no HTTP needed.

### 7. Gitignore problems
Reproduced with `git check-ignore -v` in a scratch repo using a copy of `.gitignore`.
- BAD today: `.gitignore:17 lib/` ignores `frontend/lib/` and `frontend/app/lib/`. Not ignored but should be: `db/finally.db`, `-wal`, `-shm`, `frontend/node_modules/`, `frontend/out/`, `frontend/.next/`, `frontend/next-env.d.ts`, `*.tsbuildinfo`, `backend/static/`, `test/node_modules/`, `test/test-results/`, `test/playwright-report/`, `.env.local` and `.env.*`.
- Fix (verified in the scratch repo; `.env.example` stays tracked, `frontend/lib/format.ts` and `db/.gitkeep` become trackable): delete the lines `lib/` and `lib64/` (Python template leftovers; `.venv` is already ignored) and append the block under Code Examples.
- Also add `.gitattributes`. This machine has `core.autocrlf=true` and 46 tracked files have CRLF in the working tree; Docker builds from the working tree. Needed: `*.sh`, `Dockerfile`, `.dockerignore`, `.env.example` as `text eol=lf` (a CRLF `.env.example` copied to `.env` puts `\r` into values under `--env-file`, `[ASSUMED]`).

## Architecture Patterns

### System Architecture Diagram

```
Browser (one tab)
  | GET /            -> static index.html + _next assets
  | GET /api/watchlist (on load, retry every 3 s on failure)
  | EventSource /api/stream/prices
  v
FastAPI app (one uvicorn worker, PID 1 in container)
  /api/health ----------------------> MarketData.market_mode / feed_status / session_id
  /api/watchlist -------------------> db.read_watchlist (BEGIN..COMMIT snapshot) + market.quote_fields
  /api/stream/prices (SSE generator, per connection)
     1. feed_status event (retry:1000)     <- MarketData + read_state()
     2. loop every 0.5 s:
          quotes frame when cache.version changed OR any status changed (1 s recompute, market clock)
          feed_status event when any field changed (1 s read_state, wall time)
          ": heartbeat" every 15 s (wall time, unconditional)
  /*  StaticFiles(html=True) mounted LAST (absolute path, skipped when absent)
        |
        v
MarketData ---- PriceCache(clock, session_id, baselines, version) <---- SimulatorDataSource (500 ms ticks)
     ^                                                              \--- MassiveDataSource (poll, feed status)
     | read_tracked() = watchlist UNION positions   (startup only in Phase 1; reconcile loop is Phase 2)
SQLite WAL  (/app/db/finally.db on a named volume; db/finally.db locally)
  lifespan: init_db (schema, WAL, seed if profile missing) -> market.start() -> serve
```

### Recommended Project Structure
```
backend/
  app/
    main.py            # create_app(db_path, clock, source_factory) + module-level app
    db/                # schema.sql, core.py (connect, init_db, reads)
    api/               # health.py, watchlist.py (small routers)
    market/            # existing + clock.py, freshness.py, quotes.py, service.py; stream.py rewritten
  tests/
    db/ api/ market/   # market/ exists
  static/              # gitignored, filled by the image build or a local copy
frontend/
  app/                 # layout.tsx, page.tsx, globals.css, icon.svg
  components/          # Panel, NotAvailableYet, Header, WatchlistPanel, Row, Banner
  lib/                 # pure logic: quote-status, age, time-format, connection, flash (needs the gitignore fix)
  next.config.ts  tsconfig.json  postcss.config.mjs  vitest.config.ts
test/                  # Playwright (own package.json); fixtures later
Dockerfile  .dockerignore  .env.example  .gitattributes
```

### Pattern 1: SSE generator (native, tested without HTTP)
See Code Examples. Rules: first yield is `feed_status`; all cadence on `mono`; freshness only through `market.snapshot()`; no try/except around reads; no `CancelledError` handling.

### Pattern 2: Database access
One connection per call, opened and closed in the worker thread (`asyncio.to_thread`). `sqlite3.connect(path, timeout=5, autocommit=True)`, `PRAGMA foreign_keys = ON`, `synchronous = NORMAL` per connection; WAL set once at init. Multi-statement reads (`/api/watchlist`: rows plus `state_version`) use an explicit `BEGIN` ... `COMMIT`: proven that bare autocommit reads straddle a commit (0 then 1) while `BEGIN` gives one snapshot (1 and 1).

### Pattern 3: App factory and lifespan
`create_app(*, db_path=None, clock=system_clock, source_factory=create_market_data_source)` builds `PriceCache(clock)`, the source, `MarketData(cache, source, read_tracked)`; registers routers; mounts static last. Lifespan: `init_db` then `market.start()` then yield, `market.stop()` in `finally`. Use `lifespan=`, not `on_event` (deprecated; warned in my prototype). Disable `/docs`, `/redoc`, `/openapi.json` (`docs_url=None, redoc_url=None, openapi_url=None`): they returned 200 by default and are unneeded surface.

### Pattern 4: Frontend connection owner
One module-level `EventSource` owner (not per component; StrictMode double-invokes effects). Listeners: `onopen`, `onerror`, `addEventListener("feed_status")`, `onmessage` for quotes. External store read via `useSyncExternalStore`. Flash is applied imperatively to the price cell (set `data-flash`, force a reflow, remove on `transitionend` or a 500 ms timer). One shared 1 s tick drives local staleness and source age.

### Anti-Patterns to Avoid
- Relying on FastAPI's `: ping` for the 15 s heartbeat (idle-only).
- Using `data=` with a pre-serialized string (double encoding); use `raw_data=`.
- Market-clock cadence for heartbeat or state polling (stops under a frozen test clock).
- Bare autocommit reads for two-part responses.
- Installing the project wheel in the Docker build (needs README) or `uv run` in `CMD` (extra process, runtime sync).
- A `Dockerfile` whose final stage is not production.
- Float arithmetic for seed timestamps (collisions measured).
- Shipping `next/image`, `next/font/google`, Server Actions, rewrites in the export build.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| SSE framing, named events, retry field, comment frames | String formatting of `event:`/`data:` | `fastapi.sse.ServerSentEvent` + `EventSourceResponse` | Multi-line and CRLF safety, disconnect cleanup |
| Static asset serving and traversal safety | Custom file route | `StaticFiles(html=True)` | Traversal attempts all 404 (proven) |
| Idempotent schema | Migration framework | `CREATE TABLE IF NOT EXISTS` plus seed-if-profile-missing | PLAN: no migrations |
| UTC millisecond timestamps | Ad hoc `isoformat` calls | One `iso_ms` / `iso_from_ms` helper in `clock.py` | Format drift (`Z`, 3 digits) across REST/DB |
| Env parsing | `python-dotenv` | `uv run --env-file` and `docker --env-file` | Already specified |
| Number formatting | Manual rounding | `Intl.NumberFormat("en-US", {minimumFractionDigits: 2, maximumFractionDigits: 2})` | UI-SPEC |
| Time zone data on Windows | Assume it exists | `tzdata` (already a dependency) | `ZoneInfo` needs it on Windows |
| Test HTTP client | Live server in pytest | Starlette `TestClient` + httpx | Proven to stream and exit cleanly |

**Key insight:** every piece of transport and state plumbing in this phase has a standard, already-installed tool; the real risk is in cadence, clocks and lifecycle, not in missing libraries.

## Common Pitfalls

### Pitfall 1: `EventSource` error storm resets the Disconnected timer
**What goes wrong:** the UI never reaches Disconnected. **Why:** proven in real Chrome: with the backend killed, `readyState` stayed `0` (CONNECTING, never `CLOSED`) and `error` fired about once per second (the server's `retry: 1000`), so a timer restarted on each `error` never expires. On restart, `open` then `feed_status` arrived within about 1.5 s. **How to avoid:** start the 15 s timer only on the first `error` after the last `open` (or on page load before any open); clear it on `open`. Keep the `CLOSED` recreate-with-backoff path for browsers that do close. **Warning signs:** a test that kills the container and waits 20 s still shows Reconnecting.

### Pitfall 2: Dev proxy buffers SSE under compression
**What goes wrong:** the dev page shows no frames. **Why:** proven: default `next dev` gzips the stream, 0 bytes in 6 s. **Avoid:** `compress: false` in the development config only.

### Pitfall 3: `uvicorn` never exits with an open SSE stream
**Why:** proven: SIGTERM hangs for over 2 minutes without the flag; `docker stop` would wait the 10 s default for Linux (docs.docker.com stop reference) then SIGKILL. **Avoid:** `--timeout-graceful-shutdown 3` in the exec-form `CMD`. The logs then show `Cancel 2 running task(s), timeout graceful shutdown exceeded` and `CancelledError` tracebacks; expected noise, not a failure. Lifespan shutdown still ran.

### Pitfall 4: Hatchling build fails without `README.md`
**Why:** proven: `readme = "README.md"` in `pyproject.toml`, building the project in a directory without it raised `OSError: Readme file does not exist`. **Avoid:** `uv sync --frozen --no-dev --no-install-project` in the image (project import works from the working directory).

### Pitfall 5: Seed order collisions
**Why:** proven: `iso_ms(base + i * 0.001)` truncates and collided or reordered for 50 of 200,000 random bases. **Avoid:** take `int(clock() * 1000)` once and format `ms + i` with an integer helper.

### Pitfall 6: StaticFiles shadows API 404s and fails when the folder is absent
**Why:** proven: `/api/nope` returned an HTML 404; `StaticFiles` raises at construction when the directory is missing. CORRECTED at plan time: ROADMAP Phase 1 "Also builds" includes the JSON 404 and JSON errors (first part of PLAT-04, plan 01-08; it completes in Phase 3). For the static mount itself: mount last, absolute path, skip when absent. The Phase 7 smoke test must assert the main page exists.

### Pitfall 7: Next dev writes `AGENTS.md`
**Why:** proven: `next dev` generated `AGENTS.md` in the project ("Generated AGENTS.md for AI agents"). **Avoid:** `agentRules: false` in `next.config.ts` (typed, proven to suppress it), or commit the file knowingly.

### Pitfall 8: Generated `tsconfig.json` is `strict: false`
Next writes a non-strict tsconfig. Commit a hand-written one with `"strict": true` and `next-env.d.ts` gitignored.

### Pitfall 9: Host and clock details on Windows Docker
`localhost` works against a `127.0.0.1`-only listener (proven for curl, Node fetch, Chrome). Docker Desktop's VM clock can drift after host sleep (`[ASSUMED]`): the browser-side local staleness check then disagrees with the server. Clamp negative ages to zero and let server `stale`/`unavailable` always win (UI-SPEC never upgrades).

### Pitfall 10: Git Bash and PowerShell
`MSYS_NO_PATHCONV=1` (proven). Keep scripts and the Dockerfile ASCII. A hook blocks any command text containing the secret-file token, so write `.env` handling commands via the example file, not by naming the secret path in an echo.

### Pitfall 11: Redundant first frame
Initialize `last_statuses` from the first snapshot, otherwise the first 1 s status check sends a duplicate frame.

## Code Examples

### SSE generator (shape proven in a prototype; FastAPI 0.165.0)
```python
# backend/app/market/stream.py  (Source: fastapi.tiangolo.com/tutorial/server-sent-events, proven by running)
import asyncio, json, time
from collections.abc import AsyncIterator, Awaitable, Callable
from fastapi import APIRouter
from fastapi.sse import EventSourceResponse, ServerSentEvent

def dumps(obj) -> str:
    return json.dumps(obj, allow_nan=False, separators=(",", ":"))

def feed_payload(market, state) -> dict:
    return {"feed_status": market.feed_status, "market_mode": market.market_mode,
            "session_id": market.session_id, **state}   # state = {"state_version", "chat_revision"}

async def price_events(market, read_state: Callable[[], Awaitable[dict]], *,
                       tick=0.5, status_every=1.0, heartbeat_every=15.0,
                       mono: Callable[[], float] = time.monotonic) -> AsyncIterator[ServerSentEvent]:
    feed = feed_payload(market, await read_state())
    yield ServerSentEvent(event="feed_status", raw_data=dumps(feed), retry=1000)
    snap = market.snapshot()
    last_version, last_statuses = -1, market.statuses(snap)
    last_check = last_beat = mono()
    while True:
        now, snap = mono(), market.snapshot()
        send = snap.version != last_version
        if now - last_check >= status_every:
            last_check = now
            new_feed = feed_payload(market, await read_state())
            if new_feed != feed:
                feed = new_feed
                yield ServerSentEvent(event="feed_status", raw_data=dumps(feed))
            statuses = market.statuses(snap)
            send, last_statuses = send or statuses != last_statuses, statuses
        if send:
            last_version = snap.version
            yield ServerSentEvent(raw_data=dumps(market.sse_payload(snap)))
        if now - last_beat >= heartbeat_every:
            last_beat = now
            yield ServerSentEvent(comment="heartbeat")
        await asyncio.sleep(tick)

def create_stream_router(market, read_state) -> APIRouter:
    router = APIRouter(prefix="/api/stream", tags=["streaming"])   # new router per call, as today

    @router.get("/prices", response_class=EventSourceResponse)
    async def prices() -> AsyncIterator[ServerSentEvent]:
        async for event in price_events(market, read_state):
            yield event
    return router
```
Observed wire (proven): `event: feed_status` / `data: {...}` / `retry: 1000`, then `data: {"AAPL":...}` frames every ~0.5 s, `: heartbeat` at the interval. Entries on the wire carry the 11 shared quote fields plus numeric `timestamp` (design `quotes.py`); one entry is about 353 bytes, so 10 tickers at 2 Hz is about 7 KB/s per tab.

### Route test (proven)
```python
def test_first_event_is_feed_status():
    with TestClient(app) as c, c.stream("GET", "/api/stream/prices") as r:
        lines = [l for _, l in zip(range(4), r.iter_lines())]
    assert lines[0] == "event: feed_status"
```

### Schema and idempotent init (ran: idempotent, WAL, FK and CHECK enforced, seed order AAPL..NFLX)
`backend/app/db/schema.sql` is PLAN 7 as `CREATE TABLE IF NOT EXISTS` for `users_profile`, `watchlist`, `positions`, `trades`, `portfolio_snapshots`, `chat_messages`, `operation_requests`. Choices that cannot be changed later because there are no migrations (the planner treats the schema file as a deliberate review step):
- `users_profile`: `cash_balance REAL NOT NULL DEFAULT 10000.0 CHECK (cash_balance >= 0)`, `state_version` and `chat_revision INTEGER NOT NULL DEFAULT 0`, `created_at TEXT NOT NULL`.
- Child tables `user_id TEXT NOT NULL DEFAULT 'default' REFERENCES users_profile (user_id)`.
- `positions`: `quantity REAL NOT NULL CHECK (quantity > 0)`, `avg_cost REAL NOT NULL CHECK (avg_cost > 0)`. Consequence for Phase 3: a full sell must DELETE the row, never UPDATE quantity to 0 first.
- `trades`: `side CHECK (side IN ('buy','sell'))`, `UNIQUE (user_id, request_id, action_id)`, index `(user_id, executed_at DESC, id DESC)`.
- `portfolio_snapshots`: `market_mode CHECK IN ('simulator','massive')`, `valuation_status CHECK IN ('fresh','stale','unavailable')`, nullable `total_value`, index `(user_id, recorded_at, id)`.
- `chat_messages`: `role CHECK IN ('user','assistant')`, `status CHECK IN ('running','completed','partial','failed')` nullable, `UNIQUE (user_id, sequence)`, `UNIQUE (user_id, request_id, role)`.
- `operation_requests`: `PRIMARY KEY (user_id, request_id)`, nullable `response_status`/`response_body`.

```python
# backend/app/db/core.py (ran as written)
def connect(path) -> sqlite3.Connection:
    con = sqlite3.connect(path, timeout=5, autocommit=True)
    con.execute("PRAGMA foreign_keys = ON"); con.execute("PRAGMA synchronous = NORMAL")
    return con

def init_db(path, now_ms: int) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    con = connect(path)
    try:
        con.execute("PRAGMA journal_mode = WAL")      # persistent, set once
        con.executescript(SCHEMA)
        con.execute("BEGIN IMMEDIATE")
        if con.execute("SELECT 1 FROM users_profile WHERE user_id = 'default'").fetchone() is None:
            con.execute("INSERT INTO users_profile (user_id, created_at) VALUES ('default', ?)", (iso_from_ms(now_ms),))
            con.executemany("INSERT INTO watchlist (user_id, ticker, added_at) VALUES ('default', ?, ?)",
                            [(t, iso_from_ms(now_ms + i)) for i, t in enumerate(DEFAULT_TICKERS)])
        con.execute("COMMIT")
    finally:
        con.close()
```
Seed only when the profile row is missing: a second start with a different clock changed nothing (proven by comparing `iterdump()`), and a user who removes every ticker later is not re-seeded.

### Phase-gated Next config (ran: dev proxy and build, no warnings)
```ts
// frontend/next.config.ts
import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

export default function config(phase: string): NextConfig {
  if (phase === PHASE_DEVELOPMENT_SERVER) {
    return { compress: false, agentRules: false,
      async rewrites() { return [{ source: "/api/:path*", destination: "http://127.0.0.1:8000/api/:path*" }]; } };
  }
  return { output: "export", agentRules: false };
}
```
Source: Next docs list rewrites/redirects/headers as unsupported with export `[CITED: nextjs.org/docs/app/guides/static-exports]`; behavior (warning, not error) measured on 16.4.6.

### Dockerfile skeleton (NOT built: daemon down; tags verified to exist)
```dockerfile
# syntax=docker/dockerfile:1
FROM node:24-slim AS frontend
WORKDIR /build
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build                      # next build, output: export -> /build/out

FROM python:3.13-slim-trixie
COPY --from=ghcr.io/astral-sh/uv:0.13.10 /uv /uvx /bin/
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never \
    PATH="/app/.venv/bin:$PATH" PYTHONUNBUFFERED=1 DB_PATH=/app/db/finally.db
WORKDIR /app
COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY backend/app ./app
COPY --from=frontend /build/out ./static
RUN useradd --system --uid 10001 app && mkdir -p /app/db && chown app /app/db
USER app
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1", "--timeout-graceful-shutdown", "3"]
```
Explicit `COPY backend/app` (not `COPY . .`) keeps `.env`, `.venv`, tests and docs out even if `.dockerignore` is wrong.

### `.dockerignore`
```
.git
.github
.claude
.codex
.planning
planning
**/.env*
**/.venv
**/node_modules
**/.next
**/__pycache__
**/.pytest_cache
**/.ruff_cache
frontend/out
backend/static
db
test
scripts
**/*.db
**/*.db-wal
**/*.db-shm
```

### `.env.example` (no quotes, no inline comments: Docker keeps both literally)
```
# Required unless LLM_MOCK=true. OpenRouter API key for chat.
OPENROUTER_API_KEY=your-openrouter-api-key-here
# Optional. Massive (Polygon.io) key for real market data. Empty means the built-in simulator.
MASSIVE_API_KEY=
# Optional. true gives deterministic mock chat responses and needs no OpenRouter key.
LLM_MOCK=false
# Optional. SQLite file. Leave unset: the Docker image sets /app/db/finally.db and --env-file would override it.
# DB_PATH=
```

### `.gitignore` additions (after deleting the `lib/` and `lib64/` lines; verified)
```
.env.*
!.env.example
/db/finally.db*
node_modules/
/frontend/out/
/frontend/.next/
/frontend/next-env.d.ts
*.tsbuildinfo
/backend/static/
/test/test-results/
/test/playwright-report/
```

### Effective quote status (pure, Vitest)
```ts
// frontend/lib/quote-status.ts  (UI-SPEC B8: worse of server and local, never upgrade)
export function effectiveStatus(server: "fresh"|"stale"|"unavailable", quotedAt: number|null, fetchedAt: number|null, now: number) {
  if (server !== "fresh" || quotedAt === null || fetchedAt === null) return server;
  return now - fetchedAt > 60_000 || now - quotedAt > 86_400_000 ? "stale" : "fresh";
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Hand-rolled `StreamingResponse` SSE | `fastapi.sse.EventSourceResponse` | FastAPI 0.135 | Named events, retry, cleanup built in; the heartbeat gap remains |
| `uv sync --extra dev` | `[dependency-groups] dev` | uv current | `uv run pytest` just works; `--no-dev` in Docker |
| `lint` via `next lint` / ESLint | `tsc --noEmit` and `next build` | Next 16 + TS 7 | No ESLint in this project |
| `next dev` writes nothing extra | `next dev` writes `AGENTS.md` | Next 16.4 | Set `agentRules: false` |

**Deprecated/outdated:** FastAPI `@app.on_event` (use `lifespan`); `request.is_disconnected()` polling; MARKET_DATA_DESIGN 14.2 stream (`StreamingResponse`, market-clock cadence, `chat_sequence` field, per-connection try/except); the `chat_sequence` name (PLAN uses `chat_revision`).

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | A fresh named volume mounted over an image directory inherits that directory's ownership, so a `chown`ed `/app/db` is writable by the non-root user | Decision 5 | Container cannot create `finally.db`; fallback is running as root. Verify on first container run |
| A2 | `docker run --env-file <missing>` fails client-side (the lead's note); error text unseen because the daemon is down | Decision 4 | Low: recipe creates the file anyway |
| A3 | `docker stop` finishes in about 3-4 s with the Dockerfile `CMD` (uvicorn proved on Linux, not in Docker) | Decision 5 | A 10 s delay; check and adjust the flag |
| A4 | `npm ci` in `node:24-slim` succeeds as it did on WSL glibc | Decision 5 | Regenerate the lock |
| A5 | A CRLF `.env.example` copied to `.env` breaks values under `docker --env-file` | Decision 7 | Low; `.gitattributes` makes it moot |
| A6 | Docker Desktop VM clock drift after sleep can skew browser-vs-server staleness | Pitfall 9 | Rows show Stale unexpectedly; clamp ages |
| A7 | Container runs fine as uid 10001 with `uv sync --no-install-project` venv owned by root (read-only use) | Dockerfile | Permission error at start; use root |
| A8 | `uv sync --no-install-project` does not need `README.md` | Dockerfile | Build error; copy README or drop the field |
| A9 | `uvicorn` 0.55 (registry newer than the locked 0.40) keeps the same shutdown behavior | Decision 2 | Re-run the stop test if the lock moves |
| A10 | `ghcr.io/astral-sh/uv:0.13.10` copy-from works (tag exists, image not pulled) | Dockerfile | Pin another tag |

## Open Questions (RESOLVED)

1. **Does the first plan keep the existing stream (ROADMAP) or go straight to stream v2?**
   - Known: the ROADMAP walking skeleton uses the existing `create_stream_router(price_cache)`; stream v2 and the four test rewrites follow.
   - Recommendation: follow the ROADMAP (skeleton first), so the old stream tests stay green until the stream-v2 commit rewrites them together.
   - RESOLVED (plan-phase): as recommended. 01-02 mounts the existing stream; 01-08 rewrites the stream and its tests together.
2. **Non-root user or root?** Recommendation: non-root with `chown`, verified at first run, root as the fallback. User decision only if the fallback is hit.
   - RESOLVED (plan-phase): non-root uid 10001 with a chowned /app/db, checked by test/container-smoke.sh (01-03); if it cannot write, the executor stops and asks.
3. **Phase 1 Playwright scope.** ROADMAP says add the PLAN 12 scenarios the slice makes possible: "Fresh start" and "SSE resilience" can run on the production image with the real simulator. Recommendation: include them in `test/` with a restart through `docker restart`; defer the scripted-source scenarios to Phase 2. Needs Docker running.
   - RESOLVED (plan-phase): fresh start runs locally from 01-02 and in the container in 01-10; SSE resilience runs in the container in 01-10; scripted-source scenarios stay in Phase 2.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Docker daemon | Image build, run, stop, volume checks (DEL-01, DEL-03, SC 5) | No (`docker info`: cannot connect to `dockerDesktopLinuxEngine`); CLI 29.9.3 present | | None for container proofs; human checkpoint "start Docker Desktop" |
| Node.js / npm | Frontend build and tests | Yes | 24.21.0 / 11.19.0 | |
| uv | Backend | Yes | 0.13.8 (Docker pins 0.13.10) | |
| Python 3.13 | Backend | Yes via uv | 3.13.18 (system python is 3.14.10; `.python-version` is `3.13`) | |
| Chrome / Playwright | E2E and reconnect checks | Yes | System Chrome works with `channel: "chrome"`; cached `chromium-1208` is older than Playwright 1.65.1 expects (run `npx playwright install chromium` in `test/`, `[ASSUMED]` not run) | |
| WSL2 Ubuntu | Optional Linux checks | Yes (26.04, was stopped) | | |
| Port 8000 | Publish | Free, outside excluded ranges | | Make port a variable later |

**Missing dependencies with no fallback:** a running Docker daemon for every container item.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Backend | pytest 9.x, pytest-asyncio, httpx; `asyncio_mode = "auto"` (already set) |
| Frontend | Vitest 5.1.2, `environment: 'node'`, `frontend/vitest.config.ts` (Wave 0) |
| E2E | Playwright 1.65.1 in `test/` (needs Docker) |
| Quick run | `cd backend && uv run pytest -q` (101 tests ran in about 3 s) and `cd frontend && npm test` |
| Full suite | quick + `npm run typecheck` + `npm run build` + container smoke |

### Phase Requirements to Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| MKT-01 | Boundaries 60 s and 24 h inclusive; unavailable when none; local worse-of | unit | `uv run pytest tests/market/test_freshness.py -q`; `npm test -- quote-status` | Wave 0 |
| MKT-03 | Tracked ticker without quote in frame; status-only frame after 61 s clock jump | unit | `uv run pytest tests/market/test_stream.py -q` | rewrite |
| MKT-04 | `feed_status` first, re-sent on change, heartbeat timing; route test | unit + route | same file | rewrite |
| PLAT-01 | Schema complete, seed order, repeat start unchanged, fresh volume | unit + smoke | `uv run pytest tests/db -q`; container smoke | Wave 0 |
| PLAT-03 | Health body fields | route | `uv run pytest tests/api/test_health.py -q` | Wave 0 |
| WATCH-01 | `GET /api/watchlist` order and quote fields | route + E2E | `uv run pytest tests/api -q`; Playwright "fresh start" | Wave 0 |
| WATCH-04 | Flash direction rules (first quote, unchanged, stale: no flash) | unit | `npm test -- flash` | Wave 0 |
| UI-02 | Connection state machine incl. repeated-error timer; age formatting | unit | `npm test -- connection age` | Wave 0 |
| UI-02 | Reconnect without reload after backend restart | E2E | Playwright "SSE resilience" via `docker restart` | Wave 0, Docker |
| DEL-01 | Loopback publish, named volume, one worker | smoke | `docker port finally`, `docker volume ls`, `docker exec finally ps` | manual script, Docker |
| DEL-03 | No `.env` in image; every variable in `.env.example` | unit + smoke | `uv run pytest tests/test_env_example.py -q` (scan `app/` for env names); `docker run --rm finally ls -a /app` has no `.env` | Wave 0, Docker |
| SC 5 | `docker stop` under 5 s with an open stream | smoke | time `docker stop` with `curl -N` running | Docker |

### Sampling Rate
- Per task commit: `uv run pytest -q` and `npm test`.
- Per wave merge: add `npm run typecheck`, `npm run build`, `uv run ruff check app tests`.
- Phase gate: all green plus the container checks, before `/gsd-verify-work`. Container checks need the human checkpoint.

### Wave 0 Gaps
- [ ] `backend/tests/db/`, `backend/tests/api/`, `tests/market/test_freshness.py`, `tests/market/test_quotes.py`, `tests/test_env_example.py`
- [ ] `frontend/vitest.config.ts`, `frontend/lib/*.test.ts`
- [ ] `test/package.json`, `test/playwright.config.ts` (`workers: 1`, `fullyParallel: false`, baseURL `http://localhost:8000`, `channel` or installed Chromium)
- [ ] `httpx` in the dev group; move dev tools to `[dependency-groups]`

## Security Domain

`security_enforcement` is enabled (ASVS level 1, blocking on high).

### Applicable ASVS Categories
| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication / V3 Session | No (unauthenticated single-user, loopback only) | Out of scope by PLAN |
| V4 Access Control | Partly | Loopback-only publish (`127.0.0.1:8000:8000`); Host/Origin checks are PLAT-07, Phase 2 |
| V5 Input Validation | Minimal in Phase 1 | No mutating endpoints; no path or query parameters; tickers come from the database |
| V7 Errors and logging | Yes | No stack traces in responses (FastAPI default 500 is generic); do not log env values |
| V8 Data protection | Yes | `.dockerignore` plus explicit `COPY`; no secret in any layer; `.env.example` placeholders only |
| V12 Files and resources | Yes | `StaticFiles` serving (traversal attempts 404, proven) |
| V14 Configuration | Yes | Locked installs (`uv sync --frozen`, `npm ci`); no `litellm` yet; non-root user; disable `/docs`, `/redoc`, `/openapi.json` |

### Known Threat Patterns
| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Secret baked into an image layer | Information disclosure | `.dockerignore`, explicit COPY, check `docker run --rm finally ls -a /app` and `docker history --no-trunc` |
| Container published on all interfaces | Spoofing / Info disclosure | `-p 127.0.0.1:8000:8000`; verify with `docker port finally` |
| DNS rebinding or foreign page reading the local API | Information disclosure | Phase 1 exposes only read-only simulated prices (accepted risk, severity low); PLAT-07 Host and Origin checks land in Phase 2 |
| Path traversal via static mount | Tampering | Starlette `StaticFiles` (4 attempts returned 404) |
| Dependency supply chain | Tampering | Lockfiles with hashes, `npm ci`, exact versions, grouped lockfile review checkpoint, do not install `litellm` this phase |
| Container root | Elevation | Non-root user with `/app/db` ownership; root only as documented fallback |
| Unbounded SSE connections | Denial of service | Local single user; each stream costs one generator and one 0.3 ms read per second. Accepted |

No high-severity item remains open for Phase 1 beyond the items marked unproven and scheduled (container checks).

## Sources

### Primary (HIGH confidence)
- Context7 `/vercel/next.js`: static export unsupported features, rewrites warning behavior
- Context7 `/websites/fastapi_tiangolo`: `ServerSentEvent` fields, `raw_data`, comment frames, keepalive "when there hasn't been any message"
- FastAPI 0.165.0 source read from the scratch venv: `fastapi/sse.py`, `fastapi/routing.py` (`_PING_INTERVAL`, `anyio.fail_after`)
- docs.docker.com/engine/storage/volumes and /reference/cli/docker/container/stop (fetched)
- npm registry and PyPI via `npm view`, `uv add`, legitimacy seam, registry HTTP APIs (2026-11-29)
- Repo files read: `01-CONTEXT.md`, `01-UI-SPEC.md`, `REQUIREMENTS.md`, `ROADMAP.md`, `STATE.md`, `research/SUMMARY.md`, `PITFALLS.md` (sections 15, 16, 23-28, 34), `planning/MARKET_DATA_DESIGN.md` (sections 1-18), `backend/app/market/*.py`, `backend/tests/market/*.py`, `backend/pyproject.toml`, `.gitignore`
- `planning/PLAN.md` (supplied as project context): sections 2, 5, 6, 7, 8, 10, 11, 12

### Secondary (MEDIUM confidence)
- `.planning/research/STACK.md` for version pins and idioms not re-run here (Docker base-image choice, vitest peers)

### Tertiary (LOW confidence)
- Docker Desktop clock drift, CRLF in env files, `--env-file` error text: not run, listed in the Assumptions Log

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH. Versions and lock behavior proven; legitimacy seam flags are recency-only.
- Architecture: HIGH for SSE, SQLite, static serving and dev loop (all run); MEDIUM for frontend store details.
- Pitfalls: HIGH for the eleven above that were reproduced; MEDIUM for Docker items.
- Container behavior: LOW until the daemon runs.

**Research date:** 2026-11-29
**Valid until:** 2026-12-06 (fast-moving pins: Next, uvicorn, FastAPI; re-check before locking)
