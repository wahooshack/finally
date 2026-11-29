<!-- GSD:project-start source:PROJECT.md -->

## Project

**FinAlly (Finance Ally)**

FinAlly is a visually stunning AI-powered trading workstation that streams live market data, lets one user trade a simulated $10,000 portfolio, and includes an LLM chat assistant that analyzes positions and executes trades on the user's behalf. It looks and feels like a modern Bloomberg terminal with an AI copilot. It is the capstone of an agentic AI coding course, built entirely by coding agents, and runs as one local Docker container for students and demos.

**Source of truth:** `planning/PLAN.md` is the contract for all product behavior. This file tracks execution and does not restate every rule. If the two disagree, PLAN.md wins.

**Core Value:** The live trading loop plus AI copilot works end to end: prices stream, trades execute correctly, and the AI really executes trades and reports what actually happened.

### Constraints

- **Tech stack**: FastAPI on Python 3.13 with `uv`; Next.js TypeScript static export; SQLite; Tailwind; Lightweight Charts; SSE via `EventSource` — fixed by PLAN.md
- **LLM**: LiteLLM via OpenRouter, `openrouter/openai/gpt-oss-120b` on Cerebras with structured outputs; use the cerebras skill — fixed by PLAN.md
- **Deployment**: one container, one port (8000), one worker, published on 127.0.0.1 only — the app is unauthenticated
- **Security**: secrets only at runtime through `--env-file`; `.env` never enters the build context
- **Correctness**: no provider, LLM or subscription call inside a write transaction; one execution per intended action
- **Code style**: simple, incremental, short modules, latest library APIs, no defensive programming, no emojis, `uv run` / `uv add` only — user's global rules
- **Debugging**: reproduce and prove the root cause before fixing — user's global rules
- **Visual**: dark theme with accent yellow `#ecad0a`, blue `#209dd7`, purple `#753991`; text or symbols alongside color

<!-- GSD:project-end -->

<!-- GSD:stack-start source:research/STACK.md -->

## Technology Stack

## Headline Findings (read these first)

## Recommended Stack

### Core Technologies

| Technology | Version | Purpose | Why Recommended | Confidence |
|------------|---------|---------|-----------------|------------|
| Python | 3.13 (`python:3.13-slim-trixie`; local 3.13.18) | Backend runtime | Fixed by PLAN. Trixie base image was rebuilt 2026-11-28 and is the current Debian stable line. | HIGH |
| uv | 0.13.10 in Docker (local 0.13.8) | Project and lockfile manager | Fixed by PLAN. Copy the pinned binary with `COPY --from=ghcr.io/astral-sh/uv:0.13.10 /uv /uvx /bin/` (official uv Docker guide). | HIGH |
| FastAPI | 0.165.0 (floor `>=0.135.0`) | HTTP API, SSE, static mount | 0.135.0 added native SSE. Raise the current `>=0.115.0` floor. Requires Starlette `>=1.6.0`. | HIGH |
| Starlette | 1.10.0 (transitive, do not pin) | ASGI toolkit | Pulled in by FastAPI. Existing tests pass on it. | HIGH |
| uvicorn | 0.55.0 (`uvicorn[standard]`) | ASGI server, exactly one worker | Released 2026-11-28 (one day old); if that worries you, the lock may hold the prior 0.54.x, the app uses nothing new. Keep `[standard]` as already declared. | HIGH |
| Pydantic | 2.14.4 (transitive via FastAPI) | Request validation, LLM plan schema | Do not add separately; FastAPI and LiteLLM both require it. | HIGH |
| sqlite3 (stdlib) | SQLite bundled with Python | Persistence | See "SQLite idiom". No driver dependency, matches PLAN's `BEGIN IMMEDIATE` and separate-connection tests. | HIGH |
| LiteLLM | `==1.110.2` provisional (see below) | LLM call via OpenRouter | Fixed by PLAN. Exact pin because of the supply-chain incidents. | MEDIUM (pin), HIGH (need to pin) |
| Node.js | 24 (`node:24-slim`; local 24.21.0, npm 11.19) | Frontend build stage | Fixed by PLAN. Debian glibc base, so native optional deps (SWC, Tailwind oxide, lightningcss) resolve. Do not use Alpine. | HIGH |
| Next.js | 16.4.6 | React framework, static export | `output: 'export'` produces `out/`. Turbopack is the default for dev and build. Requires Node `>=20.9`. | HIGH |
| React / React DOM | 19.3.1 | UI | Next 16 peer range `^19.0.0`. | HIGH |
| TypeScript | 7.0.2 (native compiler) | Types and `tsc --noEmit` | Next docs: install `typescript@^7`, Next uses project-local `tsc` by default, no config needed. Fast type check. | HIGH |
| Tailwind CSS | 4.3.5 with `@tailwindcss/postcss` 4.3.5 | Styling | v4 is CSS-first: `@import "tailwindcss";` and an `@theme { --color-accent: #ecad0a; ... }` block in `globals.css`. No `tailwind.config.js`, no autoprefixer, no postcss-import. | HIGH |
| lightweight-charts | 5.3.0 (dep: fancy-canvas 2.1.0) | Price chart, sparklines, P&L chart | Fixed by PLAN. v5 API (see "Lightweight Charts idioms"). Apache-2.0 with an attribution requirement. | HIGH |

