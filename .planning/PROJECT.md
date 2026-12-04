# FinAlly (Finance Ally)

## What This Is

FinAlly is a visually stunning AI-powered trading workstation that streams live market data, lets one user trade a simulated $10,000 portfolio, and includes an LLM chat assistant that analyzes positions and executes trades on the user's behalf. It looks and feels like a modern Bloomberg terminal with an AI copilot. It is the capstone of an agentic AI coding course, built entirely by coding agents, and runs as one local Docker container for students and demos.

**Source of truth:** `planning/PLAN.md` is the contract for all product behavior. This file tracks execution and does not restate every rule. If the two disagree, PLAN.md wins.

## Core Value

The live trading loop plus AI copilot works end to end: prices stream, trades execute correctly, and the AI really executes trades and reports what actually happened.

## Requirements

### Validated

Existing in `backend/app/market/` (101 tests pass, run 2026-11-29):

- ✓ One `MarketDataSource` interface over two sources, chosen by `MASSIVE_API_KEY` — existing
- ✓ Correlated GBM simulator that prices any ticker — existing
- ✓ Massive REST poller with price fallback chain and free-plan end-of-day mode (tested with fakes only) — existing
- ✓ Thread-safe `PriceCache` with unrounded storage and validation of price, timestamp and ordering — existing
- ✓ SSE router `/api/stream/prices`, built per `create_stream_router()` call — existing

Built in Phase 1 (2026-11-30, 217 backend tests, container specs and user UAT pass):

- ✓ `quoted_at`/`fetched_at`, injectable clock, one freshness predicate, session baseline storage — Phase 1
- ✓ `feed_status` first on every stream, status-only frames, 15 s heartbeat — Phase 1
- ✓ FastAPI app, lifespan, health endpoint, full SQLite schema, idempotent seed — Phase 1
- ✓ Watchlist read with live prices, flashes and status words — Phase 1
- ✓ Dark eight-panel layout; header with connection, feed and source age; reconnect without reload — Phase 1
- ✓ Dockerfile, named volume, loopback port, non-root user, container smoke script — Phase 1

Built in Phase 2 (2026-12-01, 393 backend, 241 Vitest, 133 local + 3 fixture + 135 container browser tests, UAT 5/5):

- ✓ Subscription reconciliation (startup, after mutations, every 5 s) with degraded feed status and retry; session change % end to end, re-add keeps last price and baseline — Phase 2
- ✓ Shared write helper: `BEGIN IMMEDIATE`, request identity checked first, stored response replay, 409 on conflict, 503 on lock — Phase 2 (watchlist; trades and chat reuse it later)
- ✓ Watchlist add and remove by mouse, keyboard and touch — Phase 2
- ✓ Host and Origin checks app-wide (`LocalOnly`), proven on the image — Phase 2
- ✓ Row sparklines and the selected-ticker main chart from the stream, bounded buffers — Phase 2
- ✓ Restart detection by `session_id` with cache reset and an explaining strip; other-tab watchlist changes appear — Phase 2

Built in Phase 3 (2026-12-03, 551 backend, 379 Vitest, trade/positions/held E2E specs, UAT 2/2 on 2026-12-04, verification 5/5):

- ✓ Market-order trading on the shared write helper: PLAN check order, one captured quote per fill, exact liquidation, residuals kept, held-but-unwatched buy re-adds to the watchlist in the same transaction — Phase 3
- ✓ Trade atomicity and race proofs: injected failure rolls everything back, overlapping buys and sells serialize — Phase 3 (manual/chat overlap remains Phase 6)
- ✓ Portfolio valuation with fresh/stale/unavailable rules, `GET /api/portfolio`, JSON error contract on every route — Phase 3
- ✓ Trade panel, Positions table with Sell all, live header Total/Cash/Profit, stale and unavailable holdings labeled with trading paused — Phase 3

### Active

All of PLAN.md is v1:

- [ ] Chat write transactions on the shared helper, idempotent through request IDs (PLAN 7)
- [ ] Portfolio snapshots and history with stale/unavailable rules (PLAN 6, 7, 8)
- [ ] AI chat with structured outputs, auto-executed actions, journaling; an interrupted chat is marked failed at startup (PLAN 7, 9)
- [ ] Remaining terminal panels: heatmap, P&L, trade history, chat (PLAN 2, 10)
- [ ] Multi-tab sync for trades and watchlist (chat is not synced between tabs) (PLAN 6, 10)
- [ ] Main chart bound to the 1,000-point buffer (UI-07; review WR-03 deferred to Phase 6)
- [ ] Keyboard operation, visible focus, text cues alongside color, functional at 1024 x 768 (PLAN 2)
- [ ] Trade history panel and chat starter prompts (PLAN 8, 10)
- [ ] Start/stop scripts (PLAN 11)
- [ ] Backend and frontend unit tests, deterministic Playwright E2E, clean-container smoke check (PLAN 12)

### Out of Scope

- Login, multi-user access control — single-user local app
- Network-accessible deployment — needs a separate access-control design; bind to loopback only
- Limit orders, order book, partial fills, fees — market orders only keeps portfolio math simple
- WebSockets and chat token streaming — one-way SSE and whole JSON responses are enough
- Multiple backend workers — one worker owns the cache, feed, reconciler and snapshot task
- Price history endpoint — charts show data accumulated since page load
- Second charting library — Lightweight Charts plus a hand-rolled treemap
- Database migration step — `CREATE TABLE IF NOT EXISTS` at startup
- Live verification of Massive mode before v1 — not chosen; fakes cover it, a known limitation
- Running the macOS/Linux scripts on a real host before v1 — written to spec but only Windows is verified

