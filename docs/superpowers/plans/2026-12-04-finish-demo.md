# Finish FinAlly as a Working Demo: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish FinAlly as a dependable demo: AI chat first, then the portfolio panels, then delivery.

**Architecture:**
- **Backend chat:** a new `backend/app/chat/` package. It reuses `apply_trade`, `add_to_watchlist` and `remove_from_watchlist` inside per-action `BEGIN IMMEDIATE` transactions, journaled in `chat_messages` and `operation_requests`.
- **Snapshots:** a `Snapshots` recorder driven by a 1-second loop in the lifespan.
- **Frontend:** follows the existing module-store pattern (`createStore` + `useStores`), with pure logic in `frontend/lib/*` and unit tests beside it.

**Tech Stack:**
- FastAPI, Python 3.13, `uv`, stdlib `sqlite3`, LiteLLM to OpenRouter;
- Next.js 16 static export, React 19, Tailwind v4, Lightweight Charts 5.3;
- Vitest 5 and Playwright 1.65.

**Spec:** `docs/superpowers/specs/2026-12-04-finish-demo-design.md` (approved 2026-12-04). Behavior contract: `planning/PLAN.md` (sections 6 to 10).

## Global Constraints

- `uv run` / `uv add` only; never `pip` or `python3`.
- No network, LLM or subscription call inside a write transaction. Each write is its own `BEGIN IMMEDIATE` on a fresh `connect(path)` connection, closed in `finally`.
- **LLM call:** `acompletion(model="openrouter/openai/gpt-oss-120b", messages=..., response_format=Plan, reasoning_effort="low", extra_body={"provider": {"order": ["cerebras"], "allow_fallbacks": False, "require_parameters": True}}, max_tokens=4000, timeout=30, num_retries=0)`.
- **LiteLLM loading:** `litellm` is imported only inside the live-provider function. Set `os.environ.setdefault("LITELLM_LOCAL_MODEL_COST_MAP", "True")` before that import.
- **LiteLLM pin:** exact (`==`). Use 1.110.2 unless a newer release is at least a week old with no reported problems.
- **Plan schema:** plain union `Trade | WatchlistAdd | WatchlistRemove`, each with `model_config = ConfigDict(extra="forbid")` and a `Literal` `type`. No `Field(max_length/pattern/...)` and no list length constraints in the schema; bounds live in `validate_plan`.
- **Ticker rule:** uppercase, `^(?=.*[A-Z])[A-Z.]{1,10}$` (reuse `normalize_ticker` from `app/api/fields.py`).
- **Quantity rule:** finite float in `(0, 1e12]`; reject booleans.
- **Chat message:** 1 to 4,000 characters after trimming, counted as Unicode code points. Frontend: `[...text].length`; backend: `len()`.
- **Fixed copy:**
  - Provider or plan failure: `I couldn't process that request. No actions were executed.`
  - Interrupted request: `Interrupted by a server restart.`
  - 409 for a same-ID request still running: `chat request still running`.
  - 409 for another request while one is active: `another chat request is running`.
- **Visual:**
  - submit buttons `#753991`, accent `#ecad0a`, focus/links `#209dd7`;
  - every status word or symbol shown alongside color;
  - no emojis, no exclamation marks, no ellipsis characters in UI copy.
- **Starter prompts:** exactly `How diversified is my portfolio?`, `Buy 1 share of the top mover on my watchlist`, `Add AMD to my watchlist`.
- **Commits:** end every message with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Agent sessions** never read `.env`.

## Review Focus

1. **Counting mismatch:** the frontend counter and the backend disagree on long or multibyte messages (emoji, CJK). Both count code points. Tests: Task 8 (`test_message_limit_counts_code_points`) and Task 9 (`counterState` with an emoji).
2. **Messy LLM output:** lowercase tickers, string quantities, 0 or negative quantities, an 11th action, extra keys. Lowercase tickers are normalized; anything else invalidates the whole plan with no action run. Tests: Task 3.
3. **LLM proposes impossible actions:** selling an unheld ticker, buying an untracked one. Each is recorded as rejected with its real code and the rest still run. Tests: Task 7.
4. **Double send:** a double-click or held Enter sends twice. Exactly one request goes out (Send disabled while pending, one UUID per send). Test: Task 11 E2E `double Enter sends one request`.
5. **Startup snapshots before quotes:** a snapshot taken before quotes arrive is a null point, and the P&L chart with only null or one point renders without error. Tests: Task 12 (`test_startup_snapshot_null_then_first_priced`), Task 15 (`toSeries` with all-null points).

---

## Milestone 0: Housekeeping

### Task 1: Retire GSD and record demo scope

**Files:**
- Modify: `.claude/CLAUDE.md` (delete the section starting `## GSD Workflow Enforcement` through the end of that section)
- Modify: `CLAUDE.md` (replace the sentence "the market data component has been completed ... The remainder of the platform is still to be developed." with: "Work continues outside GSD; progress is tracked in `planning/DONE.md` and the design in `docs/superpowers/specs/2026-12-04-finish-demo-design.md`.")
- Modify: `.planning/STATE.md` (insert as the first line after the frontmatter: `> Frozen 2026-12-04; work continues outside GSD, see planning/DONE.md.`)
- Modify: `.gitignore` (append `/.planning/state.json` and `/.planning/ui-reviews/`)
- Modify: `planning/PLAN.md`:
  - §10 Data flow, after "On a network error, retry once with the same ID ...": add "A chat 409 `chat request still running` keeps the request pending; retry the same ID every 2 seconds until the response is final."
  - §12, after "Completion Criteria": add "Demo scope (2026-12-04): browser scenarios not listed in `planning/DONE.md` as covered are deliberately skipped."
- Modify: `.claude/settings.local.json` (remove every hook whose command references `.claude/hooks/gsd-`). **Ask the user immediately before this edit.**

- [ ] **Step 1:** Make the edits above. Ask the user before touching `settings.local.json`.
- [ ] **Step 2:** Verify: `grep -c "GSD Workflow Enforcement" .claude/CLAUDE.md` prints `0`; `grep -c "gsd-" .claude/settings.local.json` prints `0` (if approved); `git status --short` no longer lists `.planning/state.json`.
- [ ] **Step 3:** Commit: `chore: retire GSD workflow, record demo scope in PLAN`.

