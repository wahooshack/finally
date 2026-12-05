# FinAlly Audit: Plan and Codebase

**Date:** 2026-12-04
**Branch:** `finally-gsd` at `e836f52` (pushed to `fork/finally-gsd`)
**Scope:** `planning/PLAN.md` (the product contract) and the code in `backend/`, `frontend/` and `test/`. This audit is written for finishing the project without GSD. It replaces `.planning/AUDIT.md` (2026-12-03), whose fixes are all applied.
**Method:**
- Read PLAN.md, the remaining roadmap phases (4 to 7), the open requirements and the review dispositions.
- Read the backend app, schema and write helper, and the frontend page, sync and store modules.
- Ran every suite myself, including both browser suites.

## 1. Verdict

What exists is correct and well tested. The market feed, quote freshness, watchlist, trading, valuation, request identity, error contract and local-only guard all match PLAN.md. I found no money-math or data-loss defect.

**What is left:**
- **Backend:** portfolio snapshots and history, the trade history endpoint, the whole AI chat, and startup handling of interrupted chats.
- **Frontend:** the heatmap, P&L chart, trade history and chat panels.
- **Delivery:** the start/stop scripts, a keyboard pass, the rest of the PLAN 12 browser scenarios, and a fixed smoke check.

By requirement count that is 25 of 53 open. By risk, the chat is most of what remains.

The schema already holds every table the remaining work needs, and the shared write helper and trade function are ready to reuse. So none of the remaining work requires reworking what exists.

The main thing to decide is the definition of done, not the code. PLAN 12 lists about 20 browser scenario groups and a long backend test list. Implementing them is now the biggest cost, more than the features themselves.

## 2. Evidence (run 2026-12-04)

| Check | Command | Result |
|---|---|---|
| Backend tests | `cd backend && uv run pytest -q` | 551 passed, 1 warning (C-6) |
| Backend lint | `uv run ruff check app tests` | clean |
| Frontend tests | `npm --prefix frontend test` | 379 passed |
| Frontend types | `npm --prefix frontend run typecheck` | clean |
| Browser, local | `bash test/run-local.sh` | 153 passed, 2 skipped (1.3 min) |
| Browser, fixture | `E2E_FIXTURE=1 bash test/run-local.sh` | 30 passed (42 s) |
| Container smoke | not run (it builds an image; see C-7 before relying on it) | |

Size:
- Backend app: 2,061 lines. Backend tests: 5,085 lines.
- Browser specs: 4,534 lines in 24 files.
- `.planning/`: 3.5 MB in 121 documents. Since 2026-11-29, 136 commits touched `.planning/` and 91 touched app source.

## 3. Where the project stands

| PLAN area | Status | Notes |
|---|---|---|
| Market data, quote lifecycle, feed status, SSE v2 (6) | Done | |
| Schema, seed, WAL, busy timeout (7) | Done | Snapshot and chat tables exist with no writers yet |
| Request identity, `BEGIN IMMEDIATE` helper (7) | Done | `run_mutation` covers one-transaction mutations |
| Watchlist API and UI, sparklines, main chart (8, 10) | Done | |
| Trading, valuation, `GET /api/portfolio` (6, 8) | Done | Human UAT passed 2026-12-04 |
| Header, positions table, trade bar (10) | Done | |
| Snapshot task, `GET /api/portfolio/history`, P&L chart (7, 8, 10) | Not started | |
| `GET /api/portfolio/trades`, trade history panel (8, 10) | Not started | Index `idx_trades_user_executed` already exists |
| Heatmap (10) | Not started | Placeholder panel in `frontend/app/page.tsx` |
| Chat: LLM call, mock, plan validation, journal, execution, `/api/chat`, panel (7, 9, 10) | Not started | `litellm` not yet in `pyproject.toml` |
| Interrupted chat marked failed at startup, active-chat 409 (7, 9) | Not started | |
| Tab sync for trades and watchlist (6, 10) | Mostly done | `feed_status.state_version` already refetches portfolio and watchlist; trades join once the endpoint exists |
| Bounds: main chart buffer, 4,000-character counter (10) | Partly | Sparklines bounded; main chart can exceed 1,000 points (C-9) |
| `scripts/` start/stop (11) | Not started | The directory does not exist |
| Keyboard and 1024 x 768 pass (2) | Partly | Done for existing panels; new panels need it |
| PLAN 12 browser scenarios and clean-container smoke | Partly | About half the scenario groups have specs (see P-1) |

## 4. Plan findings

### P-1 (high) PLAN 12 is now the largest remaining cost
PLAN 12 asks for about 20 browser scenario groups and a long backend list (atomicity, identity, ticker states, quotes, chat, history). Many are already covered by the 24 existing specs and 551 backend tests:
- fresh start, add/remove, buy, sell;
- SSE resilience, two tabs for watchlist, restart detection, held-but-unwatched;
- degraded feed, keyboard trading;
- the full ticker-state table, identity replay, and trade races.

