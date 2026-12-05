# Done checklist (demo scope, 2026-12-04)

The build is finished when there is a working demo. This file records what covers each PLAN 12 item and each requirement left open in `.planning/REQUIREMENTS.md` when GSD stopped. Browser scenarios not marked as covered here are deliberately skipped (PLAN 12, demo scope).

## Verification run (2026-12-04, final commit)

| Command | Result |
|---|---|
| `cd backend && uv run pytest -q && uv run ruff check app tests` | 635 passed; ruff clean |
| `npm --prefix frontend test && npm --prefix frontend run typecheck` | 21 files, 412 passed; types clean |
| `bash test/run-local.sh` | 168 passed, 2 skipped (container-only specs) |
| `E2E_FIXTURE=1 bash test/run-local.sh` | 30 passed |
| `bash test/run-container.sh` | 170 passed (includes restart and resilience) |
| `bash test/container-smoke.sh` | 19 checks ok, SMOKE OK |
| Re-run on `d003c7a`: pytest, ruff, frontend test and typecheck, `run-container.sh`, `container-smoke.sh`, `run-local.sh`, `E2E_FIXTURE=1 run-local.sh` | 635 passed, ruff clean; 412 passed, types clean; 170 passed; SMOKE OK; 168 passed, 2 skipped; 30 passed |
| Live provider check (OpenRouter, Cerebras, `LLM_MOCK=false`) | manual (2026-12-04): analysis answer and a chat buy executed |
| `scripts/start_windows.ps1` / `stop_windows.ps1` | manual (2026-12-04): run twice each, a bought position survived stop and start |

## PLAN 12 backend

| Item | Covered by | Result |
|---|---|---|
| Portfolio: execution, weighted avg cost, P&L, oversell, insufficient cash, loss, sell to zero, no price | test `backend/tests/portfolio/test_trading.py`, `test_valuation.py`, `backend/tests/api/test_trade.py` | pass |
| LLM: structured output parsing, malformed responses, mock rules, execution and errors | test `backend/tests/chat/test_plan.py`, `test_provider.py::test_mock_rules`, `test_service.py` | pass |
| API routes: status codes, shapes, errors | test `backend/tests/api/test_error_contract.py` and the route tests in `backend/tests/api/` | pass |
| Database: init and seed idempotent | test `backend/tests/db/test_core.py` | pass |
| Atomicity: injected failure rolls back everything | test `backend/tests/portfolio/test_trade_atomicity.py::test_failure_at_the_last_trade_write_rolls_back_everything_and_the_retry_fills_once` | pass |
| Atomicity: overlapping buys and sells | test `test_trade_atomicity.py::test_overlapping_buys_cannot_overspend`, `::test_overlapping_sells_cannot_oversell` | pass |
| Atomicity: manual/chat overlap | not tested directly; chat actions call the same `apply_trade` inside `BEGIN IMMEDIATE` | partial |
| Request identity: replay, 409 conflicts, running chat, duplicate adds, rejection replay | test `backend/tests/db/test_mutations.py`, `backend/tests/api/test_watchlist_mutations.py`, `test_trade.py`, `backend/tests/chat/test_journal.py::test_same_id_running_is_409`, `backend/tests/api/test_chat.py::test_same_id_replay` | pass |
| Ticker states (Section 6 table) | test `backend/tests/api/test_trade.py` (`test_held_but_unwatched_buy_relists_the_ticker_last`, `test_untracked_ticker_is_not_tracked`, `test_sell_without_a_position`) | pass |
| Quotes: registration, freshness, outage, invalid times, reconciliation, baselines | test `backend/tests/market/` (freshness, cache, service_reconcile, massive), `backend/tests/api/test_session_baseline.py` | pass |
| Chat: order, interleaving, rejected middle, provider failure, invalid plan, unexpected error, restart marking, outcome text | test `backend/tests/chat/test_service.py`, `test_journal.py::test_mark_interrupted`, `backend/tests/api/test_chat.py::test_interrupted_marked_at_startup` | pass |
| History: startup and first-priced snapshots, null gaps, 24 h filter, ordering, sessions | test `backend/tests/portfolio/test_snapshots.py`, `backend/tests/api/test_portfolio_history.py` | pass |

## PLAN 12 frontend unit

| Item | Covered by | Result |
|---|---|---|
| Portfolio math | test `frontend/lib/valuation.test.ts`, `portfolio-state.test.ts` | pass |
| Price flash direction | test `frontend/lib/flash.test.ts` | pass |
| Treemap layout | test `frontend/lib/treemap.test.ts` | pass |
| Null/stale propagation, session vs tick percent, REST/SSE ordering, bounded buffers | test `valuation.test.ts`, `quote-status.test.ts`, `watchlist-state.test.ts`, `series.test.ts` | pass |

## PLAN 12 browser scenarios

