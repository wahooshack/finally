# Feature Research

**Domain:** Local single-user AI trading workstation (simulated portfolio, streaming prices, LLM copilot that executes trades)
**Researched:** 2026-11-29
**Confidence:** MEDIUM overall. Domain norms (paper-trading apps, terminals, heatmaps) are well established from training knowledge and cross-checked by web search (MEDIUM). The AI-copilot findings rest mostly on broker marketing pages (LOW to MEDIUM). Nothing here overrides PLAN.md; where PLAN.md is silent this file proposes defaults for the UI contract.

**Scope rule:** `planning/PLAN.md` is the contract and all of it is v1. This document classifies each PLAN feature, notes complexity and dependencies, fills the UX gaps PLAN.md leaves open, and lists additions as v2 or anti-features. It does not propose cutting anything.

## Reference Products

| Product | Why it matters here |
|---------|---------------------|
| TradingView Paper Trading | Paper account with positions, orders, account history and realized P&L; chart-first |
| Alpaca paper trading apps | API-shaped paper trading; positions with unrealized P&L, order history, watchlists |
| Finviz Map / broker portfolio treemaps (Robinhood risk heatmap, FYERS, TradingView Portfolio Treemap) | Treemap norm: size = position value/weight, color = P&L, neutral near breakeven, label inside tile |
| Bloomberg terminal / modern web terminals | Density, monospace tabular numbers, always-visible connection and data-freshness cues |
| Webull AI, Revolut X AI, PrimeXBT agent, LangGraph stockbroker demo | AI assistants that prepare trades; the industry default is explicit approval before execution |

## Feature Landscape

### Table Stakes (Users Expect These)

