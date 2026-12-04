# FinAlly Audit: Plan and Codebase

**Date:** 2026-12-03
**Branch:** `finally-gsd` at `ca3589b`
**Scope:** `planning/PLAN.md` (the product contract; there is no `.planning/PLAN.md`), the `.planning/` roadmap and state, and the code in `backend/`, `frontend/` and `test/`.
**Method:** I read the plan, roadmap, state, the Phase 3 verification and review, and the backend source in full (trade path, transactions, schema, market service, stream, valuation, guards). I sampled the frontend sync modules. I ran every unit suite myself. I did not run the E2E or container suites.

## 1. Verdict

What has been built is good. The trade path, write transactions, request identity, quote freshness and error contract are correct and match the plan. I found no money-math or data-loss bug in the backend.

The main risk is the plan, not the code. It covers 7 phases. After 3 of them, about 29% of plans are done. The hardest work is still ahead: the chat journal, startup recovery, concurrency proofs and the full E2E suite. The plan is also far larger than the product needs. Unless scope or process changes, the remaining phases will cost more per phase than the first three did.

## 2. Evidence (run 2026-12-03)

| Check | Command | Result |
|---|---|---|
| Backend tests | `cd backend && uv run pytest -q` | 546 passed, 547 warnings (all one deprecation, see F-9) |
| Backend lint | `uv run ruff check app tests` | clean |
| Frontend tests | `npm --prefix frontend test` | 365 passed (17 files) |
| Frontend types | `npm --prefix frontend run typecheck` | clean |
| E2E / container smoke | not run by this audit | the 03-VERIFICATION report says they passed (not independently confirmed) |

Size: backend `app/` is 2,061 lines, backend tests 4,926, frontend source and tests 6,261, and E2E specs 4,509. `planning/PLAN.md` is 7,576 words. The `.planning/` tree holds about 226,000 words of process documents.

## 3. Progress against the plan

| PLAN area | Status | Where it lands |
|---|---|---|
| Market data, quote lifecycle, freshness, baselines, feed status, SSE v2 | Done | Phases 1-2 |
| Schema (all tables), seed, WAL, busy timeout | Done | Phase 1 |
| Host/Origin guard, JSON error contract, 422/404/409/503 | Done | Phases 2-3 |
| Watchlist read/add/remove with request identity and reconcile loop | Done | Phase 2 |
| Trading: `POST /api/portfolio/trade`, `GET /api/portfolio`, valuation | Done; human UAT pending | Phase 3 |
| Watchlist, chart, sparklines, header, positions, trade bar | Done | Phases 1-3 |
| Portfolio snapshots task, `GET /api/portfolio/history`, P&L chart, treemap | Not started (table exists, no writer) | Phase 4 |
| `GET /api/portfolio/trades`, trade history panel | Not started | Phases 4-5 |
| Chat: LLM, mock, structured output, four-write journal, `/api/chat` | Not started | Phase 5 |
| Startup recovery, active-chat 409, concurrency proofs, tab sync for chat | Not started | Phase 6 |
| `scripts/` start/stop (directory does not exist), keyboard pass, full E2E, smoke | Not started | Phase 7 |

## 4. Plan findings

### P-1 (high) The plan is far heavier than the product needs
PLAN.md describes a simulated, single-user demo with fake money, but specifies it like a production trading system. It has request-identity replay tables, a four-stage chat journal with crash recovery, quote freshness on two clocks, floating-point invariants, chat revision counters, cross-tab version sync, and LRU-bounded chart buffers. Each rule is defensible on its own. Together they produce a test burden (about 4,900 lines of backend tests for about 2,000 lines of app) and a planning burden (30 documents for Phase 3 alone). This also conflicts with your global rule "Be simple ... Do not overengineer."

**Recommendation:** before planning Phase 5, decide explicitly which PLAN rules are demo-critical. Good candidates to cut or defer, since each is small for a single user on localhost:
- startup recovery of interrupted chat
- `chat_revision` cross-tab chat sync
- the 7-day snapshot pruning
- the 100-symbol LRU buffer cap
- the stale-vs-fetch dual age rules for Massive

