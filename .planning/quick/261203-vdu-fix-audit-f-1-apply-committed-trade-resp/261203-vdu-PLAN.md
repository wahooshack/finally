---
phase: 261203-vdu-fix-audit-f-1-apply-committed-trade-resp
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - frontend/lib/portfolio-state.ts
  - frontend/lib/portfolio-state.test.ts
  - frontend/lib/portfolio-sync.ts
  - frontend/lib/portfolio-sync.test.ts
  - .planning/phases/03-trading/03-REVIEW-DISPOSITION.md
autonomous: true
requirements: [TRADE-01, TRADE-02, PORT-01, PORT-02]

estimate:
  tokens: 45000
  raw_tokens: 45000
  tasks: 3
  confidence: low

must_haves:
  truths:
    - "After a committed trade (HTTP 200), portfolioStore cash, version and positions show the trade response values at once, even while an earlier failed GET has left the 3 s retry timer pending (audit F-1 / 03-REVIEW WR-02)"
    - "A trade response never overwrites a newer applied state_version, and a response from an older generation (sent before a backend restart) is discarded, because it goes through reducePortfolio"
    - "A buy of a new ticker inserts its position in ticker order; a buy or partial sell of a held ticker replaces that position with the exact numbers sent; a full sell (position null) removes it; every other holding is kept unchanged"
    - "Before the first portfolio load (positions null) a trade response is not applied, since it carries one position only and would silently omit the other holdings"
    - "GET /api/portfolio is still refetched after every committed trade (at once, or on the pending retry tick) and its answer reconciles the store"
    - "heldStore follows the applied holdings exactly as after a GET, so a closed held-but-unwatched ticker drops its series and the selection re-resolves"
  artifacts:
    - path: frontend/lib/portfolio-state.ts
      provides: "pure applyTrade(state, body, generation) that merges the one traded position and applies it through reducePortfolio"
      contains: "export function applyTrade"
    - path: frontend/lib/portfolio-sync.ts
      provides: "executeTrade applies a 200 trade response to portfolioStore before showing the message, then reloads as now"
      contains: "applyTrade("
    - path: frontend/lib/portfolio-sync.test.ts
      provides: "sync-level reproduction of WR-02: trade while a retry timer is pending updates the store immediately"
    - path: frontend/lib/portfolio-state.test.ts
      provides: "unit tests for every applyTrade case"
      contains: "describe(\"applyTrade"
    - path: .planning/phases/03-trading/03-REVIEW-DISPOSITION.md
      provides: "WR-02 marked fixed"
  key_links:
    - from: frontend/lib/portfolio-sync.ts
      to: frontend/lib/portfolio-state.ts
      via: "executeTrade calls applyTrade(portfolioStore.get(), body, generation) with the generation captured before the request"
      pattern: "applyTrade\\("
    - from: frontend/lib/portfolio-state.ts
      to: frontend/lib/portfolio-state.ts
      via: "applyTrade builds a { type: \"response\" } PortfolioEvent and returns reducePortfolio(state, event), so the version and generation guards apply"
      pattern: "reducePortfolio\\("
---

<objective>
Fix audit F-1 (03-REVIEW WR-02): after a committed trade, apply the trade response (`state_version`, `cash_balance`, `position`) to the portfolio store through the existing version- and generation-guarded `reducePortfolio`, then refetch `GET /api/portfolio` exactly as now. Header Cash/Total and the Positions table then reflect the trade immediately, even when an earlier GET failed and a retry timer is pending.

Purpose: today the response is discarded and `refetchPortfolio()` returns early while a retry timer is pending, so the UI can show pre-trade cash and holdings next to "Bought 1 AAPL", and Sell all can send a stale quantity.
Output: a pure `applyTrade` in `frontend/lib/portfolio-state.ts`, its wiring in `executeTrade`, a sync-level reproduction test, pure unit tests, and WR-02 marked fixed in the Phase 3 disposition.
</objective>

<execution_context>
@D:/projects/finally/.claude/gsd-core/workflows/execute-plan.md
@D:/projects/finally/.claude/gsd-core/templates/summary.md
</execution_context>

<context>
@.planning/STATE.md
@.planning/phases/03-trading/03-REVIEW.md
@.planning/phases/03-trading/03-REVIEW-DISPOSITION.md
@frontend/lib/portfolio-sync.ts
@frontend/lib/portfolio-state.ts
@frontend/lib/portfolio-state.test.ts
@frontend/lib/types.ts

<interfaces>
Existing contracts the executor builds on (no exploration needed):