Features users assume exist. Missing these = product feels incomplete or broken. Each row maps to a PLAN.md feature.

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Watchlist grid with live prices (PLAN 2, 10) | Every terminal and brokerage has one; the first screen users judge | MEDIUM | Columns: ticker, price, session change % (backend `session_change_percent`), sparkline. Right-align numbers, tabular figures, fixed decimals so columns do not jitter. Show `--` plus "waiting for quote" when unavailable, age text when stale |
| Price flash on tick (green up, red down, ~500ms fade) (PLAN 2, 10) | Signature terminal feel; shows the feed is alive | LOW | Driven by `direction`/previous-tick, not session change. Toggle a CSS class per update and re-trigger reliably (force reflow or key by tick). Pair with a triangle glyph so color is not the only cue. Honor `prefers-reduced-motion` |
| Session change % shown with sign and glyph (PLAN 6, 10) | Users read gain/loss at a glance | LOW | `+1.23%` with up/down triangle. Label the column so users know it is since backend start, not since previous close (simulator has no close) |
| Sparkline per watchlist row (PLAN 2, 10) | Expected beside each ticker in any modern watchlist | MEDIUM | Lightweight Charts instance per row is heavy at 10+ rows; keep it minimal (no axes, no crosshair, line only). Fills progressively since page load, so start empty and show a flat placeholder. Lightweight Charts needs strictly ascending, unique timestamps: dedupe the 500ms ticks to one point per second or use fractional-second handling |
| Click ticker to select, larger detail chart (PLAN 2, 10) | Standard master/detail pattern | MEDIUM | Selected row highlight plus keyboard selection (arrow keys or Enter). Chart title shows ticker, last price, session change. Since-page-load caveat shown as a small caption ("live since 14:02") so a short chart is not mistaken for a bug |
| Add / remove watchlist ticker (PLAN 2, 8, 10) | Basic list management | LOW | Input with Enter to add, inline validation of `^[A-Z.]{1,10}$` (uppercase as typed), remove control per row with accessible label (`Remove AAPL`). No lookup, so any valid-shaped symbol is accepted; the simulator will price it. New symbol shows "waiting for quote" until the first tick |
| Buy / sell market order bar (PLAN 2, 8, 10) | Core action of any paper trader | MEDIUM | Ticker field (prefilled from selection), quantity field (decimal), Buy and Sell buttons. Enter submits nothing by default (avoid accidental buy); require clicking a side. Disable while pending. Disabled with reason when the symbol has no fresh quote |
| Inline trade errors (PLAN 10) | Users must know why a trade failed | LOW | Map backend codes to plain text: `insufficient_cash` ("Not enough cash: need $X, have $Y"), `insufficient_shares`, `not_tracked` ("Add AAPL to the watchlist and wait for a price first"), `quote_unavailable`, `quote_stale`, 503 ("Busy, try again"). Keep message adjacent to the bar, announced via `aria-live` |
| Success feedback after a trade (PLAN silent, implied) | Instant fills need visible confirmation, or users double-submit | LOW | One-line receipt near the bar: "Bought 1 AAPL @ $190.50". Distinct from a confirmation dialog (PLAN forbids dialogs); it is a post-fill acknowledgement. Fades or persists until next action |
| Positions table (PLAN 2, 10) | The portfolio view in every broker | LOW | Ticker, quantity, avg cost, current price, unrealized P&L, P&L %. Sorted by ticker (API order). Null rows keep the ticker and show `--`. Stale rows tagged "stale 75s". Row click selects the ticker. Quantity up to 8 decimals, `<0.00000001` cue, per-row "Sell all" using the full returned quantity (PLAN 8) |
| Cash balance and total value in header (PLAN 2, 10) | Anchor numbers of any portfolio app | LOW | Total value null/dashed when not fully fresh; never show a partial sum as complete (PLAN 6). Profit label alongside, with sign and glyph |
| Portfolio treemap heatmap (PLAN 2, 10) | Named in PLAN; a recognized portfolio visualization (Finviz-style) | MEDIUM | Hand-rolled absolutely positioned divs, squarified or slice-and-dice layout as a pure function (unit-tested). Size by market value weight, color by P&L %. Neutral color near zero, intensity by magnitude, clamped. Label ticker plus P&L % inside tile (text cue, not just color); hide label when the tile is too small and expose it via title/tooltip and keyboard focus. Placeholder when no positions, and a stale/unavailable placeholder when any holding lacks a fresh quote (PLAN 10) |
| P&L / portfolio value chart (PLAN 2, 7, 10) | Users want to see their portfolio over time | MEDIUM | Line of `total_value` from `/api/portfolio/history`, $10,000 reference line, gaps for null values and session boundaries, polled every 30s. Lightweight Charts expresses gaps with whitespace points (time only, no value); a gap must also break the line at session boundaries. Boundary labels as markers or a small legend note ("Simulator reset") |
| AI chat panel with persistent history (PLAN 2, 9, 10) | Named core feature; users expect the conversation to survive refresh | MEDIUM | Docked, collapsible. Loads `GET /api/chat`. Message list scrolls, auto-scrolls to newest unless the user scrolled up. Input: Enter sends, Shift+Enter newline, visible counter against 4,000 chars, trimmed-empty disabled. Loading indicator while waiting (up to the 30s provider deadline plus execution) |
| Inline action results in chat (PLAN 9, 10) | The user must see what the AI actually did | MEDIUM | Render each action as a compact row: type, ticker, side, quantity, status (executed / rejected / skipped) with symbol plus text, price for fills, error detail for rejections. Order from the stored list. Message text is the backend summary, not the model's claim (PLAN 9) |
| Connection status indicator (PLAN 2, 10) | Streaming apps must signal liveness | LOW | Dot plus text label (green connected, yellow reconnecting, red disconnected). Driven by `EventSource` readyState and error events. Separate from feed condition (PLAN 6, 10) |
| Feed condition and source-age cue (PLAN 6, 10) | Prevents silently trading on dead data | MEDIUM | Header text: "Feed: healthy / degraded / starting", market mode ("Simulator" or "Live"), and age of the freshest quote. Timers must make quotes stale even when SSE is down (PLAN 10), so this is a client-side clock, not a server push |
| Stale/unavailable quote handling (PLAN 6, 10) | A trading app that hides stale prices is untrustworthy | MEDIUM | Waiting state for missing quote, age badge for stale, trade controls disabled for that symbol, valuations null per aggregate rules. Server validation remains authoritative |
| Dark data-dense terminal theme (PLAN 2) | The product's identity | MEDIUM | Backgrounds near `#0d1117`, muted borders, accents `#ecad0a`, `#209dd7`, `#753991` (submit). Monospace or tabular numerals for numbers. Contract with `/gsd-ui-phase` before building |
| Keyboard operation, focus, accessible labels, text cues, 1024x768 baseline (PLAN 2) | Stated acceptance baseline | MEDIUM | Cross-cutting. Build into every component from the start, not as a final pass: visible focus ring in accent blue, labeled inputs, `aria-live` regions for trade and chat results, glyphs next to every red/green value. Test at 1024x768 |
| Live updates without reload; refetch after mutation (PLAN 10) | Users expect state to update after they act | LOW | Refetch portfolio and watchlist after trade, watchlist change, chat with actions; ignore lower `state_version` responses (PLAN 10) |
| Starting state: $10,000 cash, 10 default tickers (PLAN 2, 7) | The "first launch" promise: no setup | LOW | Lifespan seed, idempotent. Empty-state copy for positions, treemap, P&L chart ("No positions yet. Buy a watched ticker to get started") |
| One-command start/stop scripts, persisted state (PLAN 11) | "Run one script, browser opens" | MEDIUM | Idempotent scripts, named volume, loopback port mapping. Windows verified, macOS/Linux written to spec |