### Task 2: Trade response applies only the next version (audit C-1)

**Files:**
- Modify: `frontend/lib/portfolio-state.ts` (`applyTrade`)
- Test: `frontend/lib/portfolio-state.test.ts`

- [ ] **Step 1: Failing tests**, in `describe("applyTrade")`:
  - `it("applies a response exactly one version ahead")`: state version 3, body.state_version 4. The result's version is 4 and positions include the traded ticker.
  - `it("skips a response more than one version ahead")`: state version 3, body.state_version 5. The result is the same object as the input state.
  - `it("skips before the first load")` (exists; keep it).
- [ ] **Step 2:** `npm --prefix frontend test -- portfolio-state` fails on the second case.
- [ ] **Step 3:** In `applyTrade`, return `state` unchanged unless `state.version !== null && body.state_version === state.version + 1`. Update the doc comment: "another tab's change in between leaves the refetch to reconcile".
- [ ] **Step 4:** `npm --prefix frontend test` passes.
- [ ] **Step 5:** Commit: `fix(frontend): apply a trade response only when it is the next version`.

---

## Milestone 1: Chat backend (`backend/app/chat/`)

### Task 3: Plan schema and validation

**Files:**
- Create: `backend/app/chat/__init__.py` (empty docstring)
- Create: `backend/app/chat/plan.py`
- Test: `backend/tests/chat/__init__.py`, `backend/tests/chat/test_plan.py`

**Interfaces:**
- Produces:
  - `class Trade(BaseModel)`: `type: Literal["trade"]`, `ticker: str`, `side: Literal["buy","sell"]`, `quantity: float`.
  - `class WatchlistAdd(BaseModel)`: `type: Literal["watchlist_add"]`, `ticker: str`.
  - `class WatchlistRemove(BaseModel)`: `type: Literal["watchlist_remove"]`, `ticker: str`.
  - `Action = Trade | WatchlistAdd | WatchlistRemove`.
  - `class Plan(BaseModel)`: `message: str`, `actions: list[Action]`. All models use `extra="forbid"`.
  - `class InvalidPlan(Exception)`.
  - `def parse_plan(raw: str) -> Plan`: runs `Plan.model_validate_json(raw, strict=True)` and then the bounds, and returns a plan with uppercased tickers. It raises `InvalidPlan` on any failure, including a pydantic `ValidationError`. Bounds: at most 10 actions; `normalize_ticker` on every ticker; quantity finite in (0, 1e12]; message at most 4,000 code points.

- [ ] **Step 1: Failing tests** (`test_plan.py`):
  - `test_valid_plan_round_trip`: the four-action PLAN 9 example parses, and `[a.type for a in plan.actions] == ["trade","watchlist_add","trade","watchlist_remove"]`.
  - `test_lowercase_ticker_normalized`: `{"message":"m","actions":[{"type":"watchlist_add","ticker":"msft"}]}` gives the ticker `"MSFT"`.
  - `test_invalid_plans_raise` (parametrized; each case raises `InvalidPlan`):
    - quantity `"1"` (string);
    - quantity `0`;
    - quantity `-1`;
    - quantity `true`;
    - quantity `1e13`;
    - ticker `"..."`;
    - 11 actions;
    - an extra key `"note"` on an action;
    - an unknown `type`;
    - a missing `actions`;
    - a message of 4,001 characters;
    - non-JSON text.
  - `test_schema_is_anyof`: `"oneOf" not in json.dumps(Plan.model_json_schema())` and `"anyOf" in` it.
- [ ] **Step 2:** `cd backend && uv run pytest tests/chat/test_plan.py -q` fails (module missing).
- [ ] **Step 3:** Implement `plan.py` per Interfaces.
- [ ] **Step 4:** The tests pass.
- [ ] **Step 5:** Commit: `feat(chat): structured plan schema and validation`.

### Task 4: Provider: mock rules and the live call

**Files:**
- Create: `backend/app/chat/provider.py`
- Modify: `backend/pyproject.toml` via `uv add "litellm==<pinned>"` (check PyPI and the LiteLLM security page first; record the chosen version in the commit message)
- Test: `backend/tests/chat/test_provider.py`

**Interfaces:**
- Produces: `async def propose(messages: list[dict], held: frozenset[str]) -> str`.
  - It returns raw JSON text.
  - With `LLM_MOCK` (read with `os.environ.get("LLM_MOCK","").lower() == "true"` at call time), it applies the PLAN 9 mock rules to `messages[-1]["content"]`:
    - `buy` takes precedence over `sell`;
    - sell only when `"AAPL" in held`;
    - messages: `Mock: buying 1 AAPL.`, `Mock: selling 1 AAPL.`, `Mock: no AAPL position to sell.`, `Mock response.`
  - Otherwise it calls `acompletion` exactly as in Global Constraints and returns `response.choices[0].message.content`.
  - Exceptions propagate; the caller handles them.

- [ ] **Step 1: Failing tests:**
  - `test_mock_rules` (parametrized over `(message, held, expected_json)`):
    - `"Please BUY something"`, `{}` gives a buy 1 AAPL action;
    - `"buy and sell"`, `{"AAPL"}` gives the buy;
    - `"sell"`, `{"AAPL"}` gives a sell 1 AAPL action;
    - `"sell"`, `{}` gives `Mock: no AAPL position to sell.` with `[]`;
    - `"hello"` gives `Mock response.` with `[]`.

    Use `monkeypatch.setenv("LLM_MOCK","true")`. Each output passes `parse_plan`.
  - `test_live_call_arguments`: with `LLM_MOCK=false`, monkeypatch `litellm.acompletion` with an async fake that records kwargs and returns an object whose `.choices[0].message.content == '{"message":"x","actions":[]}'`. Assert:
    - `kwargs["model"] == "openrouter/openai/gpt-oss-120b"`;
    - `kwargs["max_tokens"] == 4000`, `kwargs["timeout"] == 30`, `kwargs["num_retries"] == 0`;
    - `kwargs["extra_body"]["provider"] == {"order": ["cerebras"], "allow_fallbacks": False, "require_parameters": True}`;
    - `kwargs["response_format"] is Plan`.
  - `test_live_call_error_propagates`: the fake raises `TimeoutError`, and `propose` raises `TimeoutError`.