The remaining scenarios are chat, history, heatmap, trade history, restart persistence with chat, and the smoke check.

**Recommendation:** map each PLAN 12 bullet to an existing test or a new one in one checklist (`planning/DONE.md`), and write only the missing ones. Keep the frontend unit tests to the pure logic PLAN 12 names.

### P-2 (high) Chat is the riskiest remaining contract
PLAN 7 and 9 together specify the chat in detail:
- request identity checked first, before any provider call;
- 409 while the same ID is still running, and 409 for a different request while one is active;
- a four-transaction journal;
- history capped at 32,000 characters by dropping whole request pairs;
- strict plan validation before anything executes;
- per-action transactions that reuse the trade and watchlist functions;
- completion text built from real outcomes;
- a persisted provider failure.

The spike settled the provider side (`.planning/research/LLM-SPIKE.md`): the strict `anyOf` schema is accepted, routing goes only to Cerebras, and `max_tokens` is required.

**Recommendation:** build chat as a small backend package, `app/chat/`, in this order:
1. `plan.py`: Pydantic schema and validators.
2. `provider.py`: the LLM call and mock rules. Import LiteLLM lazily.
3. `journal.py`: the four transactions and startup marking.
4. `run.py`: the orchestration.

Build the mock first and test the executor through it. Make one live call at the end. Startup marking and the active-chat 409 belong with the journal, not in a later phase: they are a few lines each, and without them a leftover `running` row blocks chat.

### P-3 (medium) Chat retry after a network error is underspecified
PLAN 10 says: "On a network error, retry once with the same ID." For chat, a same-ID retry while the server is still working returns 409 "chat request still running" (PLAN 7). A provider call can take up to 30 seconds, so a dropped connection followed by an immediate retry will usually get that 409. The UI would then show an error for a request that later succeeds.

**Recommendation:** add one line to PLAN 10. On a chat 409 "still running", keep the pending state and retry the same ID every few seconds until the response is final, or reload `GET /api/chat`. Also give the chat `fetch` no client timeout shorter than the provider deadline.

### P-4 (medium) Process documents and agent rules still assume GSD
- `.claude/CLAUDE.md` ends with "GSD Workflow Enforcement: Before using Edit, Write ... start work through a GSD command".
- `.claude/settings.local.json` runs GSD hooks on session start and after every tool call. One of them requires every subagent to run in a git worktree.
- The root `CLAUDE.md` still says "the market data component has been completed ... The remainder of the platform is still to be developed".
- `.planning/` (ROADMAP, STATE, REQUIREMENTS) will go stale as soon as work continues outside GSD.

**Recommendation:**
- Remove the enforcement section and the GSD hooks.
- Update the root `CLAUDE.md` status line.
- Freeze `.planning/` as history: stop updating it and say so in one line at the top of `STATE.md`.
- Keep `planning/PLAN.md` as the only contract. Track progress in one short checklist, `planning/DONE.md` (P-1).
- Delete `.planning/state.json` and `.planning/ui-reviews/` (untracked GSD runtime output), or add them to `.gitignore`.

### P-5 (low) The LiteLLM pin needs a fresh check on install day
`litellm==1.110.2` was chosen on 2026-11-29 after two compromised PyPI releases in 2026. The spike ran on it without trouble. Before `uv add`, check the LiteLLM security page and PyPI for anything newer, and keep an exact pin. LiteLLM also brings a large dependency tree into the image, so import it only inside the real-provider path. Mock mode and the tests then never load it.

### P-6 (low) Stack versions live in two places
`.claude/CLAUDE.md` repeats exact versions dated 2026-11-29. Keep versions in `pyproject.toml`, `package.json` and the lock files, and keep CLAUDE.md to rules that do not change. (Carried over from the 2026-12-03 audit, P-5.)

## 5. Code findings

The tree has no critical findings. All of the following are open.

### C-1 (warning) A trade response can mask another tab's change
`applyTrade` (`frontend/lib/portfolio-state.ts:50-59`, called from `frontend/lib/portfolio-sync.ts`) patches one position but stamps the full `state_version` from the response.
- **Failure case:** another tab commits between this tab's last load and its trade. A later `feed_status` carrying that version then no longer triggers a refetch.
- **Why it is only a warning:** the refetch after every trade corrects it, so the window is short.
- **Fix:** apply the response only when `body.state_version === state.version + 1`; otherwise skip it and rely on the refetch.
- Source: 03-REVIEW WR-01. Fix this before trade history joins the sync path.

### C-2 (low) Watchlist info messages use `role="alert"`
`frontend/components/MessageLine.tsx` announces info-level text as an alert. This is the same issue that was fixed in the trade panel (`liveRole` in `frontend/lib/trade.ts`). Reuse that helper.