### Supporting Libraries

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| massive | 2.12.0 (existing dep, floor `>=1.0.0`) | Massive/Polygon REST client | Already used by the market core. Tests pass on 2.12.0 in a scratch copy. |
| numpy | 2.5.5 (existing dep) | Simulator math | Already used. Tests pass on 2.5.5. |
| rich | 15.0.0 (existing dep) | Demo script output | Only `market_data_demo.py` uses it; leave alone. |
| httpx | 0.29.0 (dev) | Required by Starlette `TestClient` | Add for API route tests. Verified: `TestClient.stream()` on an infinite SSE endpoint iterates and exits cleanly on Starlette 1.10, so route tests do not need a live server. |
| vitest | 5.1.2 (needs `vite` 8.4.0 as a peer; needs Node `^22.12 or ^24`) | Frontend unit tests | PLAN says pure logic only, so `environment: 'node'`, no jsdom, no Testing Library. |
| @playwright/test | 1.65.1 | E2E from the host | Own `test/package.json`. Install with `npx playwright install chromium`. `workers: 1`, `fullyParallel: false`, `use.baseURL: 'http://localhost:8000'`. |
| @types/node | `^24` (24.19.4) | Node typings | Match the Node 24 runtime. Do not take 26.x. |
| @types/react / @types/react-dom | 19.3.3 / 19.3.0 | React typings | Required by TS. |

### Development Tools

| Tool | Version | Purpose | Notes |
|------|---------|---------|-------|
| pytest | 9.2.0 | Backend tests | Current. |
| pytest-asyncio | 1.5.0 | Async tests | `tests/conftest.py` overrides the `event_loop_policy` fixture, which 1.5 reports as deprecated (warning only, 101 pass). Migrate to the `pytest_asyncio_loop_factories` hook when touching conftest. |
| ruff | 0.17.6 | Lint and format | Change `target-version` to `py313` and `requires-python` to `>=3.13` (PLAN requires 3.13). |
| pytest-cov | 7.1.0 | Coverage | Already declared. |

## Version Pins and Lock Policy

- `requires-python = ">=3.13"`, ruff `target-version = "py313"`.
- Raise floors: `fastapi>=0.135.0`, `uvicorn[standard]>=0.40`, keep others.
- Add `litellm==1.110.2` (exact `==`, not `>=`).
- Move dev tooling from `[project.optional-dependencies] dev` to `[dependency-groups] dev` (`uv add --dev ...`). uv installs the `dev` group by default for `uv sync` and `uv run`, and `uv sync --no-dev` removes it in Docker. The current extras form requires `--extra dev` every time.
- LiteLLM pin rationale: PyPI release dates from today's registry query show 1.110.2 uploaded 2026-11-20 (nine days old, a month after the 2026-10-21 incident, not yanked). Newer builds exist (1.110.4 on 11-25, 1.111.1 on 11-29) but have had no soak time. LiteLLM ships many parallel patch lines (1.103 to 1.111), so "latest" is not a meaningful target. The planner should re-check PyPI and the LiteLLM security page at install time and choose a release at least a week old and later than 1.107.0.
- Optional hardening, not required: `[tool.uv] exclude-newer = "7 days"` (uv supports relative durations) would apply a soak window to the whole lock.