- [ ] **Step 2:** Run; it fails.
- [ ] **Step 3:** `uv add "litellm==<pinned>"`, then implement `provider.py`.
- [ ] **Step 4:** `uv run pytest tests/chat -q` passes. `uv run python -c "import app.chat.provider"` must not import litellm: assert `"litellm" not in sys.modules` in `test_import_is_lazy`.
- [ ] **Step 5:** Commit: `feat(chat): mock and live provider (litellm==<version>)`.

### Task 5: Prompt context and history cap

**Files:**
- Create: `backend/app/chat/context.py`
- Test: `backend/tests/chat/test_context.py`

**Interfaces:**
- Consumes: `read_portfolio`, `read_watchlist` (`app/db/core.py`), `value_portfolio` (`app/portfolio/valuation.py`), `quote_fields` (`app/market/quotes.py`), `MarketData.snapshot()`.
- Produces:
  - `SYSTEM_PROMPT: str`: PLAN 9 "System Prompt Guidance" as plain prose. It names "FinAlly, an AI trading assistant", says to respond only with the JSON plan, and says execution is proposed until backend results confirm it.
  - `HISTORY_LIMIT_CHARS = 32000`.
  - `def history_messages(rows: list[dict]) -> list[dict]`. `rows` are prior `chat_messages` dicts in ascending sequence, as from `read_messages` (Task 6), excluding the current request. Behavior:
    - Take the last 20.
    - Render each as `{"role", "content"}`. An assistant message's content is its content plus, when it has actions, `"\nRecorded outcomes: " + json.dumps(actions)`.
    - Drop whole request pairs from the oldest end until the total content length is at most 32,000.
    - A pair is all rows sharing a `request_id`.
  - `def build_messages(db_path: Path, market: MarketData, prior: list[dict], user_message: str) -> tuple[list[dict], frozenset[str]]`. It returns `[system, *history, user]` and the held tickers.
    - The system message is `SYSTEM_PROMPT + "\n\nPortfolio: " + json.dumps(value_portfolio(...)) + "\nWatchlist: " + json.dumps([{ticker, price, status}])`.

- [ ] **Step 1: Failing tests:**
  - `test_history_keeps_last_20`: 30 rows gives 20 entries.
  - `test_history_cap_drops_oldest_pairs`: three pairs of 15,000 characters each leave the last two pairs' contents, never a lone assistant message.
  - `test_assistant_outcomes_included`: an assistant row with actions `[{"action_id":"a0","status":"rejected",...}]` has `"rejected"` in its content.
  - `test_build_messages_shape`: with an app DB seeded via `init_db` and a cache holding AAPL 100.0, it returns `messages[0]["role"]=="system"` containing `"FinAlly"` and `"AAPL"`, `messages[-1]=={"role":"user","content":"hi"}`, and `held==frozenset()`.
- [ ] **Step 2:** Run; it fails.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** The tests pass.
- [ ] **Step 5:** Commit: `feat(chat): prompt context with bounded history`.

### Task 6: Journal: the four writes, startup marking and reads

**Files:**
- Create: `backend/app/chat/journal.py`
- Test: `backend/tests/chat/test_journal.py`

**Interfaces:**
- Consumes: `connect`, `payload_hash` (`app/db/mutations.py`), `iso_from_ms`.
- Produces (all synchronous; each opens its own connection):
  - `OPERATION = "POST /api/chat"`.
  - `@dataclass(frozen=True) class Opened: request_id: str`.
  - `@dataclass(frozen=True) class Replied: status: int; body: dict` (replay or 409).
  - `def open_request(path, request_id: str, message: str, now_ms: int) -> Opened | Replied`, in one `BEGIN IMMEDIATE`:
    1. Look up the identity row. A different hash gives `Replied(409, {"detail":"request id reused with a different request"})`. A same hash with a null response gives `Replied(409, {"detail":"chat request still running"})`. A same hash with a response gives `Replied(status, body)`.
    2. Any other `operation_requests` row with `operation=OPERATION AND response_status IS NULL` gives `Replied(409, {"detail":"another chat request is running"})`, with no insert.
    3. Otherwise insert the operation row (null response), the user message (`sequence = max+1`, status/actions null) and the assistant message (`sequence = max+2`, content `""`, status `running`, actions `"[]"`), and return `Opened`.
  - `def write_plan(path, request_id: str, actions: list[dict]) -> None`. It sets the assistant `actions` to the given list. Each entry is `{action_id, type, ticker, [side, quantity], status:"pending", result:None, error:None}`.
  - `def run_action(path, request_id: str, action_id: str, mutate: Callable[[sqlite3.Connection], dict]) -> dict`. In one `BEGIN IMMEDIATE` it calls `mutate(con)`, which returns the action's update `{status, result, error}`, merges that into the matching entry of the assistant `actions` JSON, commits, and returns the merged entry. An exception rolls back and propagates.
  - `def fail_remaining(path, request_id: str, action_id: str) -> None`: marks `action_id` as `rejected` with `{"code":"internal_error","detail":"unexpected error; remaining actions skipped"}` and every later `pending` as `skipped`.
  - `def finalize(path, request_id: str, content: str, status: str, response: dict) -> None`: sets assistant content and status, and stores `response_status=200, response_body=json.dumps(response)`.
  - `def mark_interrupted(path) -> int`. For each assistant row with status `running`: pending actions become `skipped`, content becomes `Interrupted by a server restart.`, and status becomes `failed`. It stores the response `{"request_id", "status":"failed", "message": content, "actions": actions}` with status 200, and returns the count.
  - `def read_messages(path, limit: int = 50) -> list[dict]`: the latest `limit` messages by sequence, ascending. Each is `{id, sequence, request_id, role, content, status, actions (parsed or None), created_at}`.