### Differentiators (Competitive Advantage)

Features that set FinAlly apart. They align with the Core Value in PROJECT.md: the live loop works, trades are correct, and the AI really executes and reports what actually happened.

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| AI executes trades automatically, no approval step (PLAN 9) | Industry norm is "AI prepares, human approves" (Webull, Revolut X, PrimeXBT, FXNX, LangGraph demos). Auto-execution is the course's agentic showpiece and a fluid demo | HIGH | The risk the industry's confirmation step mitigates is acting on a hallucinated or misread instruction. FinAlly compensates with: simulated money, backend-validated plans, per-action atomic transactions, and truthful result rendering. Do not add a confirm dialog (anti-feature) |
| Backend-authored completion text; model claims never trusted (PLAN 9) | The AI cannot say "bought" when the trade was rejected. PrimeXBT-style "numbers come from the engine, not the model" taken further | MEDIUM | Summary generated from actual outcomes; model message shown only for analysis-only replies. Persisted so reload and future LLM context agree. Test with a model that lies about success |
| Ordered multi-action plans (sell then buy, interleaved watchlist and trade) (PLAN 9) | Natural-language rebalancing in one message | MEDIUM | Max 10 actions, strict discriminated union, each action its own transaction, later actions read committed state. Partial success reported per action |
| Journaled chat with crash recovery (PLAN 7, 9) | An interruption never loses an outcome; retry returns the truth | HIGH | Four-step journal, startup recovery finalizes `running` rows, same-ID retry returns stored response. Invisible when it works, but it is why the AI claim "reports what actually happened" holds |
| Idempotent mutations via client request IDs (PLAN 7, 8) | Double click, network retry, or tab race never doubles a trade | HIGH | `operation_requests` replay, 409 on payload mismatch. Frontend generates one UUID per user action, retries once on network error with the same ID |
| Honest valuation: null/stale never shown as complete (PLAN 6, 8, 10) | Most hobby apps sum what they have and show a wrong total. Here a missing quote yields null, never zero | HIGH | Same predicate across REST, SSE, snapshots, execution (single injectable clock). The UI propagation (header, table, treemap placeholder, chart gaps) is where most front-end effort lands |
| Multi-tab consistency via `feed_status` event (PLAN 6, 10) | A trade in one tab appears in the other; restarts are detected | MEDIUM | `session_id`, `state_version`, `chat_sequence` comparisons drive refetch or cache reset. Rare in comparable local apps |
| Simulator-reset-aware history with labeled boundaries (PLAN 6, 7, 10) | Charts never draw fake lines across a simulator restart; UI explains the reset | MEDIUM | Needs `session_id` and `market_mode` per snapshot. Short explanatory note near the chart |
| Quote lifecycle rules (watch before first buy, held-but-unwatched keeps streaming) (PLAN 6) | Trades can never fill on a nonexistent price or block on a provider | HIGH | Per-ticker-state outcome table, reconciler loop every 5s, degraded feed status. The UX must explain `not_tracked` clearly or it feels like a bug |
| Realistic correlated simulator, Massive real-data option (PLAN 3, 6) | Prices move plausibly with zero setup; real data when a key is present | LOW here (core exists) | Exists and is tested. Frontend only needs to show market mode |
| Deterministic mock LLM and test-injected market (PLAN 9, 12) | Fast, offline, exact-balance E2E | MEDIUM | Test-only fixture, not exposed in production |
| Live terminal aesthetic with AI sidebar (PLAN 1, 2) | The "Bloomberg with a copilot" impression is the demo's hook | MEDIUM | Polish items that earn the look: tabular numerals, restrained animation, consistent decimals, dense but aligned panels |