- `frontend/lib/types.ts`: `TradeResponse` = `{ request_id, status: "executed", state_version: number, trade: { id, ticker, side, quantity, price, total, executed_at, quoted_at, fetched_at }, cash_balance: number, position: { ticker, quantity, avg_cost } | null, watchlist_added: boolean }`. `Holding` = `{ ticker, quantity, avg_cost }`. `PortfolioResponse.positions` is sorted by ticker (PLAN section 8).
- `frontend/lib/portfolio-state.ts`: `PortfolioState { cash, positions: Holding[] | null, version: number | null, stale, loadFailed, generation }`; `reducePortfolio(state, event)` returns the SAME object when an event is discarded (other generation, or `event.version < state.version`); a `"response"` event sets cash/positions/version and clears `stale`/`loadFailed`.
- `frontend/lib/portfolio-sync.ts`: `get()` captures `generation` before its await, applies through `reducePortfolio`, then on success clears the retry timer, seeds position quotes, updates `heldStore` when `heldTickers(next.positions)` differs (`sameList`), sets `portfolioStore`, and calls `pruneSeries(isDisplayed)`. `refetchPortfolio()` returns early while `retryTimer !== undefined`. `executeTrade(ticker, side, quantity, pressed)` runs `withOneRetry`, sets the `tradeStore` message from `tradeOutcomeMessage`, then `reload()` when `refetchAfter(outcome)`.
- A 200 trade body is narrowed the same way `tradeOutcomeMessage` does it: `outcome.kind === "answer" && outcome.code === 200 && outcome.body && "trade" in outcome.body`.
- Test style to copy: `frontend/lib/watchlist-sync.test.ts` lines 1-75 (fake timers, `vi.stubGlobal("fetch", ...)` routed by method and URL, `flush = () => vi.advanceTimersByTimeAsync(0)`, cleanup in `afterEach`).
</interfaces>
</context>

<tasks>

<task type="tracer" tdd="true">
  <name>Task 1: Prove WR-02 with a failing sync test, then apply the trade response in executeTrade</name>
  <files>frontend/lib/portfolio-sync.test.ts, frontend/lib/portfolio-state.ts, frontend/lib/portfolio-sync.ts</files>
  <read_first>frontend/lib/portfolio-sync.ts, frontend/lib/portfolio-state.ts, frontend/lib/watchlist-sync.test.ts (lines 1-75 only, for the fetch stub and fake-timer pattern), frontend/lib/types.ts (TradeResponse, Holding, PortfolioResponse)</read_first>
  <behavior>
    - Sync test "a committed trade shows at once while a retry is pending": the first GET /api/portfolio answers 200 with state_version 1, cash_balance 10000, positions []; after startPortfolio and a flush the store is loaded. A second GET (triggered by refetchPortfolio) answers 500, so the store is stale and the retry timer is pending. POST /api/portfolio/trade answers 200 with state_version 2, cash_balance 9809.5, position {AAPL, 1, 190.5}, trade {ticker AAPL, side buy, quantity 1, price 190.5, ...}. After awaiting executeTrade("AAPL", "buy", 1, null), with NO timer advanced: executeTrade resolved "ok", portfolioStore.get() has cash 9809.5, version 2, positions [{ticker AAPL, quantity 1, avg_cost 190.5}], and heldStore.get() is ["AAPL"].
    - Same test, continued: queue a third GET answering 200 with state_version 2, cash 9809.5 and the AAPL position (include a quote object on the position, as the API does); advance timers by 3000 ms; exactly three portfolio GETs were sent and the store has stale false and version 2 (the pending retry still reconciles).
  </behavior>
  <action>
RED first (user rule: prove the problem before fixing). Create `frontend/lib/portfolio-sync.test.ts` following the watchlist-sync.test.ts pattern: `vi.useFakeTimers()` in beforeEach, `vi.stubGlobal("fetch", ...)` that routes by method and URL path (`/api/portfolio` GET answers from a queue of replies, `/api/portfolio/trade` POST answers the trade body, `/api/watchlist` GET answers a minimal watchlist body), keep a log of requests so the test can count portfolio GETs; in afterEach call the cleanup returned by `startPortfolio`, `vi.useRealTimers()` and `vi.unstubAllGlobals()`. Write the one test described in `<behavior>`. Run `npm --prefix frontend test -- portfolio-sync` and confirm it FAILS on the cash/version assertion (store still shows cash 10000 and version 1). Record that failure output in the SUMMARY as the WR-02 reproduction. Commit the failing test as `test(quick-261203-vdu): reproduce WR-02 stale portfolio after trade`.