- [ ] **Step 1: Failing tests** (use `init_db` on `tmp_path/"f.db"`):
  - `test_open_inserts_three_rows`: operation row with null response; user and assistant messages at sequences 1 and 2; assistant `running`.
  - `test_same_id_running_is_409`.
  - `test_other_request_while_active_is_409_and_inserts_nothing` (row counts unchanged).
  - `test_replay_after_finalize_returns_stored_body`.
  - `test_conflicting_payload_is_409`.
  - `test_run_action_records_and_rolls_back`: a `mutate` that inserts a trade row then raises leaves no trade and the action still `pending`.
  - `test_fail_remaining`: a0 rejected with `internal_error`, a1 and a2 `skipped`.
  - `test_mark_interrupted`:
    - Setup: a request with a0 `executed` and a1 `pending`.
    - Assert: status `failed`, a0 still `executed`, a1 `skipped`, the content fixed copy, and a stored response.
    - Assert: a same-ID `open_request` returns `Replied(200, ...)`, and a new ID opens.
  - `test_read_messages_latest_50_ascending`: 60 messages give sequences 11 to 60.
- [ ] **Step 2:** Run; it fails.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** The tests pass.
- [ ] **Step 5:** Commit: `feat(chat): request journal, startup marking and history read`.

### Task 7: Summary and orchestration

**Files:**
- Create: `backend/app/chat/summary.py`, `backend/app/chat/service.py`
- Test: `backend/tests/chat/test_service.py`, `backend/tests/chat/test_summary.py`

**Interfaces:**
- Consumes: Tasks 3 to 6; `apply_trade`, `Rejected`, `Executed` (`app/portfolio/trading.py`); `add_to_watchlist`, `remove_from_watchlist` (`app/db/mutations.py`); `MarketData.capture_quote/now/nudge`; `formatUsd`-equivalent `f"${price:,.2f}"`.
- Produces:
  - `FAILED_TEXT = "I couldn't process that request. No actions were executed."`
  - `def action_sentence(action: dict) -> str`:
    - executed buy: `Bought {q} {T} at ${price}.`
    - executed sell: `Sold {q} {T} at ${price}.`
    - watchlist add: `Added {T} to the watchlist.` (`unchanged` gives `{T} was already on the watchlist.`)
    - watchlist remove: `Removed {T} from the watchlist.`
    - rejected: `{Verb} {T} rejected: {detail}`, where Verb is Buy, Sell, Add or Remove.
    - skipped: `{Verb} {T} skipped.`

    `q` uses up to 8 decimals with trailing zeros stripped.
  - `def completion_text(model_message: str, actions: list[dict]) -> str`: the model message when `actions == []`, else the sentences joined by spaces.
  - `def final_status(actions: list[dict]) -> str`: `completed` when every action is executed (or there are none); `failed` when none executed; else `partial`.
  - `async def run_chat(db_path: Path, market: MarketData, request_id: str, message: str) -> tuple[int, dict]`. Order:
    1. `open_request` (via `to_thread`). A `Replied` result returns as is.
    2. `read_messages(limit=21)` minus this request.
    3. `build_messages`.
    4. `propose`.
    5. `parse_plan`. Any exception from steps 2 to 5 is logged, then `finalize` with `FAILED_TEXT`, status `failed`, actions `[]`.
    6. `write_plan` with action ids `a{i}`.
    7. For each action, `run_action` with a mutate:
       - trade: `apply_trade(con, market.capture_quote(t), t, side, q, request_id, action_id)`. `Executed` gives result `{trade_id, price, state_version}`; `Rejected` gives error `{code, detail}`.
       - add: `add_to_watchlist(con, t, now_ms)` gives result `{status, state_version}`.
       - remove: `None` from `remove_from_watchlist` gives error `{"code":"watchlist_not_found","detail":f"{t} is not on the watchlist."}`; otherwise result `{status:"removed", state_version}`.

       An exception calls `fail_remaining` and stops.
    8. `finalize` with `completion_text`, `final_status` and response `{request_id, status, message, actions}`.
    9. `market.nudge()`. Return `(200, response)`.

- [ ] **Step 1: Failing tests.** `test_summary.py` covers each sentence form and `final_status` for `[]`, all executed, mixed, and all rejected.

  `test_service.py` uses `make_app`-style wiring: `MarketData` over a `PriceCache(ManualClock())` with `PublishOnceSource` quotes at 100.0. It patches `app.chat.service.propose` with an async fake returning fixed JSON. Cases:
  - `test_sell_then_buy_in_order`: hold 2 AAPL. Plan: sell 2 AAPL, buy 1 MSFT. Both are executed and `trades` rows are in order.
  - `test_add_then_buy_untracked`: plan `watchlist_add AMD`, `buy 1 AMD`. AMD has no quote, so a0 is executed and a1 rejected with `quote_unavailable`; status `partial`.
  - `test_rejected_middle_then_success`: buy 1e9 AAPL (`insufficient_cash`), then buy 1 AAPL (executed).
  - `test_impossible_actions_recorded` (Review Focus 3): sell 1 TSLA unheld gives `insufficient_shares`; buy 1 ZZZZ gives `not_tracked`; status `failed`; the message contains both details.
  - `test_unexpected_error_skips_rest`: the second action's mutate raises (monkeypatch `apply_trade` to raise on its second call). a0 is executed and committed, a1 is `internal_error`, a2 is `skipped`.
  - `test_provider_failure_persisted`: the fake raises `TimeoutError`. The response is `{status:"failed", message: FAILED_TEXT, actions: []}`, the assistant row is `failed`, and a replay returns the same.
  - `test_model_claim_ignored`: model message `"Bought 1000 AAPL!"` with a rejected buy. The response message does not contain `"Bought 1000"` and does contain `"rejected"`.
  - `test_replay_runs_nothing`: a second `run_chat` with the same ID and message returns an identical body, and the trade count is unchanged.
- [ ] **Step 2:** Run; it fails.
- [ ] **Step 3:** Implement `summary.py`, then `service.py`.
- [ ] **Step 4:** `uv run pytest tests/chat -q` passes.
- [ ] **Step 5:** Commit: `feat(chat): plan execution with outcome-based completion text`.

### Task 8: Chat routes and startup wiring

**Files:**
- Create: `backend/app/api/chat.py`
- Modify: `backend/app/main.py` (include the router before `create_not_found_router()`; in the lifespan, after `init_db`, run `await asyncio.to_thread(mark_interrupted, path)`)
- Test: `backend/tests/api/test_chat.py`