### Anti-Features (Commonly Requested, Often Problematic)

Do not build these in v1. Items marked "(PLAN)" are already out of scope in PLAN.md or PROJECT.md; the others are additions this research recommends against, with where each lands.

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| Trade confirmation dialog (PLAN) | Standard in real brokers and AI-trading products | Contradicts the deliberate auto-execution demo; adds a modal to every flow and E2E scenario | Inline post-fill receipt; inline action cards in chat. Optional estimated cost line under the trade bar is fine (not a gate) |
| AI approval card / "Apply" button on proposed trades (not in PLAN) | Matches industry human-in-the-loop pattern | Changes the chat contract, adds pending-proposal state, and conflicts with the journal model | Keep auto-execution. If ever wanted, v2 behind a toggle with a separate design |
| Limit/stop/bracket orders, order book, partial fills, fees (PLAN) | Alpaca/TradingView paper trading offers them | Explodes portfolio math and the transaction model | Market orders only |
| Short selling, margin, options, crypto | "Real" trading features | Sells are limited to held shares by spec; positions assume positive quantity and avg cost | Not planned |
| Price history backfill endpoint / historical OHLC / candlesticks (PLAN) | Detail chart looks thin right after load | No data source for history in simulator; second endpoint and storage; charts are line-only since only ticks exist | Line charts since page load, with a caption explaining it |
| Chart indicators, drawing tools, timeframe selectors | TradingView habit | Without history there is nothing to compute over; large UI surface | Plain line charts |
| Login, accounts, multi-portfolio (PLAN) | Multi-user instinct | Local single-user app, loopback only | `user_id` column is already a placeholder |
| Network exposure / non-loopback publishing (PLAN) | Share with classmates | Unauthenticated app with trade authority | Separate access-control scope |
| WebSockets, chat token streaming (PLAN) | Feels more responsive | Extra protocol and partial-message state against the journal model | SSE for prices, whole JSON for chat, good loading indicator |
| Second charting library for heatmap (PLAN) | Easy treemap packages exist | Another dependency and styling surface | Hand-rolled treemap divs |
| Real-time P&L chart updating per tick | Looks live | Duplicates the snapshot model and invites inconsistent totals | 30-second polling of history (header total updates live) |
| Silently substituting zero or omitting holdings when a quote is missing | Simpler code, tidy totals | Shows a wrong total as if complete; explicitly forbidden by PLAN 6 | Null values, placeholders, visible status |
| Auto-retry of failed LLM calls or silently re-running a buy after a quote arrives (PLAN) | "Make it just work" | Violates one-execution-per-intent; the user must issue a new request | Show the rejected outcome and let the user ask again |
| Second LLM call to summarize execution (PLAN) | Nicer prose | Latency, cost, and the summary could contradict outcomes | Backend template summary |
| Swallowing partial results: all-or-nothing chat plans | Cleaner semantics | Contradicts per-action commit and journal | Per-action outcomes, final status `completed`/`partial`/`failed` |
| Persisting pending request IDs across reload (PLAN) | Perfect retry safety | Complex client storage for little gain | Same-ID retry within the session only |

