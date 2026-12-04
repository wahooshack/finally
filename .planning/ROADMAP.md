# Roadmap: FinAlly

## Overview

FinAlly grows in vertical slices from the existing market data core. Phase 1 puts live prices in the browser from one container. Phase 2 makes the terminal interactive (watchlist editing, charts, restart handling) and proves the write path. Phase 3 adds trading, Phase 4 portfolio visuals and history, Phase 5 the AI copilot and Phase 6 its durability (recovery, concurrency, tab sync). Phase 7 finishes delivery: scripts, keyboard pass, full E2E suite and smoke check.

`planning/PLAN.md` is the contract. If this file and PLAN.md disagree, PLAN.md wins.

**Rules for every phase:**
- A requirement belongs to the phase where its last clause can first be observed. Earlier phases list partial work under "Also builds". Later phases must not regress it.
- The full database schema (PLAN 7) lands once, in Phase 1. There are no migrations.
- Tests are added with each slice: backend pytest, frontend unit tests for pure logic, and the PLAN 12 Playwright scenarios the slice makes possible.
- Keyboard operation, visible focus, labels and text cues are built with each control, not added in Phase 7.
- No provider, LLM or subscription call happens inside a write transaction.
- The Phase 1 UI contract (`/gsd-ui-phase 1`) fixes the layout for all PLAN panels; later UI phases extend it.

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

- [x] **Phase 1: Live Watchlist** - One container streams simulated prices for 10 tickers into the dark terminal (completed 2026-11-30)
- [x] **Phase 2: Interactive Terminal** - User edits the watchlist and charts any ticker, surviving restarts and provider failures (completed 2026-12-01)
- [x] **Phase 3: Trading** - User buys and sells at live prices and sees correct cash, positions and P&L (completed 2026-12-04)
- [ ] **Phase 4: Portfolio Insight** - User sees a treemap, value over time and trade history
- [ ] **Phase 5: AI Copilot** - User chats with an AI that analyzes, trades and reports what actually happened
- [ ] **Phase 6: AI Durability** - Chat and portfolio survive reloads, restarts, interruptions, competing trades and several tabs
- [ ] **Phase 7: Hardening and Delivery** - Start scripts, keyboard-only use, full E2E suite and clean-container smoke check

## Phase Details

### Phase 1: Live Watchlist
**Goal:** As a trader, I want to open one container and watch live prices stream, so that I can see the market at a glance.
**Mode:** mvp
**Depends on**: Nothing (first phase; builds on the existing `backend/app/market/` core)
**Requirements**: MKT-01, MKT-03, MKT-04, PLAT-01, PLAT-03, WATCH-01, WATCH-04, UI-02, DEL-01, DEL-03
**Success Criteria** (what must be TRUE):
  1. User runs the container, opens `http://localhost:8000` and sees the 10 default tickers in PLAN order in the dark terminal, with prices streaming and each change flashing green or red with a non-color cue, then fading
  2. Every row shows its source time and a `fresh`, `stale` or `unavailable` status; a ticker without a quote shows as waiting, and an aging quote turns stale without a price change
  3. The header shows connection state, feed condition and source age separately, and the connection goes to reconnecting and back to connected when the backend stops and returns, without a page reload
  4. A start on an empty volume has the full schema and seed data, repeated starts change nothing, and `/api/health` reports market mode, feed status and session ID
  5. The app is published only on 127.0.0.1:8000 with data in a named volume, the image contains no `.env`, and `.env.example` documents every variable
**Plans**: 10/10 plans complete

Plans:
**Wave 1**
- [x] 01-01-PLAN.md — Walking skeleton scaffold: hygiene, Python 3.13, locks approved before install

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 01-02-PLAN.md — Walking skeleton: schema decision, then ten live tickers from an empty database to the browser

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 01-03-PLAN.md — Container recipe, `.env.example`, smoke script, early container proof
- [x] 01-04-PLAN.md — Quote lifecycle: source and receipt time, session, baseline, one freshness predicate
- [x] 01-05-PLAN.md — Dark terminal grid (D-01 to D-05) proven at both supported sizes

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 01-06-PLAN.md — Feed status, `MarketData`, full health and watchlist responses
- [x] 01-07-PLAN.md — Watchlist rows: flash, status, source time, waiting and stale states

**Wave 5** *(blocked on Wave 4 completion)*
- [x] 01-08-PLAN.md — Native SSE stream: `feed_status` first, status frames, heartbeat; JSON errors and JSON 404 under `/api`

**Wave 6** *(blocked on Wave 5 completion)*
- [x] 01-09-PLAN.md — Header connection, feed and source age; banner; reconnect without reload