**Interfaces:**
- Consumes: `run_chat`, `read_messages`, `read_stream_state`.
- Produces:
  - `create_chat_router(market: MarketData, db_path: Path) -> APIRouter`.
  - `POST /api/chat`:
    - Body: `class ChatRequest(BaseModel)` with `extra="forbid"`, `request_id: UUID`, and `message: str` plus an `AfterValidator` that trims and requires 1 to 4,000 code points (otherwise 422 via the existing handlers).
    - The route runs `task = asyncio.create_task(run_chat(...))`, adds it to module-level `_running: set[asyncio.Task]` with a `discard` done-callback, and returns `JSONResponse(body, status)` from `await asyncio.shield(task)`.
  - `GET /api/chat`: `{"chat_revision": read_stream_state(db)["chat_revision"], "messages": read_messages(db)}`.

- [ ] **Step 1: Failing tests** (`LLM_MOCK=true` via monkeypatch):
  - `test_post_buy_executes`: `"buy"` gives 200, status `completed`, `actions[0]["status"]=="executed"`, and `actions[0]["result"]["trade_id"]` exists.
  - `test_get_returns_both_messages`: after one post, two messages with roles user and assistant; the assistant `actions` is a list.
  - `test_blank_message_422`: `"   "` gives 422 with a string `detail`.
  - `test_message_limit_counts_code_points` (Review Focus 1): 4,000 emoji gives 200; 4,001 gives 422.
  - `test_extra_field_422`.
  - `test_same_id_replay`: two posts with the same body give equal JSON and one trade.
  - `test_interrupted_marked_at_startup`: insert a `running` request via `open_request`, then start the app. GET shows that assistant `failed` with the fixed copy, and a new post works.
- [ ] **Step 2:** Run; it fails.
- [ ] **Step 3:** Implement and wire it up.
- [ ] **Step 4:** Run `uv run pytest -q` (whole suite) and `uv run ruff check app tests`. Both pass.
- [ ] **Step 5:** Commit: `feat(api): chat routes and interrupted-request marking at startup`.

---

## Milestone 2: Chat panel

### Task 9: Chat types and pure logic

**Files:**
- Modify: `frontend/lib/types.ts`
- Create: `frontend/lib/chat-state.ts`
- Test: `frontend/lib/chat-state.test.ts`

**Interfaces:**
- Produces (`types.ts`):
  - `ChatActionStatus = "pending"|"executed"|"rejected"|"skipped"`.
  - `interface ChatAction { action_id; type: "trade"|"watchlist_add"|"watchlist_remove"; ticker; side?: TradeSide; quantity?: number; status: ChatActionStatus; result: Record<string, unknown> | null; error: {code: string; detail: string} | null }`.
  - `interface ChatMessage { id; sequence; request_id; role: "user"|"assistant"; content; status: "running"|"completed"|"partial"|"failed"|null; actions: ChatAction[]|null; created_at }`.
  - `interface ChatResponse { request_id; status; message; actions: ChatAction[] }`.
  - `interface ChatHistory { chat_revision: number; messages: ChatMessage[] }`.
- Produces (`chat-state.ts`):
  - `MAX_CHARS = 4000`.
  - `STARTER_PROMPTS` (the three exact strings).
  - `counterState(text: string): { count: number; over: boolean; empty: boolean }`, counting code points of the trimmed text for `empty` and of the raw text for `count`.
  - `actionLine(a: ChatAction): string`:
    - `Executed: Bought 1 AAPL at $190.50`, `Executed: Added AMD to the watchlist`, `Executed: Removed NFLX from the watchlist`;
    - `Rejected: {error.detail}`;
    - `Skipped: {Verb} {ticker}`;
    - `Pending: {Verb} {ticker}`.
  - `nextStep(outcome: {kind:"response"; status: number; detail?: string} | {kind:"network"}): "done"|"wait"|"error"`. A 409 with detail `chat request still running` gives `wait`; any other 409 or a network outcome gives `error`; 200 gives `done`.
  - `bound(messages: ChatMessage[]): ChatMessage[]` keeps the last 50.
  - `isRunning(messages): boolean`: the last assistant message has status `running`.

- [ ] **Step 1: Failing tests:**
  - `counterState("😀".repeat(4000)).over === false`;
  - `counterState("😀".repeat(4001)).over === true`;
  - `counterState("  ").empty === true`;
  - each `actionLine` form;
  - `nextStep` for 200, 409 running, 409 other, and network;
  - `bound` with 60 messages keeps sequences 11 to 60;
  - `isRunning`.
- [ ] **Step 2:** `npm --prefix frontend test -- chat-state` fails.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** It passes.
- [ ] **Step 5:** Commit: `feat(frontend): chat types and pure chat logic`.

### Task 10: Chat store and send/poll flow

**Files:**
- Create: `frontend/lib/chat-sync.ts`

**Interfaces:**
- Consumes: `createStore`, `withOneRetry` semantics (one ID per send; network retried once), `nextStep`, `bound`, `isRunning`, `refetchPortfolio`, `refetch` (watchlist). Task 14 adds the trades refetch to this module.
- Produces:
  - `chatStore: Store<{ messages: ChatMessage[] | null; pending: boolean; error: string | null; draft: string }>`.
  - `startChat(): () => void`. It GETs `/api/chat` and, while `isRunning`, polls GET every 2000 ms until it is not.
  - `setDraft(text: string)`.
  - `async sendChat(): Promise<void>`. It does nothing when pending, empty or over the limit. Otherwise it sets `pending`, generates one UUID, and POSTs `{request_id, message: draft}`. On a network error it retries once with the same ID; on `wait` it retries the same ID every 2000 ms. On `done` it reloads history via GET, clears the draft, and refetches portfolio and watchlist when `actions.length > 0`. On `error` it sets `error` to the response `detail`, or `Could not reach the server. Try again.` for a network failure.

- [ ] **Step 1:** Implement (covered by the Task 11 E2E; the pure decisions are already tested in Task 9).
- [ ] **Step 2:** `npm --prefix frontend run typecheck` is clean.
- [ ] **Step 3:** Commit: `feat(frontend): chat store with same-ID retry and running poll`.