### Deferred Additions (v2, not v1)

Commonly expected in comparable products but absent from PLAN.md. Listed so they are recorded, not built.

| Feature | Why it would be valuable | Why not v1 |
|---------|-------------------------|------------|
| Trade history / blotter panel | TradingView and Alpaca apps expose order history. The `trades` table already stores everything | PLAN 8 defines no trades endpoint; adding one is a contract change. Chat action cards and the positions table cover the demo |
| Realized P&L and day P&L columns | Standard in positions views | Not in the PLAN contract; needs trade-history math |
| Reset portfolio button | Common in paper-trading apps | Mutation with wide blast radius; reset by removing the Docker volume (document in README) |
| Ticker search / autocomplete / name display | Friendlier than raw symbols | Spec forbids external lookup |
| Price alerts, sound, notifications | Terminal staple | New state and background work |
| Sortable watchlist columns, drag reorder | Power-user feel | Pure UI polish; watchlist order is `(added_at, ticker)` by contract |
| Chat suggested-prompt chips ("Analyze my portfolio") | Reduces blank-page problem in demos | Zero-risk polish; consider if time remains, but it is an addition |
| CSV export, themes, resizable panels, hotkeys beyond basic | Terminal habit | Not needed for core value |
| Optional AI confirmation toggle | Matches industry norm | See anti-features |
| Benchmark comparison line on P&L chart | Context for performance | Needs data source |

## Where PLAN.md Is Silent: Recommended UX Defaults

These are decisions the UI contract (`/gsd-ui-phase`) should lock. Each is consistent with PLAN.md and with how comparable products behave.

| Topic | Recommended default | Rationale |
|-------|--------------------|-----------|
| Number formatting | USD 2 decimals with thousands separators; quantities up to 8 decimals, trailing zeros trimmed; percentages 2 decimals with explicit `+`/`-`; tabular numerals | Matches PLAN 8 formatting; avoids column jitter |
| Gain/loss cue | Triangle glyph and sign alongside color; neutral gray for zero/flat | PLAN 2 accessibility; Nielsen Norman Group advises a secondary cue beside red/green |
| Unavailable value | `--` with tooltip or text "waiting for quote" | Distinguishes missing from zero |
| Stale value | Last price dimmed with age label, for example "stale 75s" | PLAN 6 says indicative, status governs usability |
| Flash behavior | No flash on first value or on SSE reconnect snapshot; flash only on actual `direction` of change; skip flat | Avoids a screen of flashing on load |
| Default selected ticker | First watchlist ticker on load; follow PLAN 10 rules when selection leaves the list | PLAN 10 |
| Trade bar prefill | Selecting a row fills the ticker; Sell all fills quantity | Reduces typing; common in brokers |
| Estimated cost | Optional one-line "~ $190.50" under the trade bar from the cached quote, labeled estimate | Common brokerage cue; not a confirmation gate, server price is authoritative |
| Sell all | Per-position control using the exact returned quantity | PLAN 8 explicitly requires it |
| Treemap labels | Ticker and P&L % inside tile; small tiles label via tooltip; at most about 10-20 positions expected so no "Others" grouping | Finviz and portfolio treemaps place label in tile; small-position grouping unnecessary at this scale |
| Treemap color scale | Diverging green/red around zero with neutral near zero, saturation clamped at a sensible band (for example +/-5%) | Matches TradingView/Finviz convention |
| P&L chart labels | $10,000 dashed reference line labeled "Start $10,000"; profit label with sign and glyph; reset boundary shown as a vertical dashed marker "Simulator reset" | PLAN 7, 10 |
| Chat panel states | Collapsed state shows an unread/pending badge; running request shows typing indicator and disables send; 409 "still running" shown inline | PLAN 9 serialization of chat |
| Chat error copy | Failure text from backend ("I couldn't process that request. No actions were executed.") rendered verbatim with a failed-status symbol | PLAN 9 |
| Header layout | Left: brand and total value, profit; middle: cash; right: connection dot with label, feed status and source age | PLAN 10 |
| Restart notice | Small banner or note "Simulator prices reset on restart; cash, holdings and history persist" shown after a detected `session_id` change | PLAN 6 requires the UI to explain this |
| Empty states | Text for no positions, no chart history yet ("Collecting data, first point within 30s"), empty chat ("Ask about your portfolio or tell me to trade") | Prevents blank-panel confusion on first launch |
| Keyboard map | Tab order: header, watchlist, trade bar, positions, chat; arrow keys within watchlist; Enter on a row selects; Escape clears chat input focus. No global hotkeys | Meets PLAN 2 without inventing a shortcut system |
| Responsiveness | CSS grid, three columns at 1440+, chat collapses to an overlay or narrow rail at 1024 | PLAN 2 acceptance baseline |