**Wave 7** *(blocked on Wave 6 completion)*
- [x] 01-10-PLAN.md — Phase acceptance in the container: fresh start, SSE resilience, smoke

**UI hint**: yes

**Also builds** (completes later): session baseline and change % (MKT-02, Phase 2), JSON errors and JSON 404 for unknown `/api` paths (PLAT-04, Phase 3), first panels (UI-01, Phase 5).

**Planning notes:**
- The first plan is the walking skeleton: schema, seed, health, watchlist read, existing stream, one page, Dockerfile. Quote lifecycle and stream v2 follow.
- Run `/gsd-ui-phase 1` before planning.
- Decide C1 (E2E build target) before writing the Dockerfile; C3/C6 (native SSE, unconditional 15-second heartbeat) and C4 (per-connection state reads) with the stream.
- Verify early: `docker stop` with an open stream, volume ownership, Linux `npm ci` from the Windows lock file, dev-mode SSE without export rewrites.
- `MARKET_DATA_DESIGN.md` has code for the quote lifecycle and stream; move Python to 3.13 (A6) and update the existing market tests in the same commits (A2, A3, A8).

### Phase 2: Interactive Terminal
**Goal:** As a trader, I want to edit my watchlist and chart any ticker, so that I can follow the stocks I care about.
**Mode:** mvp
**Depends on**: Phase 1
**Requirements**: MKT-02, MKT-05, PLAT-05, PLAT-06, PLAT-07, WATCH-02, WATCH-05, UI-04
**Success Criteria** (what must be TRUE):
  1. User adds a ticker and sees it at once as waiting, then streaming; after removing and re-adding it, or opening a second tab later, session change % still uses the same baseline
  2. Each watchlist row has a sparkline that fills in since page load, and clicking a row shows its larger live chart
  3. Repeating an add or remove with the same request ID returns the stored response and changes nothing, a conflicting reuse returns 409, a locked database returns 503 with no partial change, and requests with a foreign Host or a mutating foreign Origin are rejected
  4. When a subscription update fails, the watchlist change stays, the header shows the feed as degraded, and the 5-second reconcile loop recovers it for watched and held tickers
  5. After a backend restart the open page clears its quotes and charts, reconnects, and explains that simulator prices reset
**Plans**: 12/12 plans complete

Plans:
**Wave 1**
- [x] 02-02-PLAN.md — Chart library reviewed, approved by the user, then locked
- [x] 02-03-PLAN.md — Host and Origin guard on the whole app

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 02-01-PLAN.md — Tracer: add a ticker end to end, form to streaming row

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 02-04-PLAN.md — Add: replay, 409, 503, rollback and races proven
- [x] 02-05-PLAN.md — Add flow in the browser: outcomes, message line, guards (U-01)
- [x] 02-06-PLAN.md — Degraded feed and recovery, held tickers, scripted E2E fixture

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 02-07-PLAN.md — Session change % in rows, simulator re-add fix (WR-04)

**Wave 5** *(blocked on Wave 4 completion)*
- [x] 02-08-PLAN.md — Remove, selection, keyboard and touch (U-02)

**Wave 6** *(blocked on Wave 5 completion)*
- [x] 02-09-PLAN.md — Sparklines, buffers and frame filter

**Wave 7** *(blocked on Wave 6 completion)*
- [x] 02-10-PLAN.md — Main chart (U-03)

**Wave 8** *(blocked on Wave 7 completion)*
- [x] 02-11-PLAN.md — Restart notice (U-04) and watchlist sync between tabs

**Wave 9** *(blocked on Wave 8 completion)*
- [x] 02-12-PLAN.md — Acceptance on the real image, smoke checks, docs

**UI hint**: yes

**Also builds** (completes later): watchlist removal (WATCH-03, Phase 3), ticker selection and chart fallback (WATCH-06, Phase 3), 404/409/422/503 mappings (PLAT-04, Phase 3), watchlist sync between tabs (UI-03, Phase 6), series buffer bounds (UI-07, Phase 6).

**Planning notes:**
- First write path: one `BEGIN IMMEDIATE` helper holding identity check, mutation and stored response together, proven with barrier tests on separate connections.
- Until trading exists, held tickers are proven with position rows inserted by tests (MKT-03, MKT-05); Phase 3 re-checks them live.
- The controlled-clock, scripted-source E2E fixture is first needed here for degraded and restart scenarios (TEST-03 completes in Phase 7).
- Lightweight Charts v5: `update()` with a monotonic guard; keep the TradingView attribution.