### P-2 (high) The riskiest work is concentrated at the end
Phases 5-6 hold the LLM integration, the journal, recovery and the concurrency proofs. Those are the parts most likely to surprise, and the "Core Value" sentence depends on them ("the AI really executes trades"). Phase 4 (charts) is lower risk and sits in front of them.

**Recommendation:** run the planned live Cerebras/OpenRouter spike (strict `anyOf` schema, provider routing) now, before Phase 4. A failed spike changes the Phase 5 design. Finding that out later costs more.

### P-3 (medium) Error codes are incomplete for chat
PLAN §9 lists chat error codes: `insufficient_cash`, `insufficient_shares`, `not_tracked`, `quote_unavailable`, `quote_stale`, `watchlist_not_found` and `internal_error`. The trade code also rejects precision no-ops with `invalid_quantity` (`backend/app/portfolio/trading.py:84`). That rule is in PLAN §8, but the code is not in the list. Add `invalid_quantity` to PLAN §9 so chat action results use a documented code.

### P-4 (medium) Tracking documents are out of date
`.planning/STATE.md` says "Plan: 1 of 10, Executing Phase 03 ... Phase 03 execution started" and `stopped_at: Phase 3 UI-SPEC approved`, but all 10 plans are executed and verified. ROADMAP lists Phase 3 as "In Progress" with 10/10 plans. The real blocker is the two human UAT items in `03-VERIFICATION.md`. STATE should say so, or the next `/gsd-next` will route wrongly.

### P-5 (low) Two sources of truth for the stack
`.claude/CLAUDE.md` holds a long stack and idiom section with exact versions dated 2026-11-29. Pins such as LiteLLM `==1.110.2` and uvicorn 0.55.0 go stale quickly. Keep version decisions in `pyproject.toml`, `package.json` and the lock files, and keep CLAUDE.md to the rules that do not change.

## 5. Code findings

Ordered by severity. File references are to the current tree.

### F-1 (warning, open) A committed trade response is discarded; the UI can lag the success message
`frontend/lib/portfolio-sync.ts`: after a trade, the store is refreshed only by refetching `GET /api/portfolio`. The response already carries `state_version`, `cash_balance` and `position`. If a previous GET failed and a retry timer is pending, the refresh waits for the next 3-second tick. Header Cash/Total and the Positions table can then show pre-trade values next to "Bought 1 AAPL". Sell all can then send a stale quantity. This is 03-REVIEW WR-02 and is still `open` in the disposition.
**Fix:** apply the trade response through `reducePortfolio` (it is already version-guarded), then refetch.

### F-2 (warning, open) The trade message region is `role="alert"` for info text
The ticking "Trading paused" age text is announced assertively on every change (03-REVIEW WR-03). Use `role="status"` except for errors, and keep the age out of the live region. Related: Sell all lacks an `aria-describedby` for its paused reason (03-UI-REVIEW priority fix 2). PLAN §2 makes accessible labels part of the acceptance baseline.

### F-3 (warning, deferred) No concurrency proof yet for trades
`run_mutation` (`backend/app/db/mutations.py:24`) uses `BEGIN IMMEDIATE` and reads balances inside the lock, so overspend is prevented by design. PLAN §12, however, requires a test that proves it with separate connections and barriers, plus an injected mid-trade write failure. This is deferred to Phase 6 (TRADE-05). The Phase 2 barrier pattern already exists for watchlist adds, so this is cheap to do now. Doing it now means the trade path is proven before chat reuses it.

### F-4 (low) Positions are hard to reach at 1024 x 768
03-UI-REVIEW scored visuals 2/4. Positions starts at y=632 in a 768 px viewport and is reachable only by scrolling the center column. PLAN §2 sets 1024 x 768 as the functional baseline. This is one of the two pending human UAT items. Decide it before Phase 4 adds the treemap and P&L chart to the same column.

### F-5 (low) Cash is added outside the stable sum
`backend/app/portfolio/valuation.py:50`: `cash + math.fsum(...)`. PLAN §8 asks for stable summation of the valuation. Use `math.fsum([cash, *values])`. The difference is negligible at these magnitudes, so this is a one-line consistency fix.

### F-6 (low) A stray agent worktree is left behind
`.claude/worktrees/agent-a3a6e06e86e52e7f6` (branch `worktree-agent-a3a6e06e86e52e7f6`, commit `60a91c5`) is already contained in `finally-gsd`. It shows as untracked in `git status`. Remove it with `git worktree remove` and delete the branch. Also decide whether `.planning/state.json` and `.planning/ui-reviews/` should be committed or ignored.