## Context

- After Phase 3: the user trades from the trade bar and Positions table at live prices, with correct cash, positions and P&L, and stale or missing quotes pause trading. The heatmap, P&L chart, trade history, chat and start/stop scripts do not exist yet. The 2026-12-03 audit (`.planning/AUDIT.md`) applied fixes and scope cuts before Phase 4.
- `planning/MARKET_DATA_SUMMARY.md` lists what the core does and what remains. `planning/MARKET_DATA_DESIGN.md` has implementation guidance, with code, for the remaining market work. Other files in `planning/` are reference material.
- PLAN.md was amended on 2026-11-29 (see Key Decisions). The "Still to do" item in the market summary about pinning 3.13 is done (`backend/.python-version`).
- A `.env` with `OPENROUTER_API_KEY` exists at the project root (gitignored).
- Host: Windows 11, Docker 29, Node 24.
- Preferred delivery order: live terminal in the browser first (watchlist streaming simulated prices in the dark UI), then trading, then AI.

## Constraints

- **Tech stack**: FastAPI on Python 3.13 with `uv`; Next.js TypeScript static export; SQLite; Tailwind; Lightweight Charts; SSE via `EventSource` — fixed by PLAN.md
- **LLM**: LiteLLM via OpenRouter, `openrouter/openai/gpt-oss-120b` on Cerebras with structured outputs; use the cerebras skill — fixed by PLAN.md
- **Deployment**: one container, one port (8000), one worker, published on 127.0.0.1 only — the app is unauthenticated
- **Security**: secrets only at runtime through `--env-file`; `.env` never enters the build context
- **Correctness**: no provider, LLM or subscription call inside a write transaction; one execution per intended action
- **Code style**: simple, incremental, short modules, latest library APIs, no defensive programming, no emojis, `uv run` / `uv add` only — user's global rules
- **Debugging**: reproduce and prove the root cause before fixing — user's global rules
- **Visual**: dark theme with accent yellow `#ecad0a`, blue `#209dd7`, purple `#753991`; text or symbols alongside color

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| All of PLAN.md is v1 | Its completion criteria define done | — Pending |
| PLAN.md outranks `.planning/` | One stable contract, fewer restated rules | — Pending |
| Live terminal first, then trading, then AI | Something visible early, grown in vertical slices | Phase 1 delivered the live terminal |
| UI contract (`/gsd-ui-phase`) before the first frontend phase | PLAN.md fixes colors and contents but not the exact look | Good: UI audit 22/24 (code only), user approved the look |
| One manual live OpenRouter chat check required | Mock mode cannot prove the real provider path | — Pending |
| Massive mode not verified live; scripts run on Windows only | Simulator is the default; Windows is the available host | — Pending |
| Add `chat_revision` to `users_profile` and `feed_status` | `chat_sequence` could not signal chat completion to other tabs | — Pending |
| PLAN.md corrections: check order, `DB_PATH`, `backend/app/db`, seed order, one clock, one first-priced snapshot per session | Resolve contradictions before the schema exists | — Pending |
| Host and Origin checks in v1 | A web page on another origin could otherwise drive the local app | — Pending |
| Trade history panel and starter prompts in v1 | User request beyond the original PLAN | — Pending |
| Pin LiteLLM exactly, re-check at install | Compromised releases reported on PyPI in 2026 | — Pending |
| Skip GSD codebase map | Existing code is small and already documented | — Pending |
| Human approval of lockfiles before the first install | Package compromises reported in 2026 | Approved 2026-11-29 |
| Container runs as non-root uid 10001 | Limits what a compromised process can do | Good: fresh named volume is writable |
| Database CHECK constraints (quantity > 0 and others) | User chose plan plus constraints | Phase 3: a full sell must delete the row, never set 0 first |
| lightweight-charts 5.3.0 and fancy-canvas 2.1.0 approved before install | New SUS-rated packages; exact pin, hash-carrying lock | Approved 2026-12-01 (02-02) |
| Ticker must contain a letter (PLAN.md section 8 amended) | Dots-only tickers could be added but never removed | Good: review WR-01 fixed |
| Main chart does not reload on buffer trim | Reloading reset the user's pan every second | Deferred to UI-07 (Phase 6) |
| Simulator remembers the last price of a removed ticker | A random reseed broke the retained session baseline | Good: re-add resumes, MKT-02 verified |
| Scope cuts after the 2026-12-03 audit: no chat startup recovery (interrupted chat marked failed), no cross-tab chat sync, snapshots kept indefinitely, no LRU buffer cap | Keep the remaining phases simple for a single-user local demo | PLAN.md, REQUIREMENTS and ROADMAP amended 2026-12-03 |
| Live OpenRouter/Cerebras spike before Phase 5 | Strict `anyOf` schema and routing had to be proven on the real provider | Good: schema accepted, Cerebras only, order kept; `max_tokens` required (`.planning/research/LLM-SPIKE.md`) |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd-transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `/gsd-complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---
*Last updated: 2026-12-04 after Phase 3*