GREEN. In `frontend/lib/portfolio-state.ts` add one exported pure function `applyTrade(state: PortfolioState, body: TradeResponse, generation: number): PortfolioState` with a short docstring. Behavior: when `state.positions` is null (no portfolio loaded yet) return `state` unchanged, because the response carries only the traded ticker and applying it would omit other holdings. Otherwise build the new holdings from `state.positions`: drop the entry whose ticker equals `body.trade.ticker`; when `body.position` is not null add `{ ticker, quantity, avg_cost }` copied exactly from it (no rounding); keep the list in ticker order using plain code-point comparison (`<`), matching the API's sort. Then return `reducePortfolio(state, { type: "response", generation, version: body.state_version, cash: body.cash_balance, positions })`, so the existing version and generation guards decide (a discarded event returns the same object). Import `TradeResponse` from `./types`. Keep it to two short functions at most (a small private helper for the merged holdings list is fine).

In `frontend/lib/portfolio-sync.ts`: extract the tail of `get()` that publishes an applied state (update `heldStore` when `heldTickers(next.positions)` differs via `sameList`, `portfolioStore.set(next)`, `pruneSeries(isDisplayed)`) into one small private function, for example `publish(next: PortfolioState)`, and call it from `get()` in the same place so `get()` behaves exactly as before (it still clears the retry timer and seeds position quotes first). Add a private `applyTradeResponse(body: TradeResponse, generation: number)` that computes `applyTrade(portfolioStore.get(), body, generation)`, returns when the result is the same object, else calls `publish`. It must NOT clear or touch `retryTimer`: the pending retry (or the immediate refetch) still reconciles with GET. In `executeTrade`, capture `const generation = portfolioStore.get().generation` before `withOneRetry` (same pattern as `get()`, so a response from before a restart is discarded); after the outcome arrives and before `tradeStore.set(...)` with the outcome message, call `applyTradeResponse` when the outcome is a 200 answer whose body has `trade` (same narrowing as `tradeOutcomeMessage`). Leave `reload()` and `refetchAfter` unchanged, so GET /api/portfolio is still refetched as now. No new try/catch, no extra guards.

Run the sync test again; it must pass. Commit as `fix(quick-261203-vdu): apply committed trade response to portfolio store`.
  </action>
  <verify>
    <automated>npm --prefix frontend test -- portfolio-sync</automated>
    <automated>grep -v '^\s*\(//\|\*\)' frontend/lib/portfolio-state.ts | grep -c 'export function applyTrade' # [HEAD=0 EXPECT==1]</automated>
    <automated>grep -v '^\s*\(//\|\*\)' frontend/lib/portfolio-sync.ts | grep -c 'applyTrade(' # [HEAD=0 EXPECT>=1]</automated>
  </verify>
  <done>The new sync test failed before the change (output recorded in the SUMMARY) and passes after it: with a retry timer pending, a 200 trade response puts cash 9809.5, version 2 and the AAPL position in portfolioStore and AAPL in heldStore before any timer fires, and the 3 s retry GET still runs and reconciles. Two commits exist (failing test, fix).</done>
</task>

<task type="auto" tdd="true">
  <name>Task 2: Unit tests for every applyTrade case</name>
  <files>frontend/lib/portfolio-state.test.ts, frontend/lib/portfolio-state.ts</files>
  <read_first>frontend/lib/portfolio-state.test.ts (reuse EMPTY, AAPL and loaded(version, generation)), frontend/lib/portfolio-state.ts (applyTrade from Task 1)</read_first>
  <behavior>
    - Buy of a new ticker: held [AAPL, NFLX] at version 1, response for MSFT with position {MSFT, 2, 400} at version 2 gives positions [AAPL, MSFT, NFLX] in that order, cash and version from the response
    - Buy of a held ticker replaces its quantity and avg_cost; the other holding objects are kept as the same references (toBe)
    - Partial sell replaces the quantity with the exact number sent, avg_cost as sent
    - Full sell (position null) removes the ticker; closing the only holding gives positions []
    - Numbers are stored exactly as sent (quantity 0.30000000000000004 stays that double)
    - Applying clears stale, like any applied answer
    - A response whose state_version is lower than the applied version returns the same object (toBe)
    - A response with an equal state_version applies
    - A response with a generation different from state.generation returns the same object (toBe)
    - Before the first load (positions null) returns the same object (toBe), even with a valid version and generation
  </behavior>
  <action>
