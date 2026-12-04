---
phase: 261203-wmb-audit-f-7-split-watchlist-sync-ts-by-con
plan: 01
status: complete
commits: 2
plan_head_before: 3596d96bb9e85cbf8266ce8e58ee6ed4382bb885
plan_head_after: b13f03a
actuals:
  tasks: 3
  commits: 2
---

# Quick 261203-wmb: split watchlist-sync.ts by concern

`frontend/lib/watchlist-sync.ts` (324 lines) is now an 8-line re-export facade over four concern modules. Moves only; no behavior change.

| File | Lines | Holds |
|------|-------|-------|
| watchlist-sync.ts | 8 | facade, 11 re-exported names |
| watchlist-store.ts | 35 | WatchlistState, INITIAL, watchlistStore, isDisplayed, patch |
| watchlist-selection.ts | 23 | reconcileSelection, select |
| watchlist-load.ts | 173 | the five mutable vars, GET, retry, start/refetch/restart/onStateVersion, hold, track, API |
| watchlist-mutations.ts | 100 | clearMessage, addTicker, removeTicker and helpers |

## Decisions

1. Facade re-export instead of rewriting imports: 12 files import from watchlist-sync, so the diff stays moved code plus a facade, and `<feature>-sync.ts` stays the entry point for later history/trades/chat sync.
2. `watchlist-sync.test.ts` kept as one unchanged file: its harness reassigns module-level `let` bindings (`replies`, `log`, `stop`), so a shared harness module could not be a pure move, and its describe blocks cross module boundaries. Through the facade its 60 tests exercise the moved code.
3. `active`, `retryTimer`, `waiting`, `highestSeen`, `inFlight` are declared once in watchlist-load.ts and none is exported; mutations reach them only through `hold`, `track`, `refetch`.

`get()` (about 53 lines) remains the longest function; shortening it would change code rather than move it, so it is out of scope.

## Verification

- Unit: 18 files, 379 tests passed (after every task). Typecheck and `next build` pass.
- Structural gates: 5 var declarations total, all in load, none exported; no import cycles and no module imports the facade; facade has 0 definitions; `git diff --name-only 02c003f -- frontend` lists only the five watchlist modules.
- E2E (`test/run-local.sh`): watchlist-add, watchlist-edit, watchlist-remove, tab-sync, restart, chart: 68 passed, 1 skipped (restart.spec.ts skips itself under E2E_LOCAL=1, needs the container). The first run timed out at 60s on webServer startup because uv was building backend/.venv in the worktree; the rerun passed. Fixture mode `E2E_FIXTURE=1` held.fixture.spec.ts: 3 passed.

## Deviations from Plan

- Tasks 2 and 3 were committed together (b13f03a) instead of as two commits: the load and mutations files were written in one step, so the intermediate state was not separately committed or tested. Both tasks' gates were run on the final state.
- Plan frontmatter `estimate` actuals tokens not measured.

## Self-Check: PASSED

Files exist; commits 25c6620 and b13f03a are on the branch.