### Phase 3: Trading
**Goal:** As a trader, I want to buy and sell at live prices, so that I can run a simulated portfolio.
**Mode:** mvp
**Depends on**: Phase 2
**Requirements**: TRADE-01, TRADE-02, TRADE-03, TRADE-04, PORT-01, PORT-02, PLAT-04, WATCH-03, WATCH-06, UI-05
**Success Criteria** (what must be TRUE):
  1. User buys fractional shares from the trade bar with an instant fill at the fresh price; cash, total value, profit and the positions table update, and keep updating live
  2. User sells part of a holding, and Sell all closes the position exactly
  3. A rejected trade shows its specific reason inline in the PLAN check order and changes nothing; every API error is JSON `{"detail": "<string>"}` with the PLAN status code
  4. User removes a held ticker from the watchlist and its price and selected chart keep going; buying it again puts it back on the watchlist in the same transaction; an unheld selected ticker falls back as PLAN says
  5. When a held quote goes stale or unavailable, even while disconnected, the holding stays in the table labeled, total and profit go blank, and trading that ticker is disabled
**Plans**: 10/10 plans complete

Plans:
**Wave 1**
- [x] 03-01-PLAN.md — Tracer: buy and sell from the trade bar end to end, one captured quote per trade

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 03-03-PLAN.md — Pure valuation, shared case table, GET /api/portfolio, held removal re-checked live
- [x] 03-09-PLAN.md — Money and quantity formats, portfolio types, guarded portfolio reducer, held set and quote seeding

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 03-02-PLAN.md — Trade rules exact: check order, precision guards, residuals, held-but-unwatched re-add, route error contract
- [x] 03-04-PLAN.md — Frontend valuation, portfolio store wiring, live Total and Cash in the header

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 03-05-PLAN.md — Positions panel: live rows, Profit, stale and unavailable labels, restart refetch
- [x] 03-06-PLAN.md — Trade bar complete: validation, pending, same-ID resend, outcomes, paused state

**Wave 5** *(blocked on Wave 4 completion)*
- [x] 03-07-PLAN.md — Held tickers: removal keeps chart and stream, re-buy re-adds, selection fallback

**Wave 6** *(blocked on Wave 5 completion)*
- [x] 03-10-PLAN.md — Sell all on each position row, closing a position exactly

**Wave 7** *(blocked on Wave 6 completion)*
- [x] 03-08-PLAN.md — Error contract sweep, layout backstops, docs, full acceptance on the real image
**UI hint**: yes

**Also builds** (completes later): overspend and oversell protection proven for competing manual trades, with an injected write failure rolling everything back (TRADE-05, Phase 6), trade sync between tabs (UI-03, Phase 6).

**Planning notes:**
- One `apply_trade` function, shared later by chat; one immutable captured quote per trade.
- Valuation is pure and reused by snapshots (Phase 4) and chat context (Phase 5).
- Client staleness is the worse of server status and local age (B8); the header uses the live frontend total (B11).

### Phase 4: Portfolio Insight
**Goal:** As a trader, I want to see my allocation and value over time, so that I can judge how I am doing.
**Mode:** mvp
**Depends on**: Phase 3
**Requirements**: PORT-03, PORT-04, PORT-05, TEST-02
**Success Criteria** (what must be TRUE):
  1. User sees a treemap sized by weight and colored by P&L with text labels, and a placeholder when there are no positions or any holding is not freshly valued
  2. User sees total value over the last 24 hours with a $10,000 line, gaps for invalid valuations, and labeled session boundaries that no line crosses
  3. Points appear at startup, every 30 seconds and once when first fully priced, and they survive a restart
  4. User sees manual trades newest first in the trade history panel, or a placeholder before the first trade
  5. Developer runs the frontend unit tests and they cover all PLAN 12 pure logic
**Plans**: TBD
**UI hint**: yes

**Also builds** (completes later): `GET /api/portfolio/trades` and the trade history panel (TRADE-06, Phase 5, when chat trades appear in it).

**Planning notes:**
- Snapshot tests call one iteration directly with the injected clock and advance it between points (B7).
- Use whitespace points for gaps and boundaries; dedupe same-second points.

### Phase 5: AI Copilot
**Goal:** As a trader, I want to ask an AI to analyze and trade for me, so that I can run my portfolio by conversation.
**Mode:** mvp
**Depends on**: Phase 4
**Requirements**: CHAT-01, CHAT-02, CHAT-03, CHAT-05, CHAT-08, CHAT-09, CHAT-10, TRADE-06, UI-01
**Success Criteria** (what must be TRUE):
  1. User asks about the portfolio in chat and gets an analysis based on current positions and quote status
  2. User has the AI trade and edit the watchlist in order without confirmation; each action shows its real backend outcome whatever the model claims, and chat trades appear in trade history
  3. A provider failure, timeout or invalid plan shows a clear failure with no actions executed
  4. The chat panel completes the one-page terminal with all PLAN panels and colors, and a starter prompt fills the input of an empty conversation without sending it
  5. All of this works with `LLM_MOCK=true` and no key, and one manual live OpenRouter request on Cerebras returns a valid plan whose actions execute