## Idioms

### SSE with FastAPI 0.165 (replaces hand-rolled StreamingResponse)

- Use `raw_data=` with your own `json.dumps(..., allow_nan=False)`. `data=` is always JSON-encoded by FastAPI and would re-encode a string (quoted). The existing tested payload builders keep working unchanged, and NaN stays rejected as PLAN requires.
- `event="feed_status"` maps to `addEventListener("feed_status", ...)` in the browser. Unnamed events arrive at `onmessage`. This matches PLAN's "named `feed_status` event, sent first".
- Heartbeat: FastAPI inserts `: ping` after 15 s of idleness. That satisfies PLAN's 15-second heartbeat when no data flows. The interval is a module constant (`fastapi.routing._PING_INTERVAL`), not a parameter. A test that needs it shorter can monkeypatch it, as the probe did. Comments are invisible to `EventSource`, so the frontend cannot observe heartbeats; connection health is the `onopen`/`onerror` state.
- Drop `request.is_disconnected()` polling. Wrap cleanup in `try/finally`.
- Keep the router factory (`create_stream_router`) building its own `APIRouter`; unchanged.
- Run uvicorn with `--timeout-graceful-shutdown 3` (flag verified in 0.55.0). Open SSE connections otherwise hold `docker stop` until the 10 s kill.
- `retry:` directive: `ServerSentEvent(retry=1000)` on the first event reproduces the current `retry: 1000` behavior if wanted.

### SQLite idiom (stdlib sqlite3, Python 3.13, single worker)

- PLAN's guarantees (`BEGIN IMMEDIATE`, no provider calls inside a write transaction, separate connections in contention tests) are plain synchronous code. A transaction is one function: begin, read, validate, write, commit.
- aiosqlite is a thread-plus-queue wrapper over the same `sqlite3`. It adds a dependency, and a shared aiosqlite connection lets other tasks interleave statements between `await`s, the opposite of what an immediate transaction wants. Per its 0.22 changelog, a connection that is not closed or stopped leaves its helper thread running (and emits a `ResourceWarning`), one more lifecycle to manage for no benefit here.
- Connections are cheap. Open one per operation and close it; this gives real cross-connection concurrency for the PLAN's overlapping-buy tests.
- `autocommit=True` plus manual `BEGIN`/`COMMIT`/`ROLLBACK` is the documented pattern for explicit control on 3.12+ (Python 3.13 docs). Do not use legacy `isolation_level` handling, and do not use `autocommit=False` for this (it keeps a transaction always open and defers locking).
- Add `PRAGMA synchronous=NORMAL` once with WAL (safe in WAL, faster commits).
- Call sync service functions from async code with `await asyncio.to_thread(fn, ...)`. Declare plain REST handlers as `def` (FastAPI runs them in its threadpool) or call the same functions through `to_thread`. Per-request connection, closed in `finally`.
- The background snapshot and reconciler loops and the once-a-second `state_version`/`chat_sequence` read in the SSE loop use `to_thread` too, so a briefly blocked write never stalls the event loop.
- Docker note: keep the DB on the named volume (ext4 inside the Docker VM). Do not bind-mount the DB from a Windows host path, WAL's shared-memory file does not work reliably on such mounts.

### LiteLLM + OpenRouter + gpt-oss-120b on Cerebras

