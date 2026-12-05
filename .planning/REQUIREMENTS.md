# Requirements: FinAlly

**Defined:** 2026-11-29
**Core Value:** The live trading loop plus AI copilot works end to end: prices stream, trades execute correctly, and the AI really executes trades and reports what actually happened.

`planning/PLAN.md` is the contract. Each requirement names the PLAN section that holds its exact rules; section rules apply in full even when not repeated here.

## v1 Requirements

### Market Data

- [x] **MKT-01**: User sees for every quote its source time and a `fresh`, `stale` or `unavailable` status, derived from one predicate on one injectable clock (PLAN 6)
- [x] **MKT-02**: User sees change since the backend session began, consistent for late-connecting browsers and across remove/re-add (PLAN 6)
- [x] **MKT-03**: Browser receives quotes for all tracked tickers over SSE, including tickers without a quote yet and status changes without a price change (PLAN 6)
- [x] **MKT-04**: Browser receives a `feed_status` event first on every connection and whenever a field changes, plus a 15-second heartbeat (PLAN 6)
- [x] **MKT-05**: Watched and held tickers stay subscribed: reconciled at startup, after mutations and every 5 seconds, with failures retried and shown as degraded (PLAN 6)

### Platform

- [x] **PLAT-01**: App started on an empty volume has the full schema and seed data, and repeated starts change nothing (PLAN 7)
- [ ] **PLAT-02**: User's cash, positions, watchlist, trades, chat and history survive a restart (PLAN 7, 12)
- [x] **PLAT-03**: User can check `/api/health` for market mode, feed status and session ID (PLAN 8)
- [x] **PLAT-04**: Every API error is JSON `{"detail": "<string>"}` with the PLAN status code, including malformed, non-finite and wrong-type input and unknown `/api` paths (PLAN 8)
- [x] **PLAT-05**: Retrying a mutation with the same request ID returns the stored response and never runs it twice; a conflicting payload or endpoint returns 409 (PLAN 7)
- [x] **PLAT-06**: A failed or lock-timed-out mutation leaves no partial change, and a lock timeout returns 503 (PLAN 7)
- [x] **PLAT-07**: Requests with a foreign Host, and mutating requests with a foreign Origin, are rejected (PLAN 2)

### Watchlist

- [x] **WATCH-01**: User sees 10 default tickers with live prices in PLAN order on first launch (PLAN 2, 7)
- [x] **WATCH-02**: User can add a ticker and sees it immediately, marked as waiting until a quote arrives (PLAN 6, 8)
- [x] **WATCH-03**: User can remove a ticker, including one with an open position, whose price keeps streaming (PLAN 6, 8)
- [x] **WATCH-04**: User sees prices flash green or red on change and fade, with a non-color cue (PLAN 2, 10)
- [x] **WATCH-05**: User sees a sparkline per ticker that fills in since page load (PLAN 10)
- [x] **WATCH-06**: User can select a ticker to see its larger chart, with the PLAN fallback when it leaves the watchlist (PLAN 10)

### Trading

- [x] **TRADE-01**: User can buy fractional shares at the current fresh price with instant fill (PLAN 6, 8)
- [x] **TRADE-02**: User can sell held shares, and Sell all closes the position exactly (PLAN 8)
- [x] **TRADE-03**: User's rejected trade shows the specific reason inline and changes nothing, in the PLAN check order (PLAN 6, 8, 10)
- [x] **TRADE-04**: Buying a held but unwatched ticker adds it to the watchlist in the same transaction (PLAN 6)
- [ ] **TRADE-05**: Competing trades, manual or chat, can never overspend cash or oversell shares (PLAN 7, 12)
- [ ] **TRADE-06**: User can see the latest 50 trades, manual and chat, in a trade history panel backed by `GET /api/portfolio/trades` (PLAN 8, 10)

### Portfolio