### Task 11: Chat panel component and layout

**Files:**
- Create: `frontend/components/ChatPanel.tsx`, `frontend/components/ChatMessageItem.tsx`
- Modify: `frontend/app/page.tsx` (replace the `AI Chat` placeholder)
- Test: `test/tests/chat.spec.ts`

**Layout decisions:**
- **Full width (1440 and up):** a 320px column, as now.
- **Below 1440:** the 40px rail shows a button labeled `Open chat` (`aria-expanded`, `aria-controls="chat-drawer"`). It opens the panel as `fixed right-2 top-12 bottom-2 w-[320px] z-30`. The button toggles to `Close chat`. Escape closes the panel and focuses the rail button.
- **Message list:** `role="log"`, `aria-live="polite"`, scrolled to the bottom on new messages.
- **Rows:** user messages are right-aligned. Assistant messages show their content and then one line per action from `actionLine`, colored by status (executed `text-up`, rejected `text-down`, skipped and pending `text-muted`), with the word always present.
- **Running message:** shows `Thinking` with Send disabled.
- **Empty conversation:** three starter buttons that call `setDraft` and focus the textarea.
- **Input:**
  - a `<textarea aria-label="Message">`;
  - a counter `n / 4000` (`aria-live="polite"` only when over the limit: `Message is over 4000 characters`);
  - Send (purple, `aria-label="Send message"`), disabled while `pending || empty || over`;
  - Enter sends, Shift+Enter adds a newline;
  - the error line uses `role="alert"`.

- [ ] **Step 1: Failing E2E** (`chat.spec.ts`, local runner with `LLM_MOCK=true`), at viewport 1440 x 900 unless noted:
  - `starter prompt fills without sending`: click `How diversified is my portfolio?`. The textarea has that value and no POST `/api/chat` was sent (count requests via `page.on("request")`).
  - `buy via chat executes and persists`:
    - Type `buy`, press Enter.
    - The log shows `Executed: Bought 1 AAPL at $`.
    - The positions table has an AAPL row.
    - After a reload, the same action line is visible.
  - `double Enter sends one request` (Review Focus 4): type `hello`, press Enter twice quickly; exactly one POST.
  - `compact layout opens and closes chat`:
    - At 1024 x 768, click `Open chat`; the textarea is visible.
    - Press Escape; the textarea is hidden and `Open chat` is focused.
- [ ] **Step 2:** `bash test/run-local.sh chat.spec.ts` fails.
- [ ] **Step 3:** Implement the components and page wiring.
- [ ] **Step 4:** `bash test/run-local.sh chat.spec.ts layout.spec.ts` passes. Update `layout.spec.ts` if it asserted the chat placeholder.
- [ ] **Step 5:** Commit: `feat(frontend): AI chat panel with starter prompts and inline outcomes`.

### Task 11b: Live provider check (manual)

- [ ] **Step 1:** Ask the user to run, from the repo root: `! cd backend && uv run --env-file ../.env uvicorn app.main:app --port 8020`, with `LLM_MOCK=false` in their `.env`. Then, from a second terminal: `! curl -s -X POST http://localhost:8020/api/chat -H "Content-Type: application/json" -d "{\"request_id\":\"$(uuidgen 2>/dev/null || powershell -c [guid]::NewGuid())\",\"message\":\"Add AMD to my watchlist and buy 1 AAPL\"}"`.
- [ ] **Step 2:** Pass when the response has `status` `completed` or `partial`, at least one action `executed`, and no `failed` with `actions: []`. Record the outcome in `planning/DONE.md` (Task 20).

---

## Milestone 3: Portfolio panels

### Task 12: Snapshot recorder

**Files:**
- Create: `backend/app/portfolio/snapshots.py`
- Modify: `backend/app/main.py` (create `Snapshots(path, market)` after `market.start()`; start `asyncio.create_task(snapshots.run())`; cancel and await it in `finally` before `market.stop()`)
- Test: `backend/tests/portfolio/test_snapshots.py`

**Interfaces:**
- Produces:
  - `INTERVAL_S = 30`.
  - `class Snapshots`:
    - `__init__(self, db_path: Path, market: MarketData)`.
    - `record(self) -> dict`: in one read transaction, read `state_version`, cash and positions. Take one `market.snapshot()`, value with `value_portfolio`, and insert a `portfolio_snapshots` row: uuid `id`, `session_id`, `market_mode`, `state_version`, `total_value` (nullable), `valuation_status`, and `recorded_at=iso_ms(snap.now)`. Return the row dict.
    - `tick(self) -> bool`. It records when this is the first call, when `now >= next_due` (then `next_due = now + 30`), or on the first `fresh` valuation this session. A fresh first record counts as that first fresh one. Returns whether it recorded.
    - `async run(self) -> None`: loops `await asyncio.to_thread(self.tick)` and `await asyncio.sleep(1)`.

- [ ] **Step 1: Failing tests** (ManualClock; a source you can make publish on demand):
  - `test_startup_snapshot_null_then_first_priced` (Review Focus 5):
    - Hold 1 AAPL with no quote. The first `tick()` records `total_value None`, `valuation_status "unavailable"`.
    - Publish AAPL 100. The next `tick()` records `fresh` with `total_value == cash + 100`. A third `tick()` records nothing.
  - `test_every_30_seconds`: advance 29 s and get no record; advance 1 s and get one.
  - `test_first_priced_once_per_session`: after the first fresh record, a stale then fresh transition gives no extra record.
  - `test_cash_only_startup_is_fresh`: no positions; the first record is fresh with the total equal to cash.
- [ ] **Step 2:** Run; it fails.
- [ ] **Step 3:** Implement and wire into the lifespan.
- [ ] **Step 4:** `uv run pytest -q` passes.
- [ ] **Step 5:** Commit: `feat(portfolio): snapshot recorder at startup, every 30 s and first fully priced`.

### Task 13: History and trades endpoints

**Files:**
- Modify: `backend/app/api/portfolio.py`
- Modify: `backend/app/db/core.py` (add `read_history(path, cutoff_iso: str) -> list[dict]` and `read_trades(path, limit: int = 50) -> tuple[int, list[dict]]`)
- Test: `backend/tests/api/test_portfolio_history.py`, `backend/tests/api/test_portfolio_trades.py`