- OpenRouter's public endpoints API (queried today) lists a Cerebras endpoint for `openai/gpt-oss-120b`: tag `cerebras/fp16`, 131,072 context, 40,960 max completion, supports `response_format`, `structured_outputs`, `reasoning_effort`, `tools`. Price 0.35 / 0.75 USD per million tokens. (HIGH)
- LiteLLM 1.110.2 OpenRouter transform merges `extra_body` into the top-level request body (read from the sdist), so `extra_body={"provider": {...}}` reaches OpenRouter as the `provider` routing object. (HIGH)
- LiteLLM converts a Pydantic class passed as `response_format` using OpenAI's `to_strict_json_schema`, producing `{"type":"json_schema","json_schema":{"name":..., "schema":..., "strict": true}}`. (HIGH, read from source)
- OpenRouter `provider.order` alone falls back to other providers when Cerebras fails, because `allow_fallbacks` defaults to true. `require_parameters: true` limits routing to endpoints supporting every request parameter. (HIGH, OpenRouter docs)
- Supported: `anyOf` below the root, local non-recursive `$ref`/`$defs`, `const`, `enum`, `additionalProperties: false` everywhere, root must be an object, depth 10, 500 properties.
- **Not supported: `oneOf`, `allOf`, `not`, `pattern`, `format`, `minItems`/`maxItems`, recursive schemas.**
- Verified by running `to_strict_json_schema`: a Pydantic `Field(discriminator="type")` union emits **`oneOf` plus a `discriminator`** (rejected), while a plain `Trade | WatchlistAdd | WatchlistRemove` union with a `Literal["trade"]`-style tag field per member emits **`anyOf`** with `const` tags (accepted). Use the plain union with `model_config = ConfigDict(extra="forbid")` on every member. It is still a strict discriminated union semantically (the literal `type` decides the member), which meets PLAN's requirement.
- Keep the wire schema bare. Put the PLAN's limits (at most 10 actions, ticker regex, quantity range, 4,000-char message) in `field_validator`/`model_validator` functions, which do not change the emitted JSON schema. `Field(max_length=...)`, `pattern=`, or list length constraints would add keywords Cerebras rejects.

### Cerebras skill currency check (`.claude/skills/cerebras/SKILL.md`)

| Skill guidance | Status | Action |
|----------------|--------|--------|
| `MODEL = "openrouter/openai/gpt-oss-120b"` | Current. Cerebras endpoint exists on OpenRouter. | Keep. |
| `EXTRA_BODY = {"provider": {"order": ["cerebras"]}}` | Works (LiteLLM merges it), but incomplete. `order` permits silent fallback to other providers. | Add `"allow_fallbacks": False, "require_parameters": True`. |
| `reasoning_effort="low"` | Current for gpt-oss on Cerebras. | Keep. |
| Sync `completion(...)` | Wrong for a FastAPI event loop and for PLAN's deadline and retry rules. | Use `acompletion(..., timeout=30, num_retries=0)`. |
| `response_format=MyBaseModelSubclass` | Current, but a discriminated union breaks Cerebras strict mode. | Plain `anyOf` union, `extra="forbid"`, bounds in validators. |
| `uv add litellm pydantic` | Unsafe as written (installs latest). `pydantic` already arrives via FastAPI. | `uv add "litellm==<pinned>"` after checking the release is post-incident and a week old. |
| Not mentioned | LiteLLM fetches a cost map from GitHub on import. | Set `LITELLM_LOCAL_MODEL_COST_MAP=True`. |

### Next.js 16 static export