- [x] **PORT-01**: User sees cash, total value and profit updating live, with total and profit blank unless every holding is fresh (PLAN 6, 10)
- [x] **PORT-02**: User sees a positions table with quantity, average cost, current price, unrealized P&L and P&L %, with stale and unavailable holdings kept and labeled (PLAN 6, 10)
- [ ] **PORT-03**: User sees a treemap of positions sized by weight and colored by P&L, with a placeholder when empty or not freshly valued (PLAN 10)
- [ ] **PORT-04**: User sees total value over the last 24 hours with a $10,000 line, gaps for invalid valuations and labeled session boundaries (PLAN 7, 10)
- [ ] **PORT-05**: Portfolio value is recorded at startup, every 30 seconds and once when first fully priced (PLAN 7)

### Chat

- [ ] **CHAT-01**: User can ask about their portfolio and get an analysis based on current positions and quote status (PLAN 9)
- [ ] **CHAT-02**: User can have the AI trade and manage the watchlist, executed in order without confirmation through the same rules as manual actions (PLAN 9)
- [ ] **CHAT-03**: User sees what actually happened for each action, from backend results rather than model claims (PLAN 9)
- [ ] **CHAT-04**: User's conversation and action outcomes survive reload and restart (PLAN 7, 8)
- [ ] **CHAT-05**: User gets a clear failure with no actions executed when the provider fails, times out or returns an invalid plan (PLAN 9)
- [ ] **CHAT-06**: An interrupted chat request is marked failed at startup: executed actions stay committed and recorded, pending ones are skipped, and nothing is re-run (PLAN 7)
- [ ] **CHAT-07**: A second chat request is refused while one is active, and manual trading still works (PLAN 9)
- [ ] **CHAT-08**: Developer can run all chat behavior with `LLM_MOCK=true` and no API key (PLAN 9)
- [ ] **CHAT-09**: User can pick a starter prompt in an empty conversation to fill the input (PLAN 10)
- [ ] **CHAT-10**: User's live OpenRouter request on Cerebras returns a valid plan whose actions execute (one manual check)

### Terminal UI

- [ ] **UI-01**: User gets a dense dark terminal in the PLAN colors with all PLAN panels on one page (PLAN 2, 10)
- [x] **UI-02**: User sees connection state, feed condition and source age in the header, separately (PLAN 10)
- [ ] **UI-03**: User's open tabs show each other's trades and watchlist changes (PLAN 6, 10)
- [x] **UI-04**: After a backend restart the UI resets quote and chart caches and explains that simulator prices reset (PLAN 6, 10)
- [x] **UI-05**: User sees quotes go stale and trading disabled for them, even while disconnected (PLAN 10)
- [ ] **UI-06**: User can do everything by keyboard, with visible focus, labels, and text or symbols alongside color, at 1024 x 768 (PLAN 2)
- [ ] **UI-07**: UI stays bounded over long sessions: 1,000 points per ticker, buffers only for watched or held symbols, 50 chat messages, 4,000-character input with counter (PLAN 10)

### Delivery

- [x] **DEL-01**: User can run the whole app as one container on loopback port 8000 with a named volume (PLAN 11)
- [ ] **DEL-02**: User can start and stop with idempotent scripts; Windows scripts verified by running, shell scripts written to spec (PLAN 11)
- [x] **DEL-03**: Secrets never enter the image, and `.env.example` documents every variable (PLAN 5, 11)

### Testing

- [ ] **TEST-01**: Developer can run backend tests covering every PLAN 12 backend item (PLAN 12)
- [ ] **TEST-02**: Developer can run frontend unit tests for the PLAN 12 pure logic (PLAN 12)
- [ ] **TEST-03**: Developer can run isolated Playwright scenarios with controlled quotes and clock, and the production app exposes no test controls (PLAN 12)
- [ ] **TEST-04**: Developer can run a clean-container smoke check (PLAN 12)

## Acceptance Criteria

Each requirement is accepted against the PLAN sections it names.

## Definition of Done

PLAN 12 completion criteria are met, the live OpenRouter check (CHAT-10) is done, and what was run is reported.

## v2 Requirements

### Portfolio

- **PORT-06**: User can reset the portfolio
- **PORT-07**: User can see realized and daily P&L
- **PORT-08**: User can export data as CSV

### Market Data

- **MKT-06**: User can set price alerts
- **MKT-07**: Massive mode, including end-of-day, is verified with a real key

### Watchlist