**Interfaces:**
- Produces:
  - `GET /api/portfolio/history` returns `{"metric":"total_value","currency":"USD","initial_balance":10000.0,"points":[{id, recorded_at, session_id, market_mode, state_version, total_value, valuation_status}]}`. It includes points with `recorded_at >= iso_ms(market.now() - 86400)`, ordered by `(recorded_at, id)`.
  - `GET /api/portfolio/trades` returns `{state_version, trades}`: the latest 50 by `(executed_at DESC, id DESC)`. Each trade has `id, ticker, side, quantity, price, total, executed_at, quoted_at, fetched_at`, with `total` computed with the same formula as `_fill` in `trading.py`.
- Register both routes **before** any parameterized portfolio route.

- [ ] **Step 1: Failing tests:**
  - `test_history_shape_and_24h_cutoff`: insert points at now-25h, now-1h and now with nulls. The response has only the last two, in order, and nulls stay null.
  - `test_history_tie_order_by_id`: two points with the same `recorded_at` sort by id.
  - `test_trades_empty_then_newest_first`: no trades gives `[]`. Buy then sell gives `[sell, buy]` with `total == quantity * price`. 55 trades give 50.
  - `test_trades_include_chat_trades`: after a mock chat buy, the trade appears.
- [ ] **Step 2:** Run; it fails.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** The suite passes and ruff is clean.
- [ ] **Step 5:** Commit: `feat(api): portfolio history and trade history endpoints`.

### Task 14: Trade history panel

**Files:**
- Create: `frontend/lib/trades-sync.ts`, `frontend/components/TradesPanel.tsx`
- Modify: `frontend/lib/types.ts` (`TradeRow`, `TradesResponse`), `frontend/app/page.tsx`, `frontend/lib/portfolio-sync.ts` (call `refetchTrades()` after a trade), `frontend/lib/stream-client.ts` (call `onTradesVersion(feed.state_version)` and `refetchTrades()` on restart), `frontend/lib/chat-sync.ts` (refetch trades after actions)
- Test: `test/tests/trades-panel.spec.ts`

**Interfaces:**
- Produces:
  - `tradesStore: Store<{ trades: TradeRow[] | null; version: number | null }>`. Ignore a response with a version lower than the applied one (reuse `shouldRefetch` semantics).
  - `startTrades(): () => void`, `refetchTrades(): Promise<void>`, `onTradesVersion(seen: number): void`.
- **Panel:**
  - a table with columns Time (local `HH:MM:SS`), Ticker, Side (`Buy`/`Sell` words), Qty (`formatQuantity`), Price (`formatPrice`), Total (`formatUsd`);
  - sticky header in the positions-table style;
  - placeholder `No trades yet` centered as in PositionsPanel's `LINE`.

- [ ] **Step 1: Failing E2E:**
  - `placeholder before first trade`;
  - `buy then sell list newest first`: rows read `Sell` then `Buy` for AAPL.
- [ ] **Step 2:** Run; it fails.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `bash test/run-local.sh trades-panel.spec.ts chat.spec.ts trade.spec.ts` passes.
- [ ] **Step 5:** Commit: `feat(frontend): trade history panel`.

### Task 15: P&L chart

**Files:**
- Create: `frontend/lib/pnl-series.ts`, `frontend/lib/pnl-series.test.ts`, `frontend/lib/history-sync.ts`, `frontend/components/PnlPanel.tsx`
- Modify: `frontend/lib/types.ts` (`HistoryPoint`, `HistoryResponse`), `frontend/app/page.tsx`, `frontend/lib/stream-client.ts` (refetch history on session change)
- Test: `test/tests/pnl.spec.ts`

**Interfaces:**
- Produces:
  - `toSeries(points: HistoryPoint[]): { data: ({time: UTCTimestamp; value: number} | {time: UTCTimestamp})[]; markers: {time: UTCTimestamp; text: "Simulator reset"}[] }`:
    - time is the floor of seconds;
    - a null `total_value` gives `{time}`;
    - at a `session_id` or `market_mode` change, a whitespace `{time: prevTime + 1}` is inserted and a marker is placed on the first real point of the new session;
    - same-second points keep the last;
    - output is strictly ascending.
  - `historyStore`, `startHistory()` (GET now and every 30,000 ms), `refetchHistory()`.
- **Panel:**
  - Lightweight Charts `LineSeries` in blue `#209dd7`;
  - `createPriceLine({price: 10000, lineStyle: LineStyle.Dashed, title: "Start $10,000", axisLabelVisible: true})`;
  - `createSeriesMarkers` for resets;
  - title bar `Profit {formatSignedUsd(last - 10000)}`, or `Profit --` when the last point is null;
  - placeholder `Collecting history` when there are no non-null points;
  - theme from `chart-theme.ts`.

- [ ] **Step 1: Failing unit tests:**
  - all-null points give whitespace-only data and no markers;
  - one point gives one value;
  - a session change gives the inserted whitespace plus one marker;
  - same-second dedupe;
  - output strictly ascending.
- [ ] **Step 2: Failing E2E:** `pnl shows the start line and a point`: the panel has text `Start $10,000` or a canvas plus the `Profit` label (assert on `data-testid="pnl-profit"`, value matching `/^(\+|-)?\$|--/`).
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Unit and E2E pass.
- [ ] **Step 5:** Commit: `feat(frontend): P&L chart with reference line, gaps and reset markers`.

### Task 16: Heatmap

**Files:**
- Create: `frontend/lib/treemap.ts`, `frontend/lib/treemap.test.ts`, `frontend/components/HeatmapPanel.tsx`
- Modify: `frontend/app/page.tsx`
- Test: `test/tests/heatmap.spec.ts`

**Interfaces:**
- Produces:
  - `squarify(items: {key: string; weight: number}[], width: number, height: number): {key; x; y; w; h}[]`: the Bruls et al. squarified algorithm, sorted by weight descending.
  - `tileColor(pnlPercent: number): string`: green `rgba(…)` for values of 0 and above, red below; alpha `0.25 + 0.65 * min(|p|, 10) / 10`.