- `next.config.ts`: `output: 'export'`. Server Actions, rewrites, redirects, headers, proxy, cookies, default image loader, and dynamic routes without `generateStaticParams` are unsupported (official static export guide). The app is a single page at `/`, so none are needed. Output is `out/`; `out/404.html` is emitted. FastAPI's `StaticFiles(directory=<abs path>, html=True)` serves it.
- Use an absolute static directory computed from `__file__` in `app/main.py`, not a cwd-relative `"static"`. Mount it last, after all `/api` routes.
- Browser-only code (`EventSource`, `window`, Lightweight Charts) belongs in Client Components and in `useEffect`; they are prerendered at build time otherwise.
- Do not use `next/image` (needs `images.unoptimized`) or `next/font/google` (fetches fonts from the network at build, which breaks isolated Docker builds). Use a system monospace font stack.
- **Dev workflow trap (MEDIUM, needs a spike):** `rewrites` are unsupported with `output: 'export'`, so there is no supported way to proxy `/api` to `127.0.0.1:8000` from `next dev` while export is on. Preferred approach: enable `output: 'export'` only for production builds and, in development, add a `rewrites()` proxy to the backend with `compress: false` (so SSE is not buffered). Fall back to "`next build`, let FastAPI serve `out/`" if SSE through the dev proxy misbehaves.
- No ESLint. `next lint` is gone in 16, and `typescript-eslint` 8.74 peers `typescript <6.1`, which conflicts with TS 7. Type safety comes from `next build` and `tsc --noEmit`. Accessibility is covered by the PLAN's Playwright keyboard scenarios.
- Scaffold by hand rather than `create-next-app` (the generated sample page, fonts, and images are pure deletions). Minimal dependencies: `next`, `react`, `react-dom`, `lightweight-charts`; dev: `typescript`, `@types/node@^24`, `@types/react`, `@types/react-dom`, `tailwindcss`, `@tailwindcss/postcss`, `vitest`.
- State: no state library. A small module-level store read with `useSyncExternalStore` for the 2 Hz SSE quote cache, plus ordinary `useState`/`useReducer` for the rest. React context for a fast-changing quote map would re-render the whole tree.
- Lockfile pitfall (MEDIUM): `package-lock.json` is generated on Windows but `npm ci` runs on Linux. Next (SWC), Tailwind v4 (oxide), and lightningcss ship per-platform optional packages. npm 11 normally records all of them, but if `npm ci` in the Docker build fails with a missing `@next/swc-linux-x64-gnu`, `@tailwindcss/oxide-linux-x64-gnu`, or `lightningcss-linux-x64-gnu`, regenerate the lock. The PLAN's clean-container smoke check will catch this.

### Tailwind CSS 4.3

### Lightweight Charts 5.3 idioms

- Create: `const chart = createChart(el, { autoSize: true, ... })`; `const line = chart.addSeries(LineSeries, opts)`. Import every series type explicitly. Create once in `useEffect`, call `chart.remove()` in cleanup.
- Time: `UTCTimestamp` is seconds (`Math.floor(Date.now()/1000)`), strictly ascending and unique. SSE ticks arrive every 500 ms, so two ticks can share a second: `series.update(point)` replaces when `time === last`, appends when greater. Use `update()` for live ticks, `setData()` only for initial load or full replacement (P&L history poll).
- **Gaps:** a whitespace point is an object with only `time` (`{ time }`). Never use `value: null`, `undefined`, or `NaN`. For the P&L chart map every snapshot with `total_value === null` to `{ time }`, and insert a whitespace point at each `session_id` or `market_mode` boundary so the line never connects across a simulator reset.
- **Reference line:** `series.createPriceLine({ price: 10000, color, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: "Start $10,000" })`.
- **Session boundary labels:** `createSeriesMarkers(series, [...])` (a v5 primitive, `markers.setMarkers([...])`). A marker's time must match an existing data point, so place it on the first real point of the new session.
- **Sparklines:** same API, minimal options: hide both price scales and the time scale (`rightPriceScale: { visible: false }`, `timeScale: { visible: false }`), disable grid lines and crosshair, `handleScroll: false`, `handleScale: false`, `layout.attributionLogo: false`, a thin `LineSeries` with `lastValueVisible: false`, `priceLineVisible: false`. Ten sparklines plus the main chart and the P&L chart is 12 chart instances, which is fine.
- **Licence:** Apache-2.0 requires the TradingView attribution notice and a link to https://www.tradingview.com on a public page. Either leave `attributionLogo` on for one chart (the main chart) or add a footer line with the NOTICE text and link. Do not strip it from every chart with no page-level notice.
- Keep bounded buffers (PLAN: 1,000 points per ticker) as plain arrays in the store; the series is a view of that buffer.

### Testing

- **Frontend unit:** Vitest 5.1.2, `environment: 'node'`, tests colocated or in `frontend/tests/`. Use relative imports (no path alias needed, avoids `vite-tsconfig-paths`). `vi.useFakeTimers()` covers quote-age and stale-transition logic. Node's built-in `node:test` was rejected because TS sources under Next's `moduleResolution: bundler` use extensionless imports, which Node's type stripping cannot resolve.
- **E2E:** Playwright 1.65.1 in `test/` with its own `package.json`. Chromium only. `workers: 1`, `fullyParallel: false`, `baseURL` from env. No `webServer` block (the app is the Docker container). The deterministic market source and reset controls must come from a separate test entrypoint module (for example `app.testing:app`, selected by the container command in the test harness), never a flag or route in the production app (PLAN Section 12).
- **Backend:** pytest 9.2.0, `asyncio_mode = "auto"` (already set), `httpx` for `TestClient`. Chat-provider tests should patch the single `acompletion` call site; `LLM_MOCK` is the normal path.

