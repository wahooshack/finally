---
phase: 03-trading
plan: 06
subsystem: ui
tags: [react, typescript, vitest, playwright, trade-bar, idempotency]

requires:
  - phase: 03-trading
    provides: "03-01 placeTrade, 03-02 trade route, 03-04 portfolio store and heldStore"
provides:
  - "Pure trade rules: parseQuantity, inputMessage, tradeGate, pendingMessage, tradeOutcomeMessage, tradeRegion, refetchAfter"
  - "withOneRetry, the one same-ID resend shared by trades and watchlist mutations"
  - "tradeStore, submitTrade, executeTrade, clearTradeMessage (executeTrade is reused by 03-10 Sell all)"
  - "Full UI-SPEC trade bar: validation, pending state, paused state, one message region"
  - "E2E_PORT override for the Playwright server port"
affects: [03-05, 03-07, 03-10]

actuals:
  tokens: 21000
  tasks: 3
  commits: 4

tech-stack:
  added: []
  patterns:
    - "One request ID per user action, resend on rejection through withOneRetry"
    - "aria-disabled plus an early-return click handler, never the disabled attribute"
    - "Pure module with import type only from the sync module, so no store is read in trade.ts"

key-files:
  created:
    - frontend/lib/trade.ts
    - frontend/lib/trade.test.ts
    - frontend/lib/request.ts
    - frontend/lib/request.test.ts
    - test/tests/trade.spec.ts
  modified:
    - frontend/lib/portfolio-sync.ts
    - frontend/lib/watchlist-sync.ts
    - frontend/components/TradePanel.tsx
    - test/tests/trade.fixture.spec.ts
    - test/playwright.config.ts

key-decisions:
  - "The post-trade refetch moved from placeTrade into executeTrade, so it runs once per user action after the resend"
  - "placeTrade is one plain attempt that rejects on a network failure; withOneRetry owns the network outcome"
  - "restartPortfolio clears the trade message only through clearTradeMessage, which leaves a pending message alone"

requirements-completed: [TRADE-03, UI-05, TRADE-01]

plan_head_before: cef8c1b4d281b7374073e4bbc602a212a1a2e758
plan_head_after: 813af3bbded0ab58a8ad7c7acdb79ecefa13e395

coverage:
  - id: D1
    description: "Quantity parsing, validation messages, availability gate, outcome texts, region rule and refetch rule are tested pure functions"
    requirement: TRADE-03
    verification:
      - kind: unit
        ref: "frontend/lib/trade.test.ts"
        status: pass
    human_judgment: false
  - id: D2
    description: "One request ID per click, one same-ID resend, a lost response fills exactly once"
    requirement: TRADE-01
    verification:
      - kind: unit
        ref: "frontend/lib/request.test.ts"
        status: pass
      - kind: e2e
        ref: "test/tests/trade.fixture.spec.ts#a response lost after the commit is resent with the same ID and fills once"
        status: pass
      - kind: e2e
        ref: "test/tests/trade.spec.ts#two lost requests carry one ID, read as an unknown status and refetch once"
        status: pass
    human_judgment: false
  - id: D3
    description: "Pending state disables every control and a second click sends nothing"
    requirement: TRADE-03
    verification:
      - kind: e2e
        ref: "test/tests/trade.fixture.spec.ts#a pending trade disables every control, shows Buying and sends nothing more"
        status: pass
    human_judgment: false
  - id: D4
    description: "A stale or missing quote pauses trading with its reason, including offline; an untracked ticker stays enabled"
    requirement: UI-05
    verification:
      - kind: e2e
        ref: "test/tests/trade.fixture.spec.ts (stale, no quote, untracked) and test/tests/trade.spec.ts#a quote that ages past 60 s pauses trading while the stream is down"
        status: pass
    human_judgment: false
  - id: D5
    description: "Every 409, 503, 422 and 500 answer shows its message, keeps the input and refetches only after the 500"
    requirement: TRADE-03
    verification:
      - kind: e2e
        ref: "test/tests/trade.spec.ts (four outcome tests)"
        status: pass
    human_judgment: false

duration: 25min
completed: 2026-12-03
status: complete
---

# Phase 3 Plan 06: Trade Bar Validation, Resend and Paused State Summary