## Feature Dependencies

```
Market integration (quoted_at/fetched_at, freshness, baseline, feed_status, reconciler)
    └──requires──> existing market core (PriceCache, sources, SSE router)   [exists]

FastAPI app + SQLite schema + seed + WAL transactions
    └──requires──> (nothing new; foundation)

Watchlist panel (live prices)
    ├──requires──> FastAPI app + /api/watchlist + SSE mounted + session baseline
    ├──requires──> Frontend shell (Next.js static export served by FastAPI)
    └──enhances──> Sparklines, price flash, detail chart (all fed by the same SSE cache)

Detail chart for selected ticker ──requires──> Watchlist selection + SSE price buffer

Trading (market orders)
    ├──requires──> Quote freshness predicate + PriceCache reads
    ├──requires──> Request-ID idempotency (operation_requests)
    ├──requires──> Transaction service (BEGIN IMMEDIATE, state_version)
    └──requires──> Watchlist add (auto-add of held-but-unwatched, not_tracked rule)

Portfolio valuation (/api/portfolio)
    └──requires──> Trading positions + freshness rules

Positions table, header total, treemap ──require──> Portfolio valuation + live SSE quotes
Treemap ──requires──> Treemap layout pure function

Snapshots + /api/portfolio/history ──require──> Portfolio valuation + session_id/market_mode
P&L chart ──requires──> Snapshots + history endpoint (with gap/boundary semantics)

AI chat
    ├──requires──> Trading service (same code path as REST)
    ├──requires──> Watchlist service
    ├──requires──> Request-ID idempotency + journaling tables
    ├──requires──> Startup recovery
    └──requires──> LiteLLM/OpenRouter structured output (or LLM_MOCK)

Chat panel UI ──requires──> /api/chat GET/POST + action result rendering

Multi-tab sync ──requires──> feed_status event + state_version + chat_sequence
Restart detection ──requires──> session_id in feed_status + client cache reset

Accessibility/keyboard/text cues ──enhances──> every panel (build in, do not retrofit)

Docker packaging ──requires──> built frontend + backend; scripts ──require──> Dockerfile
E2E tests ──require──> test-only deterministic market fixture + LLM_MOCK + Docker run
```

### Dependency Notes