### F-7 (info) The largest frontend module is getting long
`frontend/lib/watchlist-sync.ts` is 324 lines, and its test is 925. Phases 4-6 will add history polling, trades and chat sync. Split it by concern (selection, mutations, stream application) before adding more, per the "short modules" rule.

### F-8 (info) Open review items not yet acted on
These come from 03-REVIEW-DISPOSITION and are all still `open`:
- IN-01: unused parameters in `tradeOutcomeMessage`
- IN-03: Playwright uses `channel: "chrome"` instead of bundled Chromium
- IN-04: fixed sleeps in negative E2E assertions

Close them or mark them `wontfix` so the disposition list stays meaningful.

### F-9 (info) Deprecation warning on every test
`backend/tests/conftest.py` overrides the `event_loop_policy` fixture. pytest-asyncio 1.5 deprecates this, and it produces 547 warnings that hide real ones. Migrate to the `pytest_asyncio_loop_factories` hook.

## 6. What is solid (keep as is)

- **One write helper.** `run_mutation` does the identity check, the mutation and the stored response in one `BEGIN IMMEDIATE` transaction, and rolls back on any exception. Malformed requests never reach it. Chat should reuse it unchanged.
- **Trade rules.** `apply_trade` (`backend/app/portfolio/trading.py`) runs checks in the PLAN order before any write and captures one immutable quote in memory inside the transaction. It uses exact comparisons, makes no awaits or provider calls in the transaction, inserts the watchlist row for held-but-unwatched buys, and deletes a position only on exact liquidation.
- **One freshness predicate.** `quote_status` in `backend/app/market/freshness.py` is used for REST, SSE and trade capture, on one injectable clock.
- **Defense in depth in the schema.** CHECK constraints for nonnegative cash and positive quantity/avg_cost, `UNIQUE(user_id, request_id, action_id)` on trades.
- **Local-only guard** (`backend/app/api/local_only.py`): Host allow-list and Origin check, compared as text, as pure ASGI so SSE is unaffected.
- **Container.** Non-root user, `.env*` excluded by `.dockerignore`, one worker, graceful shutdown of 3 s, loopback publish.

## 7. Recommended next steps, in order

1. Close Phase 3: do the two human UAT checks, fix F-1 and F-2, and update STATE.md (P-4).
2. Run the live LLM spike (P-2) and write down the outcome.
3. Decide scope cuts for Phases 5-6 (P-1) and amend PLAN.md and the error-code list (P-3) once.
4. Add the trade concurrency and rollback tests now (F-3).
5. Then Phase 4. Split `watchlist-sync.ts` (F-7) before adding history and trades sync.

## 8. Status (2026-12-03)

Done:
- F-1 fixed in quick 261203-vdu.
- F-2 fixed in quick 261203-w05.
- F-3, F-5 and F-9 fixed in quick 261203-w06.
- F-6 stray worktree removed.
- P-1 scope cuts applied to PLAN.md, REQUIREMENTS and ROADMAP in quick 261203-weh: interrupted chat marked failed at startup instead of finalized from outcomes, no cross-tab chat sync (`chat_revision` reserved), snapshots kept indefinitely, no LRU buffer cap.
- P-2 live spike run, see `.planning/research/LLM-SPIKE.md` (passed; `max_tokens` now required).
- P-3 `invalid_quantity` added to PLAN 9.
- P-4 STATE.md updated in 261203-weh.
- F-7 `watchlist-sync.ts` split into store, selection, load and mutations modules behind an 8-line re-export, in quick 261203-wmb (moves only; 379 unit tests and the watchlist E2E specs pass).

Remains for the user:
- The two human UAT checks in `03-VERIFICATION.md` (they include F-4, Positions at 1024 x 768).
- F-8 info items IN-01, IN-03, IN-04 (close or wontfix).
- P-5 not acted on.
- F-6 remainder: commit or ignore `.planning/state.json` and `.planning/ui-reviews/`.
- New follow-ups from this session: MessageLine.tsx alert role, valuation.ts:61 cash outside the stable sum, the StarletteDeprecationWarning decision.
