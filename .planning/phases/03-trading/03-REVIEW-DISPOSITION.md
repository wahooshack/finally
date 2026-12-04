---
phase: 03-trading
review: 03-REVIEW.md
recorded: 2026-12-03
counts: { critical: 0, warning: 3, info: 4 }
---

# Phase 3 — Code Review Disposition

One row per finding. `open` means seen and not yet acted on. Rows prefixed R1 are from the first review (2026-12-03, superseded); the rest are from the current 03-REVIEW.md (2026-12-04), which reuses the WR-01 id for a new finding.

| Finding | Severity | Summary | Disposition | Note |
|---------|----------|---------|-------------|------|
| R1 WR-01 | warning | No concurrent overspend/oversell test for trades | fixed | Quick 261203-w06: backend/tests/portfolio/test_trade_atomicity.py injects a failure at the state_version bump (after position, watchlist, cash and trade writes). It proves that cash, positions, trades, watchlist, state_version and operation_requests all roll back and that the same ID then fills once. Overlapping buys and sells run on separate connections behind a threading.Barrier and serialize on BEGIN IMMEDIATE (one fill; insufficient_cash / insufficient_shares). Manual/chat overlap remains TRADE-05 in Phase 6. |
| R1 WR-02 | warning | Committed trade response ignored; refetch can return early while a retry timer is pending, so header/positions lag a "Bought" message | fixed | Quick 261203-vdu: executeTrade applies the 200 response through applyTrade/reducePortfolio (version and generation guarded), then refetches GET /api/portfolio as before |
| R1 WR-03 | warning | Trade message region is `role="alert"` but also shows the info-level, ticking "Trading paused" text | fixed | Quick 261203-w05: trade-message holds two always-mounted live spans; errors go in role=alert, success/pending/paused in role=status; paused live text is stable ('{T} quote is stale. Trading paused.') and the age is a non-live 'Quote age {age}.' note. Also closes 03-UI-REVIEW priority fix 2: Sell all aria-describedby points at position-status-text-{T} (or trade-message while pending). Supersedes the 03-UI-SPEC live-region line that named trade-message role=alert. |
| IN-01 | info | `tradeOutcomeMessage` has two unused parameters | open | |
| IN-02 | info | Sell all sends the last applied quantity, which can be stale after another tab's change | open | Narrowed in the 2026-12-04 review: a trade in this tab now updates the quantity |
| IN-03 | info | `test/playwright.config.ts` uses `channel: "chrome"` while project guidance says Chromium only | open | |
| IN-04 | info | Some E2E "nothing was sent" assertions rely on fixed sleeps | open | |
| WR-01 | warning | applyTrade stamps a one-position patch with the full state_version, so a change from another tab committed in between can be skipped | open | Found 2026-12-04 in the review of quick 261203-vdu |
| IN-05 | info | Frontend valuation.ts adds cash outside stableSum; differs from the backend single fsum by 1 ulp in some cases | open | |
| IN-06 | info | test_trade_atomicity contention helper asserts after a fixed 50 ms sleep; worker-thread exceptions are swallowed | open | |