### Docker (multi-stage, PLAN Section 11)

- The two-step `uv sync` (dependencies first, project second) follows the official uv Docker guide for layer caching. `--frozen` uses the lock as committed, as PLAN states (`--locked` is stricter and fails if the lock is out of date; prefer it once the lock is stable).
- Running `uvicorn` from the venv `PATH` means uv itself is not invoked at runtime. A `.dockerignore` must exclude `.env*` (except `.env.example`), `.venv`, `node_modules`, `.next`, `out`, `db/`, `__pycache__`.
- The host mapping stays `-p 127.0.0.1:8000:8000`; uvicorn binds `0.0.0.0` only inside the container.

## Installation

# Backend (from backend/)

# Frontend (from frontend/)

# E2E (from test/)

## Alternatives Considered

| Recommended | Alternative | When to Use Alternative |
|-------------|-------------|-------------------------|
| stdlib `sqlite3` + `to_thread` | aiosqlite 0.22.1 | Only if the app became a high-concurrency async service with many simultaneous readers. Not this project. |
| `fastapi.sse.EventSourceResponse` | Keep existing `StreamingResponse` generator | If a phase wants zero churn to tested `stream.py`. Then add a literal `: ping\n\n` heartbeat and keep `is_disconnected()`. Native SSE is smaller. |
| `fastapi.sse.EventSourceResponse` | sse-starlette 3.7.1 | Not needed since FastAPI 0.135 has built-in support. |
| Vitest 5.1.2 | `node:test`, Jest | Only if avoiding the Vite dependency tree matters more than extensionless TS imports and fake timers. |
| TypeScript 7.0.2 | TypeScript 6.0.3 | If ESLint with `typescript-eslint` becomes a requirement (it peers `<6.1`). |
| Plain union (`anyOf`) | Pydantic discriminated union (`oneOf`) | When the target provider accepts `oneOf`. Cerebras strict mode does not. |
| Hand-scaffolded Next project | `create-next-app` | If you prefer the generator; delete its sample page, fonts, and images. |

## What NOT to Use

| Avoid | Why | Use Instead |
|-------|-----|-------------|
| `litellm` unpinned, `>=`, or `uv add` without checking the release | Two PyPI compromises (Mar 2026: 1.82.7/1.82.8; Oct 2026: 1.107.0). The dev machine holds the live OpenRouter key. | Exact `==` pin, soaked release, `uv sync --frozen`. |
| `extra_body provider order` alone | Silent fallback to non-Cerebras providers; no guarantee about structured output support. | Add `allow_fallbacks: False` and `require_parameters: True`. |
| Sync `litellm.completion` in handlers | Blocks the event loop up to the 30 s deadline. | `await acompletion(..., timeout=30, num_retries=0)`. |
| Pydantic `Field(discriminator=...)` in the LLM schema | Emits `oneOf`, which Cerebras strict mode rejects. | Plain union plus `Literal` tag, `extra="forbid"`, validators for bounds. |
| `maxItems`, `maxLength`, `pattern` in the LLM schema | Unsupported keywords in Cerebras strict mode. | Enforce after parsing. |
| aiosqlite, SQLAlchemy, any ORM | Extra layer over a handful of explicit-transaction statements. | stdlib `sqlite3`. |
| `autocommit=False` or legacy `isolation_level` for write transactions | Does not give an explicit `BEGIN IMMEDIATE` boundary. | `autocommit=True` plus manual `BEGIN IMMEDIATE`. |
| Bind-mounting the SQLite file from a Windows host path | WAL shared memory is unreliable there. | Named Docker volume. |
| `sse-starlette`, `python-dotenv`, `requests` | Redundant: native SSE, `uv run --env-file`, httpx/LiteLLM. | Nothing. |
| ESLint, `typescript-eslint`, `next lint` | Removed in Next 16 and incompatible with TS 7. | `tsc --noEmit` and `next build`. |
| `next/image`, `next/font/google`, Server Actions, `rewrites` in the export build | Unsupported or network-dependent under static export. | Plain `<img>`/SVG, system font stack, client `fetch`, dev-only rewrites. |
| `lightweight-charts` v4 API names (`addLineSeries`, `series.setMarkers`, chart `watermark`) | Removed in v5; old snippets mislead agents. | `addSeries(LineSeries)`, `createSeriesMarkers`. |
| `value: null` / `NaN` to make chart gaps | Not valid chart data. | Time-only whitespace points. |
| Alpine for the Node or Python stages | musl breaks native optional packages (SWC, Tailwind oxide, lightningcss). | `node:24-slim`, `python:3.13-slim-trixie`. |
| Jest, jsdom, Testing Library, Storybook | PLAN limits frontend unit tests to pure logic; component behavior is Playwright's job. | Vitest in `node` environment. |
| A state library (Redux, Zustand) or React Query/SWR | A single SSE feed plus a handful of fetches does not justify one. | `useSyncExternalStore` store plus `fetch`. |