### C-3 (low) The frontend total adds cash outside the stable sum
`frontend/lib/valuation.ts:61` computes `cash + stableSum(rows)`, while the backend does one `math.fsum([cash, ...])`. They differ by 1 ulp in about 12% of random cases. The 2-decimal display hides it. Put cash inside the sum. (03-REVIEW IN-05.)

### C-4 (low) Test timing
`backend/tests/portfolio/test_trade_atomicity.py:80-82` asserts after a fixed 50 ms sleep and swallows exceptions raised in its worker threads (03-REVIEW IN-06). Some browser "nothing was sent" checks also rely on fixed sleeps (03-REVIEW IN-04). Replace them with an event or barrier, and with request counting.

### C-5 (low) Small leftovers
- `tradeOutcomeMessage` has two unused parameters (03-REVIEW IN-01).
- `test/playwright.config.ts` uses `channel: "chrome"` (installed Chrome), not the bundled Chromium (03-REVIEW IN-03). Pick one and say why in the config.

### C-6 (low) One deprecation warning in the backend suite
Starlette warns about the httpx transport in `TestClient`. It is harmless today. Decide when upgrading Starlette or httpx.

### C-7 (warning) The container smoke script has three known defects
`test/container-smoke.sh` still has all three Phase 1 review warnings:
- **Line 60:** `docker history ... | grep -q KEY && fail` can pass when it should fail (SIGPIPE under `pipefail`).
- **Line 68:** `curl | grep -qi '<html'` can fail spuriously. It is the same defect that was already fixed at line 78.
- **Line 18:** the `EXIT` trap is installed before the pre-flight guards. A guard failure therefore deletes an existing `finally-smoke` container and volume that the guard promised not to touch.

PLAN 12 makes this script a completion criterion. Fix it before relying on it.

### C-8 (low) Long sessions and layout
- The main chart series can exceed the 1,000-point buffer in a long session (02-REVIEW WR-03, PLAN 10 bound).
- The 02 UI review also flags:
  - Header Total and Cash, which are now real text; re-check them;
  - the remove X drawn over the sparkline;
  - a clipped last watchlist row at 1024 x 768.

Handle these in the final keyboard and layout pass.

### C-9 (info) Environment
- The `finally` container on port 8000 still runs the 2026-11-30 Phase 1 image. Rebuild before any demo.
- Every git command prints "unable to find all commit-graph files". It is harmless; `git commit-graph write --reachable` rebuilds the file.

## 6. What is solid (keep as is)

- **`run_mutation`** (`backend/app/db/mutations.py`): identity check, mutation and stored response in one `BEGIN IMMEDIATE` transaction, with full rollback on any exception. Manual trades and watchlist changes use it. Chat actions should call the same inner functions inside their own per-action transactions.
- **`apply_trade`** (`backend/app/portfolio/trading.py`):
  - checks run in PLAN order before any write;
  - one quote is captured per fill, with no awaits inside the transaction;
  - comparisons are exact, and a full sell deletes the position only on exact liquidation;
  - a held-but-unwatched buy re-adds the ticker in the same transaction.

  Rollback and race behavior are proven by `test_trade_atomicity.py`.
- **One freshness predicate** on one injectable clock, used by REST, SSE and trades. Snapshots should use it too.
- **Pure valuation** (`backend/app/portfolio/valuation.py`), ready for snapshots and chat context.
- **The schema:** CHECK constraints and unique keys already cover snapshots, the chat journal and operation requests.
- **E2E infrastructure:** a deterministic fixture app (`backend/tests/e2e_support/app.py`) with scripted quotes and clock, kept out of the production image. It also has local, fixture and container runners.
- **The container:** non-root, `.env*` excluded, one worker, 3 s graceful shutdown, loopback publish.

## 7. Recommended route to finish

1. **Housekeeping (P-4, C-9):** remove the GSD enforcement and hooks, update `CLAUDE.md`, freeze `.planning/`, and add `planning/DONE.md` mapping every PLAN 12 item and the open requirements to a test.
2. **Portfolio insight:** snapshot task and history endpoint, then the P&L chart. Then the trades endpoint and trade history panel, then the heatmap. Fix C-1 first.
3. **Chat backend (P-2, P-3, P-5):** plan schema, mock, journal with startup marking and active-chat 409, executor, endpoints. One live call at the end.
4. **Chat panel:** history on load, starter prompts, the character counter, and inline action outcomes.
5. **Delivery:**
   - the start/stop scripts, Windows ones verified by running;
   - smoke script fixes (C-7);
   - the remaining PLAN 12 browser scenarios from `DONE.md`;
   - the keyboard and layout pass (C-2, C-8);
   - a concise README.
6. **Definition of done:** run every suite and the clean-container smoke check, and report what was run, as PLAN 12's completion criteria require.