- **Panel:**
  - uses `valued()` as PositionsPanel does;
  - with no positions: `No positions yet`;
  - when valuation status is not `fresh`: `Waiting for fresh prices`;
  - otherwise tiles sized by `market_value` in a `ResizeObserver`-measured box;
  - each tile shows the ticker and `formatChange(pnl_percent)` text with a sign, and has `aria-label="{T} {weight}% of holdings, P&L {sign}{x}%"`.

- [ ] **Step 1: Failing unit tests:**
  - the areas sum to `width * height` within 1e-6;
  - one item fills the box;
  - every rectangle lies inside the box;
  - `tileColor(0)` is green and `tileColor(-0.1)` is red;
  - alpha is clamped at 10%.
- [ ] **Step 2: Failing E2E:**
  - `placeholder with no positions`;
  - `tile after a buy`: buy 1 AAPL, and a tile containing `AAPL` and `%` is visible.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** It passes. Also run the full `bash test/run-local.sh` and `E2E_FIXTURE=1 bash test/run-local.sh`; fix any spec that asserted a removed placeholder.
- [ ] **Step 5:** Commit: `feat(frontend): portfolio heatmap`.

---

## Milestone 4: Delivery

### Task 17: Start/stop scripts

**Files:**
- Create: `scripts/start_windows.ps1`, `scripts/stop_windows.ps1`, `scripts/start_mac.sh`, `scripts/stop_mac.sh`
- Modify: `.gitattributes` (`*.sh text eol=lf`, `*.ps1 text eol=crlf`)

**Behavior:**
- **Start script:**
  - Change to the repo root.
  - If `.env` is missing, copy `.env.example` and set `LLM_MOCK=true` in the copy, then print `Chat runs in mock mode. Add OPENROUTER_API_KEY to .env and set LLM_MOCK=false for the real AI.`
  - Build `finally` if the image is missing or `-Build`/`--build` is given.
  - Remove an existing `finally` container.
  - `docker run -d --name finally -v finally-data:/app/db -p 127.0.0.1:8000:8000 --env-file .env finally`.
  - Wait until `/api/health` answers (max 30 s), print `FinAlly is running at http://localhost:8000`, and open the browser (`Start-Process` / `open` or `xdg-open` if present).
- **Stop script:** `docker rm -f finally` if it exists, print `Stopped. Data is kept in the finally-data volume.`
- `.ps1` files are ASCII only.

- [ ] **Step 1:** Write the scripts.
- [ ] **Step 2:** Verify on Windows:
  - Run `powershell -File scripts/start_windows.ps1` twice; the second run also succeeds.
  - Buy 1 AAPL via curl, run `stop_windows.ps1` twice, run start again.
  - `GET /api/portfolio` still shows AAPL.
  - Check `bash -n scripts/*.sh` and `file scripts/*.sh` (LF).

  The user's existing `.env` is never modified.
- [ ] **Step 3:** Commit: `feat(scripts): idempotent start/stop for Windows and macOS/Linux`.

### Task 18: Container smoke fixes (audit C-7)

**Files:**
- Modify: `test/container-smoke.sh`

- [ ] **Step 1:** Make these changes:
  - Line 60: capture `history=$(docker history --no-trunc finally)` and then use `! grep -q OPENROUTER_API_KEY <<<"$history" || fail ...`.
  - Line 68: capture the body first, then `grep -qi '<html' <<<"$body"`.
  - Move `trap cleanup EXIT` after the two pre-flight guards.
  - Add checks that `GET /api/chat` returns JSON with `messages` and that `GET /api/portfolio/history` returns `points`.
- [ ] **Step 2:** `bash test/container-smoke.sh` ends with all `ok` lines and exit 0.
- [ ] **Step 3:** Commit: `fix(test): smoke script pipeline and trap defects; cover new endpoints`.

### Task 19: Keyboard and layout pass

**Files:**
- Modify: `frontend/components/MessageLine.tsx` (use `liveRole` from `frontend/lib/trade.ts`; info text uses `status`)
- Modify: new panel components as needed
- Test: `test/tests/keyboard.spec.ts`

- [ ] **Step 1: Failing E2E** at 1024 x 768:
  - `keyboard-only demo path`: with only Tab, Shift+Tab, Enter and Escape:
    - add `AMD` to the watchlist;
    - buy 1 AAPL from the trade bar;
    - open chat;
    - pick a starter prompt;
    - send `buy`;
    - close chat.

    Each focused element has a visible outline (`getComputedStyle(el).outlineStyle !== "none"`).
  - `info messages are status not alert`: after an add, the watchlist message has `role="status"`.
- [ ] **Step 2:** Run; it fails.
- [ ] **Step 3:** Fix what fails. Also check audit C-8 at 1024 x 768 (the clipped last watchlist row, the remove X over the sparkline) and fix if still present.
- [ ] **Step 4:** Run the full local and fixture suites; they pass.
- [ ] **Step 5:** Commit: `fix(frontend): keyboard pass and status roles for info messages`.

### Task 20: README, DONE.md and final verification

**Files:**
- Modify: `README.md` (status now complete; quick start = start script; env vars; testing commands; under 80 lines)
- Create: `planning/DONE.md`: a table `Item | Covered by | Result`, with one row for each PLAN 12 bullet and each of the 25 unchecked IDs in `.planning/REQUIREMENTS.md`, each marked `test <path::name>`, `manual (date)` or `skipped (demo scope)`.

- [ ] **Step 1:** Run and record exact counts:
  - `cd backend && uv run pytest -q && uv run ruff check app tests`;
  - `npm --prefix frontend test && npm --prefix frontend run typecheck`;
  - `bash test/run-local.sh`;
  - `E2E_FIXTURE=1 bash test/run-local.sh`;
  - `bash test/container-smoke.sh`.
- [ ] **Step 2:** Write `DONE.md` with those results and the Task 11b live check outcome.
- [ ] **Step 3:** Rebuild and restart the demo container with `scripts/start_windows.ps1 -Build`.
- [ ] **Step 4:** Commit: `docs: README for the finished demo and DONE checklist`. Push `finally-gsd` to `fork`.