**Plans**: TBD
**UI hint**: yes

**Also builds** (completes later): the four-write journal and chat history loaded on page load (CHAT-04, Phase 6), the 4,000-character input counter (UI-07, Phase 6).

**Planning notes:**
- The four-write journal is built here from the start: it is how outcomes are recorded. Marking interrupted requests failed at startup and the active-chat check land together in Phase 6, so a leftover `running` row cannot block chat in between.
- Same-ID chat replay, and 409 while the request is still running, are needed here so PLAT-05 does not regress. A client disconnect must not cancel the running request.
- TRADE-06 completes here because chat trades first appear in the Phase 4 trade history panel; refetch trades after a chat response with actions.
- Live provider spike done 2026-12-03, see `.planning/research/LLM-SPIKE.md`: C5 settled (strict `anyOf` wire schema accepted on Cerebras, routing to Cerebras confirmed, `reasoning_effort` low works); the chat call must pass `max_tokens`.
- C2: LiteLLM pinned to `==1.110.2` (the spike version); re-check its security page on install day. Use the cerebras skill.
- Mock first, then the real provider. Render `running` as progress (B10).
- The UI contract for this phase also covers the Phase 6 chat states: refused and interrupted.

### Phase 6: AI Durability
**Goal:** As a trader, I want to trust my AI chat across restarts and tabs, so that no action is ever lost or repeated.
**Mode:** mvp
**Depends on**: Phase 5
**Requirements**: CHAT-04, CHAT-06, CHAT-07, TRADE-05, PLAT-02, UI-03, UI-07, TEST-01
**Success Criteria** (what must be TRUE):
  1. After a page reload or a container restart, the conversation with its action outcomes, cash, positions, watchlist, trades and history are all still there
  2. A chat request interrupted by a restart is marked failed, with executed actions kept and the rest skipped; a same-ID retry returns that result, nothing runs again, and new chat requests work
  3. While one chat request runs a second is refused and manual trading still works, and competing manual and chat trades never overspend cash or oversell shares
  4. Each open tab shows the other tabs' trades and watchlist changes, and stays within the PLAN 10 bounds over a long session
  5. Developer runs the backend tests and they cover every PLAN 12 backend item, including a restart with a chat request still running, and manual/chat overlap
**Plans**: TBD
**UI hint**: no

**Planning notes:**
- Test the startup rule directly from a leftover `running` request with executed and pending actions; `chat_revision` is reserved and never incremented.
- Identity check comes before the active-chat check (B9); derive the active chat from the null-response operation row, not an in-memory flag.
- No new panels: the Phase 5 UI contract covers these states, so no new UI spec is needed.

### Phase 7: Hardening and Delivery
**Goal:** As a student, I want to start the whole app with one script, so that I can demo it without surprises.
**Mode:** mvp
**Depends on**: Phase 6
**Requirements**: UI-06, DEL-02, TEST-03, TEST-04
**Success Criteria** (what must be TRUE):
  1. User starts and stops the app with the Windows scripts, repeatedly and without errors, and keeps their data; shell scripts are written to spec
  2. User does all watchlist, charting, trading and chat work by keyboard alone at 1024 x 768, with visible focus, labels, and text or symbols alongside color
  3. Developer runs every PLAN 12 Playwright scenario in isolation with controlled quotes and clock, and the production image exposes no test controls
  4. Developer runs the clean-container smoke check: health, the main page and its JS/CSS load, one worker, seeded database, and API routes not shadowed by static files
**Plans**: TBD
**UI hint**: no

**Planning notes:**
- No new panels: the Phase 1 UI contract covers the keyboard pass, so no new UI spec is needed.
- Finish by checking PLAN 12 completion criteria and reporting what was run (Definition of Done), and keep README concise.
- Windows specifics: ASCII-only `.ps1`, LF `.sh`, excluded port ranges on 8000, `MSYS_NO_PATHCONV`.

## Progress

**Execution Order:**
Phases execute in numeric order: 1 → 2 → 3 → 4 → 5 → 6 → 7

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Live Watchlist | 10/10 | Complete    | 2026-11-30 |
| 2. Interactive Terminal | 12/12 | Complete    | 2026-12-01 |
| 3. Trading | 10/10 | Complete    | 2026-12-04 |
| 4. Portfolio Insight | 0/TBD | Not started | - |
| 5. AI Copilot | 0/TBD | Not started | - |
| 6. AI Durability | 0/TBD | Not started | - |
| 7. Hardening and Delivery | 0/TBD | Not started | - |