- **Trading requires the watchlist and freshness rules first:** a buy needs a tracked ticker with a fresh quote, so watchlist add and the freshness predicate must exist before the trade service can be correct. `not_tracked` and the auto-add behavior are written around the watchlist.
- **Valuation requires trading:** positions and avg cost exist only after trades exist; the valuation null/stale rules are exercised once positions can be created.
- **P&L chart requires snapshots, which require valuation and sessions:** the chart cannot be correct before `session_id` and `market_mode` are recorded per snapshot.
- **Chat requires everything else:** it reuses the trade and watchlist services and the idempotency layer; building it last avoids duplicating mutation logic. This matches the preferred delivery order (terminal, then trading, then AI).
- **Multi-tab sync enhances but does not gate trading:** `feed_status` should ship with the first SSE work (it is sent first on every connection and carries `session_id`), while `state_version` and `chat_sequence` become useful as trading and chat arrive.
- **Accessibility enhances every UI feature:** retrofitting focus, labels and glyph cues across a finished UI is costly; specify them in the UI contract.
- **Auto-execution conflicts with a confirmation UI:** do not combine them in one phase or scope.

## MVP Definition

PLAN.md defines all of this as v1, so "MVP" here means delivery slices in dependency order, not scope cuts.

### Launch With (v1, in suggested slice order)

- [ ] Market integration plus FastAPI app, DB, health, SSE mounted, `feed_status` - foundation for everything
- [ ] Frontend shell, dark theme, header, connection indicator, watchlist with flash, sparklines, selection, detail chart - the visible live terminal first
- [ ] Watchlist add/remove with request IDs and quote lifecycle states - needed before trading
- [ ] Trading: trade bar, atomic transactions, positions table, header cash/total, inline errors and receipts
- [ ] Portfolio valuation rules in UI: stale/unavailable propagation, Sell all, quantity formatting
- [ ] Snapshots, history endpoint, P&L chart with gaps and boundaries, treemap heatmap
- [ ] Multi-tab sync, restart detection, restart notice
- [ ] AI chat: mock mode first, then real provider; journaling, recovery, inline action cards, backend summaries
- [ ] Docker, scripts, unit tests, Playwright E2E, clean-container smoke check; one manual live OpenRouter chat check

### Add After Validation (v1.x)

- [ ] Trade history panel using existing `trades` data - add if users ask "what did the AI just do" beyond chat cards
- [ ] Suggested-prompt chips in chat - cheap polish

### Future Consideration (v2+)

- [ ] Reset portfolio, price alerts, realized/day P&L, search/autocomplete, optional AI approval toggle, column sorting - see Deferred Additions

## Feature Prioritization Matrix

| Feature | User Value | Implementation Cost | Priority |
|---------|------------|---------------------|----------|
| Watchlist live grid, flash, session change % | HIGH | MEDIUM | P1 |
| Market integration (freshness, baseline, feed_status) | HIGH | HIGH | P1 |
| FastAPI/DB/seed/transaction foundation | HIGH | MEDIUM | P1 |
| Trade bar and atomic market orders | HIGH | HIGH | P1 |
| Request-ID idempotency | HIGH | HIGH | P1 |
| Positions table and header totals | HIGH | LOW | P1 |
| Stale/unavailable propagation in UI | HIGH | HIGH | P1 |
| AI chat with auto-executed actions | HIGH | HIGH | P1 |
| Chat journaling and startup recovery | MEDIUM | HIGH | P1 (in PLAN) |
| Sparklines and detail chart | HIGH | MEDIUM | P1 |
| Treemap heatmap | MEDIUM | MEDIUM | P1 |
| P&L chart with gaps and boundaries | MEDIUM | MEDIUM | P1 |
| Multi-tab sync and restart detection | MEDIUM | MEDIUM | P1 |
| Keyboard/accessibility/text cues at 1024x768 | MEDIUM | MEDIUM | P1 |
| Docker, scripts, E2E suite, smoke check | HIGH | MEDIUM | P1 |
| Estimated cost line under trade bar | LOW | LOW | P2 (optional, within trade bar) |
| Trade history panel | MEDIUM | LOW | P3 (v1.x) |
| Chat prompt chips | LOW | LOW | P3 |
| Reset, alerts, search, export | LOW | MEDIUM | P3 (v2) |