In `frontend/lib/portfolio-state.test.ts` add `describe("applyTrade", ...)` with one `it` per bullet in `<behavior>`. Add one small fixture helper that builds a `TradeResponse` from (ticker, side, version, cash, position), filling the `trade` block with fixed illustrative values (id, price, total, executed_at, quoted_at, fetched_at as in PLAN section 8) and `watchlist_added: false`. Reuse the existing `EMPTY`, `AAPL` and `loaded()` helpers; build a two-holding state with `reducePortfolio` the same way `loaded()` does. Import `applyTrade` and the `TradeResponse` type. Run `npm --prefix frontend test -- portfolio-state`. If any case fails, fix `applyTrade` in `frontend/lib/portfolio-state.ts` (the test describes the contract), never the expectation. Commit as `test(quick-261203-vdu): cover applyTrade merge and guards`.
  </action>
  <verify>
    <automated>npm --prefix frontend test -- portfolio-state</automated>
    <automated>grep -c 'describe("applyTrade' frontend/lib/portfolio-state.test.ts # [HEAD=0 EXPECT==1]</automated>
  </verify>
  <done>portfolio-state.test.ts has an applyTrade describe block with all ten cases passing; the file's existing 17 tests still pass.</done>
</task>

<task type="auto">
  <name>Task 3: Mark WR-02 fixed and run the full frontend checks</name>
  <files>.planning/phases/03-trading/03-REVIEW-DISPOSITION.md</files>
  <read_first>.planning/phases/03-trading/03-REVIEW-DISPOSITION.md</read_first>
  <action>
Edit only the WR-02 row of `.planning/phases/03-trading/03-REVIEW-DISPOSITION.md`: set Disposition to `fixed` and the Note to a one-line pointer, for example "Quick 261203-vdu: executeTrade applies the 200 response through applyTrade/reducePortfolio (version and generation guarded), then refetches GET /api/portfolio as before". Leave every other row, the summary text and the frontmatter unchanged (IN-02 stays open; it is mitigated, not closed). Then run the full frontend unit suite and the typecheck from the repo root and record both results in the SUMMARY (baseline before this task set: 17 files, 365 tests passing). Commit as `docs(quick-261203-vdu): mark 03-REVIEW WR-02 fixed`.
  </action>
  <verify>
    <automated>grep '^| WR-02 ' .planning/phases/03-trading/03-REVIEW-DISPOSITION.md | grep -c '| fixed |' # [HEAD=0 EXPECT==1]</automated>
    <automated>npm --prefix frontend test</automated>
    <automated>npm --prefix frontend run typecheck</automated>
  </verify>
  <done>WR-02 row reads `fixed` with a note; `npm --prefix frontend test` passes with 18 files and more than 365 tests; `npm --prefix frontend run typecheck` exits 0.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| backend API -> browser store | The trade response body is applied to client state; the server remains authoritative and the GET refetch reconciles |

## STRIDE Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation Plan |
|-----------|----------|-----------|----------|-------------|-----------------|
| T-vdu-01 | Tampering | applyTrade in frontend/lib/portfolio-state.ts | low | mitigate | A late or pre-restart trade response cannot overwrite newer state: applyTrade goes through reducePortfolio's version guard and the generation captured before the request in executeTrade |
| T-vdu-02 | Repudiation | Positions table after a trade | low | mitigate | A partial list is never shown as complete: applyTrade returns the state unchanged before the first load, and the GET refetch still runs after every committed trade |
| T-vdu-SC | Tampering | npm/pip/cargo installs | low | accept | No package is installed by this plan |
</threat_model>

<verification>
- `npm --prefix frontend test -- portfolio-sync` failed before the fix (WR-02 reproduced) and passes after it
- `npm --prefix frontend test` passes (baseline 365 tests in 17 files, plus the new tests)
- `npm --prefix frontend run typecheck` exits 0
- WR-02 row in `.planning/phases/03-trading/03-REVIEW-DISPOSITION.md` reads `fixed`
</verification>

<success_criteria>
- After a 200 trade, Header Cash/Total and Positions read the new cash and holdings from portfolioStore immediately, with or without a pending retry timer
- Older versions and pre-restart responses never win; before the first load nothing is applied
- GET /api/portfolio is still refetched after the trade and reconciles the store
- Pure applyTrade covered by unit tests; one sync test reproduces and closes WR-02
</success_criteria>

<output>
Create `.planning/quick/261203-vdu-fix-audit-f-1-apply-committed-trade-resp/261203-vdu-SUMMARY.md` when done
</output>