**Trade bar with plain-decimal quantity validation, a pending state, one same-ID resend shared with the watchlist, every UI-SPEC outcome message, and a self-pausing state for stale or missing quotes.**

## Performance

- **Duration:** about 25 min
- **Tasks:** 3
- **Files:** 10 (5 created, 5 modified)

## Accomplishments
- `trade.ts` holds every trade-bar rule as a pure function (102 unit tests in the three Task 1 files, 345 across the frontend suite).
- `withOneRetry` replaces the local `twice` in `watchlist-sync.ts`; the watchlist specs and unit tests pass unchanged.
- `executeTrade` and `submitTrade` own pending, the resend and the single post-trade refetch; `placeTrade` is back to one plain attempt.
- `TradePanel` uses `aria-disabled`, `readOnly`, `aria-busy`, `aria-invalid`, the four message tones with their shapes and the `tradeGate` pause.
- Playwright: 12 fixture tests (3 tracer plus 9 new) and 10 fake-stream tests in `trade.spec.ts`; watchlist add and remove specs still pass (52 total in the last run).

## Task Commits

1. **Task 1 RED: trade and request tests** - `ce853b7` (test)
2. **Task 1 GREEN: pure rules and withOneRetry** - `74129d1` (feat)
3. **Task 2: full trade bar** - `87223c9` (feat)
4. **Task 3: outcomes and offline pause on a fake stream** - `813af3b` (test)

## Decisions Made
See key-decisions.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Failed-refetch scenario cannot use a feed_status event yet**
- **Found during:** Task 3
- **Issue:** The plan triggers the "Positions not refreshed" state with a `feed_status` carrying a higher `state_version`. `onPortfolioVersion` is wired into `stream-client.ts` by 03-05, which runs in a sibling worktree, so in this tree the event does nothing.
- **Fix:** The test makes the portfolio route answer 500 and then places a trade answered 500; `refetchAfter` triggers the failing refetch. The same stale state and region rule are exercised without touching `stream-client.ts`.
- **Files modified:** test/tests/trade.spec.ts
- **Commit:** 813af3b

**2. [Rule 1 - Bug] Validation specs used a paused ticker**
- **Found during:** Task 2
- **Issue:** The validation cases typed AAPL with no quote published, so Buy was correctly `aria-disabled` and Playwright refused to click it.
- **Fix:** Those cases use the untracked PYPL, which stays enabled by design.
- **Files modified:** test/tests/trade.fixture.spec.ts
- **Commit:** 87223c9

**Total deviations:** 2 auto-fixed. **Impact:** none on product behaviour; both concern the specs.

## Issues Encountered
- `npm ci` in the fresh worktree took several minutes on Windows; no code impact.

## Known Stubs
None.

## Threat Flags
None. T-03-15 (double fill) is mitigated by one UUID per action, the pending block and the same-ID resend, proven by the fixture resend test. T-03-16: all text is rendered as React text nodes and `dangerouslySetInnerHTML` count is 0. T-03-17: a final network failure reads "status unknown" and refetches, tested in `trade.spec.ts`.

## Verification Results
- `npm --prefix frontend test`: 17 files, 345 tests passed; `npm --prefix frontend run typecheck` clean.
- `E2E_PORT=8013 E2E_FIXTURE=1 bash test/run-local.sh trade.fixture.spec.ts`: 12 passed.
- `E2E_PORT=8012 bash test/run-local.sh trade.spec.ts watchlist-add.spec.ts watchlist-remove.spec.ts`: 52 passed.
- Acceptance greps: `function twice` 0, `withOneRetry` in watchlist-sync 3, react or market-store import in trade.ts 0, `postDataJSON` 2, `E2E_PORT` 1, ` disabled=` 0, `tradeGate` in TradePanel 2, `refetchAfter` in portfolio-sync 2, `return { kind: "network"` in portfolio-sync 0, `dangerouslySetInnerHTML` 0.
- Nothing listens on ports 8012 or 8013 afterwards.

## Next Phase Readiness
03-10 Sell all can call `executeTrade(ticker, "sell", quantity, pressedId)` and share the pending state, resend and message region. 03-05 still has to call `restartPortfolio` and `onPortfolioVersion` from `stream-client.ts`.

## Self-Check: PASSED

---
*Phase: 03-trading*
*Completed: 2026-12-03*