**Priority key:** P1 = in PLAN.md and required for v1; P2 = small recommended detail inside an existing feature; P3 = not in PLAN.

## Competitor Feature Analysis

| Feature | Paper trading apps (TradingView, Alpaca-based) | AI broker assistants (Webull, Revolut X, PrimeXBT) | Our Approach |
|---------|-----------------------------------------------|-----------------------------------------------------|--------------|
| Watchlist | Present, symbol search, multiple lists | Reuse brokerage watchlist | One list, 10 defaults, any valid symbol, simulator-priced |
| Order types | Market, limit, stop, bracket | Prepared by AI, user approves | Market only, no fees |
| Order confirmation | Usually a dialog or ticket | Explicit approval card, sometimes a 10-30s quote TTL (vendor claim) | None; instant fill, inline receipt and action cards; staleness enforced server-side (60s fetch age) |
| Positions and P&L | Positions list, realized P&L, order history | Brokerage portfolio views | Positions table with unrealized P&L; no history panel in v1 |
| Portfolio visualization | Basic charts; treemaps via scripts or heatmap tools | Rare | Built-in treemap and P&L chart with honest gaps |
| AI | Not present | Assistant analyzes and prepares trades | Assistant analyzes and executes; backend-authored truthful summaries |
| Duplicate protection | Broker-side order IDs | Engine-calculated figures on approval card | Client request IDs with stored replay, one execution per intent |
| Data freshness | Often implicit | Often implicit | Explicit fresh/stale/unavailable status and source age |

## Sources

- [TradingView Paper Trading main functionality](https://www.tradingview.com:443/support/solutions/43000516466-paper-trading-main-functionality/) - positions, orders, account history, realized P&L (MEDIUM; search summary, not fully fetched)
- [Alpaca and TradingView integration](https://alpaca.markets/tradingview) - order types supported through paper trading (MEDIUM)
- [AI Order Confirmation Designs (FXNX)](https://fxnx.com/en/blog/ai-order-confirmation-designs-confirm-windows-dry-runs) - confirm windows, TTL, pre-trade checks (LOW; vendor blog)
- [Webull AI Assistant can prepare trades for user approval](https://www.financemagnates.com/forex/brokers/webull-ai-assistant-can-now-prepare-trades-for-user-approval/) - approval-gated AI trading norm (MEDIUM)
- [LangGraph Stockbroker demo](https://www.assistant-ui.com/examples/stockbroker.md) - pause-before-execute pattern (MEDIUM)
- [Revolut X AI crypto trading](https://en.cryptonomist.ch/2026/07/10/revolut-ai-crypto-trading/) - explicit approval step (LOW)
- [Arcesium: the context principle in AI UX](https://www.arcesium.com/blog/the-context-principle-ai-user-experience) - confirmation can become perfunctory (LOW)
- [Robinhood risk heatmap](https://ciinc.github.io/robinhood-options-mobile/risk-heatmap.html), [TradingView Portfolio Treemap](https://de.tradingview.com/script/hHTiDbqO-Portfolio-Treemap-invincible3/), [FYERS portfolio heatmap](https://support.fyers.in/portal/en/kb/articles/can-i-map-the-heatmap-to-my-portfolio-and-customise-tile-size-and-color-using-my-p-l) - size by value/weight, color by P&L, neutral near zero, small positions grouped (MEDIUM)
- [Nielsen Norman Group: Treemaps](https://www.nngroup.com/articles/treemaps/) - Finviz red/green encoding, color-blind secondary cues (MEDIUM)
- PLAN.md, PROJECT.md in this repository (HIGH; authoritative for scope)
- Lightweight Charts behavior notes (ascending unique timestamps, whitespace points for gaps) come from prior knowledge and were not re-verified here; the stack researcher or phase research should confirm against current Lightweight Charts docs (MEDIUM)

---
*Feature research for: local AI trading workstation (simulated portfolio)*
*Researched: 2026-11-29*