## Stack Patterns by Variant

- Do not import or call `litellm` at all (import it lazily inside the real-provider function). LiteLLM has a large dependency tree (boto3, tokenizers, huggingface-hub) and slow import; the mock path, tests, and E2E then start fast and never touch the network or the supply-chain surface at runtime.
- `next dev` with a dev-only `rewrites()` proxy to `127.0.0.1:8000` and `compress: false`, export mode disabled in dev. Verify SSE streams through it in the first frontend phase; otherwise use build-and-serve.
- Nothing in the stack changes; `massive` 2.12.0 is already installed and imported only by the Massive source.

## Version Compatibility

| Package A | Compatible With | Notes |
|-----------|-----------------|-------|
| fastapi 0.165.0 | starlette `>=1.6.0`, pydantic `>=2.9` | Existing 101 market tests pass on starlette 1.10.0 (run in scratch copy). |
| litellm 1.110.2 | pydantic `>=2.11` (`<3`), openai `>=2.20`, Python `<3.16` | Brings aiohttp, boto3, tokenizers, huggingface-hub, tiktoken. Heavy but fixed by PLAN. |
| next 16.4.6 | react / react-dom `^19.0.0`, Node `>=20.9` | `sass`, `@playwright/test` peers are optional. |
| typescript 7.0.2 | next 16.4.6 | Native `tsc` CLI is used by default for `next build`. Not compatible with `typescript-eslint` 8.74 (`<6.1`). |
| vitest 5.1.2 | vite `^6.4 or ^7 or ^8` (peer, required), Node `^22.12 or ^24` | Current vite is 8.4.0. `@types/node` optional peer `^22 or >=24`. |
| tailwindcss 4.3.5 | @tailwindcss/postcss 4.3.5 | Keep both on the same version. |
| lightweight-charts 5.3.0 | fancy-canvas 2.1.0 | Custom primitives import `CanvasRenderingTarget2D` from `fancy-canvas`. |
| pytest-asyncio 1.5.0 | pytest 9.2.0 | `event_loop_policy` fixture override in `tests/conftest.py` is deprecated, still works. |

## Open verification items (could not be closed in this research)

## Sources

