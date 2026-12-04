---
phase: 261203-vdu-fix-audit-f-1-apply-committed-trade-resp
plan: 01
subsystem: frontend
tags: [portfolio, trade, reducer, audit-fix]
requires: []
provides:
  - "applyTrade: pure merge of a 200 trade response into portfolio state through reducePortfolio"
affects: [frontend/lib/portfolio-state.ts, frontend/lib/portfolio-sync.ts]
key-files:
  created: [frontend/lib/portfolio-sync.test.ts]
  modified:
    - frontend/lib/portfolio-state.ts
    - frontend/lib/portfolio-sync.ts
    - frontend/lib/portfolio-state.test.ts
    - .planning/phases/03-trading/03-REVIEW-DISPOSITION.md
decisions:
  - "Trade response goes through reducePortfolio (version and generation guards); retry timer is left alone so GET still reconciles"
metrics:
  tasks: 3
  commits: 4
  completed: 2026-12-03
status: complete
actuals:
  tasks: 3
  commits: 4
---

# Quick 261203-vdu: Apply committed trade response to portfolio store

After a 200 trade, `executeTrade` now applies `state_version`, `cash_balance` and the one traded position to `portfolioStore` at once, via pure `applyTrade` and the guarded `reducePortfolio`, then refetches GET `/api/portfolio` as before (fixes audit F-1 / 03-REVIEW WR-02).

## WR-02 reproduction (RED)

`npm --prefix frontend test -- portfolio-sync` before the fix:

```
AssertionError: expected 10000 to be 9809.5
 lib/portfolio-sync.test.ts:78:24
   expect(shown.cash).toBe(9809.5);
```

After the fix the same test passes: with a failed GET leaving the retry timer pending, the store shows cash 9809.5, version 2, the AAPL position and heldStore ["AAPL"] before any timer fires; the 3 s retry GET still runs (3 portfolio GETs total) and reconciles.

## Commits

- acad137 test: reproduce WR-02 (failing)
- 1825cbb fix: apply committed trade response to portfolio store
- 843db4e test: cover applyTrade merge and guards (11 cases)
- 0714ce8 docs: mark WR-02 fixed in 03-REVIEW-DISPOSITION.md

## Verification

- `npm --prefix frontend test`: 18 files, 377 tests passing (baseline 17 files, 365)
- `npm --prefix frontend run typecheck`: exit 0

## Deviations from Plan

None. `npm --prefix frontend ci` was run in the worktree because node_modules was absent (as anticipated by the task brief). The applyTrade describe block has 11 `it` cases (the behavior list has 10 bullets; the full-sell bullet is covered by two cases).

## Known Stubs

None.

## Self-Check: PASSED

Files and the four commits exist on branch worktree-agent-a88da2140b39c898b.