| Item | Covered by | Result |
|---|---|---|
| Fresh start | test `test/tests/fresh-start.spec.ts` | pass |
| Add and remove a ticker | test `test/tests/watchlist-edit.spec.ts`, `watchlist-remove.spec.ts` | pass |
| Buy and sell | test `test/tests/trade.spec.ts`, `trade.fixture.spec.ts`, `trades-panel.spec.ts` | pass |
| Heatmap and P&L chart | test `test/tests/heatmap.spec.ts`, `pnl.spec.ts` | pass |
| AI chat (mock) with inline trade | test `test/tests/chat.spec.ts::buy via chat executes, updates positions and persists across reload` | pass |
| Chat history across reload | test `chat.spec.ts` (same test) | pass |
| SSE resilience | test `test/tests/resilience.spec.ts` (container run) | pass |
| Two tabs | test `test/tests/tab-sync.spec.ts` (watchlist), `positions.spec.ts::a higher state_version alone refetches the portfolio once`; trade history refetch on a newer version is wired but has no browser test | partial |
| Restart detection | test `test/tests/restart.spec.ts` (container run), `restart-notice.spec.ts`, `session-change.spec.ts` | pass |
| Same-ID retry of manual and chat requests | test `watchlist-add.spec.ts`, `trade.fixture.spec.ts`, backend replay tests | pass |
| First-time registration, delayed/stale quotes, outage, startup with holdings | test `test/tests/degraded.fixture.spec.ts`, `positions.fixture.spec.ts` | pass |
| Held-but-unwatched updates, selected-ticker removal, keyboard-only operation, text cues at 1024 x 768 | test `test/tests/held.fixture.spec.ts`, `watchlist-remove.spec.ts`, `keyboard.spec.ts`, `layout.spec.ts` | pass |
| Restart preserves cash, holdings, history; reset gaps | test `restart.spec.ts` (container run), `container-smoke.sh`; P&L reset markers by `frontend/lib/pnl-series.test.ts` | pass |
| Clean Docker smoke | test `test/container-smoke.sh` | pass |

## Requirements left open by GSD

| ID | Covered by | Result |
|---|---|---|
| PLAT-02 | test `restart.spec.ts` (container), `container-smoke.sh`; manual (2026-12-04) position kept across stop/start | pass |
| TRADE-05 | test `test_trade_atomicity.py` overlap tests; manual/chat overlap not tested directly | partial |
| TRADE-06 | test `backend/tests/api/test_portfolio_trades.py`, `test/tests/trades-panel.spec.ts` | pass |
| PORT-03 | test `frontend/lib/treemap.test.ts`, `test/tests/heatmap.spec.ts` | pass |
| PORT-04 | test `frontend/lib/pnl-series.test.ts`, `test/tests/pnl.spec.ts` | pass |
| PORT-05 | test `backend/tests/portfolio/test_snapshots.py` | pass |
| CHAT-01 | test `backend/tests/chat/test_context.py::test_build_messages_shape`; manual (2026-12-04) live analysis | pass |
| CHAT-02 | test `backend/tests/chat/test_service.py::test_sell_then_buy_in_order`, `::test_add_then_buy_untracked` | pass |
| CHAT-03 | test `test_service.py::test_model_claim_ignored`, `chat-state.test.ts` (action lines) | pass |
| CHAT-04 | test `chat.spec.ts` (reload), `test_chat.py::test_interrupted_marked_at_startup` (restart) | pass |
| CHAT-05 | test `test_service.py::test_provider_failure_persisted`, `::test_invalid_plan_executes_nothing` | pass |
| CHAT-06 | test `test_journal.py::test_mark_interrupted`, `test_chat.py::test_interrupted_marked_at_startup` | pass |
| CHAT-07 | test `test_journal.py::test_other_request_while_active_is_409_and_inserts_nothing` | pass |
| CHAT-08 | test `test_provider.py::test_mock_rules`; all browser chat specs run with `LLM_MOCK=true` | pass |
| CHAT-09 | test `chat.spec.ts::starter prompt fills the input without sending` | pass |
| CHAT-10 | manual (2026-12-04) live OpenRouter on Cerebras | pass |
| UI-01 | test `layout.spec.ts` (all eight panels, no placeholders) | pass |
| UI-03 | test `tab-sync.spec.ts` (watchlist), `positions.spec.ts::a higher state_version alone refetches the portfolio once`; trade history refetch wired, untested in a browser | partial |
| UI-06 | test `keyboard.spec.ts::keyboard-only demo path`, `::info messages are status not alert` | pass |
| UI-07 | test `series.test.ts` (1,000 points), `chat-state.test.ts` (50 messages, 4,000 code points), `chat.spec.ts` (counter) | pass |
| DEL-02 | manual (2026-12-04) Windows scripts run twice each; shell scripts `bash -n` only | pass (Windows), written (macOS/Linux) |
| TEST-01 | `uv run pytest` (635) | pass |
| TEST-02 | `npm --prefix frontend test` (412) | pass |
| TEST-03 | `E2E_FIXTURE=1 bash test/run-local.sh` (30); smoke checks the image has no test controls | pass |
| TEST-04 | `bash test/container-smoke.sh` | pass |