- PyPI JSON API, queried 2026-11-29: fastapi 0.165.0, starlette 1.10.0, uvicorn 0.55.0, litellm 1.111.1 (release timeline for 1.108 to 1.111), pydantic 2.14.4, aiosqlite 0.22.1, pytest 9.2.0, pytest-asyncio 1.5.0, httpx 0.29.0, ruff 0.17.6, uv 0.13.10 (HIGH)
- npm registry, queried 2026-11-29: next 16.4.6, react 19.3.1, typescript 7.0.2, tailwindcss 4.3.5, lightweight-charts 5.3.0, vitest 5.1.2, @playwright/test 1.65.1, vite 8.4.0, peer/engine metadata (HIGH)
- Context7 `/websites/fastapi_tiangolo`, `/tradingview/lightweight-charts`, `/vercel/next.js`, `/tailwindlabs/tailwindcss.com`, `/vitest-dev/vitest`, `/berriai/litellm`, `/websites/litellm_ai` (HIGH)
- https://fastapi.tiangolo.com/tutorial/server-sent-events/ and FastAPI 0.165.0 `fastapi/sse.py` and `fastapi/routing.py` source (ping interval, encoding) (HIGH)
- Live probes run in a scratch directory (not the project): SSE wire format, ping, disconnect cancellation, TestClient streaming; sqlite3 `BEGIN IMMEDIATE` contention; Pydantic `oneOf` versus `anyOf` schema emission; full backend dependency upgrade with 101 tests passing (HIGH)
- https://docs.python.org/3.13/library/sqlite3.html (autocommit and transaction control) (HIGH)
- https://openrouter.ai/docs/guides/routing/provider-selection (`order`, `allow_fallbacks`, `require_parameters`) and https://openrouter.ai/docs/guides/features/structured-outputs (HIGH)
- https://openrouter.ai/api/v1/models/openai/gpt-oss-120b/endpoints (Cerebras endpoint parameters, queried live) (HIGH)
- https://inference-docs.cerebras.ai/capabilities/structured-outputs (supported and unsupported schema keywords) and https://inference-docs.cerebras.ai/models/openai-oss (HIGH)
- LiteLLM 1.110.2 sdist source (`openrouter/chat/transformation.py` behavior via Context7, `llms/base_llm/base_utils.py`, `litellm_core_utils/get_model_cost_map.py`), read as text only (HIGH)
- LiteLLM incidents: https://docs.litellm.ai/blog/security-update-march-2026, https://bleepingcomputer.com/news/security/litellm-release-pipeline-hacked-to-distribute-info-stealer-malware, https://www.stepsecurity.io/blog/litellm-1-107-0-compromised-pypi-backdoored-wheels-credential-stealer, https://socket.dev/blog/litellm-compromise (MEDIUM-HIGH: multiple independent reports agree on versions and dates; attribution of the October incident differs between sources, which does not affect the guidance)
- https://nextjs.org/docs/app/guides/static-exports and https://nextjs.org/docs/app/api-reference/config/typescript (HIGH)
- https://docs.astral.sh/uv/guides/integration/docker/ and https://docs.astral.sh/uv/reference/settings/#exclude-newer (HIGH)

<!-- GSD:stack-end -->

<!-- GSD:conventions-start source:CONVENTIONS.md -->

## Conventions

Conventions not yet established. Will populate as patterns emerge during development.
<!-- GSD:conventions-end -->

<!-- GSD:architecture-start source:ARCHITECTURE.md -->

## Architecture

Architecture not yet mapped. Follow existing patterns found in the codebase.
<!-- GSD:architecture-end -->

<!-- GSD:skills-start source:skills/ -->

## Project Skills

| Skill | Description | Path |
|-------|-------------|------|
| cerebras-inference | Use this to write code to call an LLM using LiteLLM and OpenRouter with the Cerebras inference provider | `.claude/skills/cerebras/SKILL.md` |
<!-- GSD:skills-end -->

<!-- GSD:workflow-start source:GSD defaults -->

## GSD Workflow Enforcement

Before using Edit, Write, or other file-changing tools, start work through a GSD command so planning artifacts and execution context stay in sync.

Use these entry points:
- `/gsd-fast` for a trivial task inline, with no subagents and no PLAN.md
- `/gsd-quick` for small fixes, doc updates, and ad-hoc tasks
- `/gsd-debug` for investigation and bug fixing
- `/gsd-execute-phase` for planned phase work

Do not make direct repo edits outside a GSD workflow unless the user explicitly asks to bypass it.
<!-- GSD:workflow-end -->

<!-- GSD:profile-start -->

## Developer Profile

> Profile not yet configured. Run `/gsd-profile-user` to generate your developer profile.
> This section is managed by `generate-claude-profile` -- do not edit manually.
<!-- GSD:profile-end -->
