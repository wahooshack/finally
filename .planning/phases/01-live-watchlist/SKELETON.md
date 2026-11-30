# Walking Skeleton - FinAlly

**Phase:** 1
**Generated:** 2026-11-29
**Built by:** 01-01 (approved dependency set), 01-02 (schema choice, then the tracer in the browser), 01-03 (same slice in the container)

## Capability Proven End-to-End

> A trader starts the backend on an empty database, opens the page it serves, and sees the 10 default tickers in PLAN order with prices that keep changing.

The path: `init_db` writes the schema and seed (real DB write) -> `GET /api/watchlist` reads it (real DB read) -> Next.js static export served by FastAPI renders it -> `GET /api/stream/prices` (existing SSE router) updates the prices. Proven by `test/tests/fresh-start.spec.ts` in real Chrome, first against a local uvicorn (01-02), later against the container (01-10).

## Architectural Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Contract | `planning/PLAN.md` wins over every other document | Project rule |
| Backend framework | FastAPI (floor 0.135) on Python 3.13, uv lock, dev tools in `[dependency-groups]` | PLAN 3; native SSE needs 0.135; `uv run pytest` works without extras |
| App assembly | `create_app(*, db_path=None, clock=system_clock, source_factory=create_market_data_source)` plus module-level `app`; `lifespan=`; API docs routes disabled | One seam for tests and the Phase 2 E2E image; no test code in `app/` |
| Process model | Exactly one uvicorn worker, PID 1 in the container, `--timeout-graceful-shutdown 3` | PLAN 3; without the flag an open SSE stream blocks shutdown (measured on Linux, container timing proven in 01-03) |
| Data layer | stdlib `sqlite3`, `autocommit=True`, WAL, one connection per call, explicit `BEGIN`/`COMMIT`; sync functions through `asyncio.to_thread` or `def` routes | PLAN 7; proven in research |
| Schema | All seven PLAN 7 tables land once in `backend/app/db/schema.sql`; constraints as chosen in 01-02 Task 1 | No migrations exist, so this is a one-way door |
| Seed | Only when the `users_profile` row is missing; `added_at` from integer milliseconds, 1 ms apart | Repeat starts change nothing; float sums collide (measured) |
| Clock | One injected clock (`app/market/clock.py`), the `clock` argument of create_app, for every timestamp and freshness check; create_app passes it to `PriceCache(clock)` (from 01-04; the parameter defaults to `system_clock`); transport cadence uses `time.monotonic` | PLAN 6; a frozen test clock must not stop heartbeats |
| Market package | Holds no SQL; create_app passes it two async no-argument functions with the database path bound: `read_tracked` (over `read_tracked_tickers(path)`, 01-06) to `MarketData` and `read_state` (over `read_stream_state(path)`, 01-08) to the stream router | Keeps the tracked set equal to committed state; each name means one callable |
| Stream | Existing per-call router in the skeleton; native `fastapi.sse` with a generator-owned 15 s heartbeat from 01-08 | C3/C6 settled in research |
| Errors | Every API error is `{"detail": "<string>"}` through three app-wide handlers; a not-found router for `/api` is included after all real routers and before the static mount (01-08). New routers go before it | PLAN 8; the static mount would otherwise answer unknown API paths with HTML. Completes as PLAT-04 in Phase 3 |
| Auth | None. Single user `default`, published on 127.0.0.1 only. Host/Origin checks are Phase 2 (PLAT-07) | PLAN 2 |
| Frontend | Next.js 16 App Router, `output: 'export'` in production, dev-only `/api` rewrites with `compress: false`, TypeScript strict, Tailwind 4 CSS-first tokens from 01-UI-SPEC | PLAN 10; rewrites do not exist in export builds |
| Frontend state | Module-level stores read with `useSyncExternalStore`; one `EventSource` owner; price flash written straight to the DOM | 2 Hz updates must not re-render the tree |
| Page grid | The eight-panel grid of 01-UI-SPEC (costly to change, D-01) | Later phases fill panels in place |
| Static serving | `StaticFiles(directory=<absolute path from __file__>, html=True)` mounted last, skipped when the folder is absent | Works under pytest and `--reload`; API routes are never shadowed |
| Deployment target | One Docker image from the root `Dockerfile` (node:24-slim build stage, python:3.13-slim-trixie runtime, non-root uid 10001, `/app/db` named volume) | PLAN 11 |
| E2E build target (C1) | Production image has no test code; a future `test/Dockerfile.e2e` starts `FROM finally` (Phase 2) | A multi-stage default target cannot leak test controls |
| E2E runner | Playwright in `test/`, system Chrome (`channel: "chrome"`), one worker; `E2E_LOCAL=1` serves the same build from uvicorn on 8010, otherwise the container on 8000 | Proven on this host; non-Docker work is testable before Docker is up |
| Directory layout | `backend/app/{db,api,market}`, `backend/tests/{db,api,market}`, `frontend/{app,components,lib}`, `test/tests` | PLAN 4 |

Plan size: on 2026-11-29 the user accepted the Phase 1 plan file counts of 10 to 14 files (under the limit of 15); these plans are not split further.

## Stack Touched in Phase 1

- [ ] Project scaffold: FastAPI app, Next.js app, uv and npm locks, pytest, Vitest, Playwright, ruff, `tsc`
- [ ] Routing: `/`, `/api/watchlist`, `/api/health`, `/api/stream/prices`, JSON 404 for any other `/api` path (01-08)
- [ ] Database: real write (schema and seed at startup) and real read (`/api/watchlist`)
- [ ] UI: page load calls the API and stays live over SSE (Phase 1 has no pointer controls by contract, so this is the one interaction)
- [ ] Deployment: documented local full-stack run (`bash test/run-local.sh`) and the container recipe in `README.md`

## Local full-stack run

`bash test/run-local.sh fresh-start.spec.ts` installs from the approved locks when needed, builds the static export, copies it to `backend/static`, starts uvicorn on 8010 with a throwaway database, and runs the spec. Development: `cd backend && uv run uvicorn app.main:app --reload` beside `npm --prefix frontend run dev`.

## Out of Scope (Deferred to Later Slices)

- Watchlist editing, sparklines, charts, ticker selection, session change % display, reconcile loop, Host/Origin checks (Phase 2)
- Trading, portfolio API, the per-status error mappings and full validation matrix that complete PLAT-04 (Phases 2 and 3)
- Treemap, P&L chart, snapshots, trade history (Phase 4)
- Chat, LiteLLM (Phases 5 and 6)
- Start/stop scripts, full E2E suite with a scripted source and controlled clock, clean-container smoke acceptance (Phase 7)

## Subsequent Slice Plan

- Phase 2: edit the watchlist and chart any ticker, surviving restarts and provider failures
- Phase 3: buy and sell at live prices
- Phase 4: allocation, value over time, trade history
- Phase 5: AI copilot that analyzes, trades and reports real outcomes
- Phase 6: chat and portfolio survive reloads, restarts, competing trades and several tabs
- Phase 7: scripts, keyboard-only use, full E2E suite, clean-container smoke check