- **WATCH-07**: User can search tickers by name
- **WATCH-08**: User can sort the watchlist

### Delivery

- **DEL-04**: Shell scripts are verified on a real macOS/Linux host

## Out of Scope

| Feature | Reason |
|---------|--------|
| Login and multi-user | Single-user local app |
| Network-accessible deployment | Needs a separate access-control design |
| Limit orders, fees, partial fills, shorting, margin | Market orders only |
| Trade confirmation dialogs or AI approval step | Auto-execution is deliberate; money is simulated |
| WebSockets, chat token streaming | One-way SSE and whole JSON responses suffice |
| Multiple workers | One worker owns the cache and background tasks |
| Price history, candlesticks, indicators | Charts show data since page load |
| Second charting library | Lightweight Charts plus a hand-rolled treemap |
| Database migrations | `CREATE TABLE IF NOT EXISTS` at startup |
| Automatic LLM or trade retries, second summarizing LLM call | Would break one execution per intended action |
| Substituting zero for missing quotes | Would misstate portfolio value |

## Traceability

Each requirement maps to exactly one phase: where its last clause can first be observed.

| Requirement | Phase | Status |
|-------------|-------|--------|
| MKT-01 | Phase 1 | Complete |
| MKT-02 | Phase 2 | Complete |
| MKT-03 | Phase 1 | Complete |
| MKT-04 | Phase 1 | Complete |
| MKT-05 | Phase 2 | Complete |
| PLAT-01 | Phase 1 | Complete |
| PLAT-02 | Phase 6 | Pending |
| PLAT-03 | Phase 1 | Complete |
| PLAT-04 | Phase 3 | Complete |
| PLAT-05 | Phase 2 | Complete |
| PLAT-06 | Phase 2 | Complete |
| PLAT-07 | Phase 2 | Complete |
| WATCH-01 | Phase 1 | Complete |
| WATCH-02 | Phase 2 | Complete |
| WATCH-03 | Phase 3 | Complete |
| WATCH-04 | Phase 1 | Complete |
| WATCH-05 | Phase 2 | Complete |
| WATCH-06 | Phase 3 | Complete |
| TRADE-01 | Phase 3 | Complete |
| TRADE-02 | Phase 3 | Complete |
| TRADE-03 | Phase 3 | Complete |
| TRADE-04 | Phase 3 | Complete |
| TRADE-05 | Phase 6 | Pending |
| TRADE-06 | Phase 5 | Pending |
| PORT-01 | Phase 3 | Complete |
| PORT-02 | Phase 3 | Complete |
| PORT-03 | Phase 4 | Pending |
| PORT-04 | Phase 4 | Pending |
| PORT-05 | Phase 4 | Pending |
| CHAT-01 | Phase 5 | Pending |
| CHAT-02 | Phase 5 | Pending |
| CHAT-03 | Phase 5 | Pending |
| CHAT-04 | Phase 6 | Pending |
| CHAT-05 | Phase 5 | Pending |
| CHAT-06 | Phase 6 | Pending |
| CHAT-07 | Phase 6 | Pending |
| CHAT-08 | Phase 5 | Pending |
| CHAT-09 | Phase 5 | Pending |
| CHAT-10 | Phase 5 | Pending |
| UI-01 | Phase 5 | Pending |
| UI-02 | Phase 1 | Complete |
| UI-03 | Phase 6 | Pending |
| UI-04 | Phase 2 | Complete |
| UI-05 | Phase 3 | Complete |
| UI-06 | Phase 7 | Pending |
| UI-07 | Phase 6 | Pending |
| DEL-01 | Phase 1 | Complete |
| DEL-02 | Phase 7 | Pending |
| DEL-03 | Phase 1 | Complete |
| TEST-01 | Phase 6 | Pending |
| TEST-02 | Phase 4 | Pending |
| TEST-03 | Phase 7 | Pending |
| TEST-04 | Phase 7 | Pending |

**Coverage:**
- v1 requirements: 53 total
- Mapped to phases: 53
- Unmapped: 0

---
*Requirements defined: 2026-11-29*
*Last updated: 2026-12-03 after the audit scope cuts*
