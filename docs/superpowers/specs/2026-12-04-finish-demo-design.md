# Finish FinAlly as a Working Demo: Design

**Date:** 2026-12-04
**Status:** draft for approval
**Contract:** `planning/PLAN.md`. This design picks what to build from it and in what order. Where the two disagree on behavior, PLAN.md wins. Exception: the cuts in "Non-goals" below, which PLAN.md will record as deliberate.
**Background:** `planning/AUDIT.md` (2026-12-04).

## Intent

Finish FinAlly so it is a working demo. A student runs one script, opens `http://localhost:8000`, watches prices stream, trades, sees the portfolio panels fill in, and asks the AI to analyze and trade. The AI's actions really execute, and the chat reports what actually happened.

The user defined done as "a working demo". So the goal is a dependable demo, not every PLAN 12 test scenario. Tests go where a bug would hurt: money, chat outcomes, replay and restarts.

The project is no longer run through GSD. Work happens directly on the `finally-gsd` branch in plain commits. `planning/PLAN.md` stays the contract, and `.planning/` is frozen as history.

## Goals

1. **AI chat end to end:**
   - backend `POST /api/chat` and `GET /api/chat`, in mock mode and live mode;
   - chat panel in the right column with starter prompts and inline action outcomes.
2. **Portfolio panels:**
   - P&L chart from snapshots;
   - heatmap (treemap);
   - trade history panel.
3. **Delivery:**
   - Windows start/stop scripts, verified by running them;
   - macOS/Linux scripts, written to spec;
   - a fixed container smoke check;
   - a keyboard and 1024 x 768 pass over the new panels;
   - a concise README.
4. **Done-checklist:** `planning/DONE.md`, which maps to a test, a manual check, or "skipped (demo scope)":
   - each PLAN 12 item;
   - each of the 25 unchecked requirement IDs in `.planning/REQUIREMENTS.md` (frozen, but still the list of what was promised). *(Builder's call.)*

## Non-goals (deliberate cuts for the demo)

- The rest of the PLAN 12 browser scenario list beyond what is listed under Testing. Each skipped item is named in `DONE.md`. Examples:
  - two-tab chat races;
  - provider outage while SSE stays connected;
  - restart with a chat request still running;
  - simulator-reset gaps in the P&L chart.

  Backend tests cover those rules where they matter.
- Running the macOS/Linux scripts on a real host.
- Cross-tab chat sync. It was already cut; `chat_revision` stays 0.
- Live verification of Massive mode.

## Anti-goals (a failure even if it "works")

- The chat says a trade happened when it did not, or a retry trades twice.
- A degraded quote shows as a complete valuation: a total, a heatmap or a P&L point computed from stale data.
- New process overhead: phase documents, per-task review documents, or tracking files beyond `DONE.md`.
- Over-building: an abstraction layer, a state library, or a second chart library.

## Constraints

These constraints come from PLAN.md, CLAUDE.md and the user's rules:
- **Stack:**
  - FastAPI on Python 3.13 with `uv` (`uv add`, `uv run`);
  - stdlib `sqlite3` with `BEGIN IMMEDIATE`;
  - Next.js static export with Tailwind v4;
  - Lightweight Charts v5 for every chart; the heatmap is hand-rolled divs.
- **Code style:** short modules, no defensive code, no emojis.
- **Transactions:** no network, LLM or subscription call inside a write transaction.
- **LLM call:**
  - Use the project's cerebras skill.
  - LiteLLM goes through OpenRouter to `openrouter/openai/gpt-oss-120b`, with `extra_body={"provider": {"order": ["cerebras"], "allow_fallbacks": False, "require_parameters": True}}`.
  - `acompletion` arguments: `max_tokens=4000`, `timeout=30`, `num_retries=0`, `reasoning_effort="low"`.
  - Use a strict plain-union (`anyOf`) Pydantic schema with `extra="forbid"`. Bounds go in validators, never as schema keywords. The 2026-12-03 spike proved this works.
- **LiteLLM pin and import:**
  - Pin an exact version (`==`).
  - On install day, check PyPI and the LiteLLM security page. Use 1.110.2 unless a newer release is at least a week old and has no reported problems.
  - Set `LITELLM_LOCAL_MODEL_COST_MAP=True`.
  - Import `litellm` only inside the live-provider function.
- **Secrets:** never read `.env` from an agent session. The live check is run by the user.

## Approaches considered

1. **Chat first, then portfolio panels, then delivery.** (Chosen by the user.) The chat is the core value and the riskiest remaining part, so the app is demo-able after the first chunk. Trade-off: until the trade history panel exists, chat trades show only in the chat and the positions table.
2. **Portfolio panels first, then chat, then delivery** (the original roadmap order). Each step is visible and safe. Trade-off: the riskiest work stays at the end.
3. **All backend, then all frontend.** Easy to test in isolation. Trade-off: nothing visible until late, and integration problems surface last.

## Design

### Milestone 0: housekeeping (small, first)

- **Remove GSD:**
  - Delete the "GSD Workflow Enforcement" section of `.claude/CLAUDE.md`.
  - Remove the GSD hooks from `.claude/settings.local.json`. The user confirms before this file is edited.
  - Update the status sentence in the root `CLAUDE.md`.
  - Add a first line to `.planning/STATE.md`: "Frozen 2026-12-04; work continues outside GSD, see planning/DONE.md".
  - Add `.planning/state.json` and `.planning/ui-reviews/` to `.gitignore`.
- **Amend PLAN.md:**
  - PLAN 10: a chat 409 "still running" keeps the request pending and retries the same ID until final (audit P-3).
  - PLAN 12: record the demo-scope cuts and point to `DONE.md`.
- **Fix audit C-1** (trade response version guard) in `frontend/lib/portfolio-state.ts`, with a unit test.

### Milestone 1: chat backend (`backend/app/chat/`)

**Modules** (each short):
- `plan.py`: the structured-output models, `Plan(message, actions)` with `Trade | WatchlistAdd | WatchlistRemove`, plus `validate_plan()`:
  - at most 10 actions;
  - tickers uppercased and matched against the PLAN 8 regex;
  - quantity finite and in (0, 1e12];
  - message at most 4,000 characters.

  An invalid plan becomes a failure with no actions.
- `provider.py`: `async def propose(context_messages, user_message) -> str`, which returns the raw JSON.
  - `LLM_MOCK=true` applies the PLAN 9 mock rules. It needs to know whether AAPL is held, so it receives the portfolio context.
  - Otherwise it calls LiteLLM as in Constraints. A missing key is not checked at startup: the call fails, and the request is recorded as a provider failure. *(Builder's call; the start scripts make mock mode the default for a fresh `.env`.)*
  - Any exception or timeout is a provider failure.
- `context.py`: builds the prompt.
  - It includes the system prompt from PLAN 9 "System Prompt Guidance".
  - It adds the current portfolio from the pure `value_portfolio` and the watchlist with quote statuses, both as compact JSON.
  - Prior messages: at most 20, recorded outcomes included. Then it caps the total serialized history at 32,000 characters by dropping the oldest whole request pairs.
- `journal.py`: the four write steps of PLAN 7, each its own `BEGIN IMMEDIATE` transaction on a fresh connection:
  1. `open_request`:
     - Identity check first. Same ID and payload with a final response: return it. With a null response: 409 "chat request still running". A different payload: 409.
     - Then the active-chat check: any other chat `operation_requests` row with a null response gives 409 "another chat request is running". Nothing is inserted.
     - Otherwise insert the operation row (null response), the user message, and the assistant message (status `running`, content `""`, actions `[]`), with the next two `sequence` values.
  2. `write_plan`: the planned actions, each `pending`.
  3. `run_action`: one transaction per action.
     - It calls `apply_trade(con, market.capture_quote(t), t, side, qty, request_id, action_id)`, or `add_to_watchlist` / `remove_from_watchlist` from `app/db/mutations.py`.
     - It updates that action's entry in the assistant message's `actions` JSON in the same transaction.
     - A business rejection is recorded as `rejected` with `{code, detail}`.
     - An unexpected exception rolls the transaction back. A separate transaction then records `internal_error` for that action and `skipped` for the rest, and execution stops.
  4. `finalize`: assistant content and status, plus the stored operation response.
  - Also `mark_interrupted()`, which runs in the lifespan after `init_db` and before serving. Every `running` assistant message gets:
    - pending actions changed to `skipped`;
    - content "Interrupted by a server restart.";
    - status `failed`;
    - a stored operation response.
- `summary.py`: completion text from real outcomes.
  - With actions: a backend-built sentence per action. Examples: "Bought 1 AAPL at $190.50." and "Buy MSFT rejected: no price available for MSFT yet."
  - Analysis only: the model message.
  - Provider or plan failure: "I couldn't process that request. No actions were executed."
- `service.py`: orchestration in this order: open, build context, propose, validate, write plan, run actions, finalize, then `market.nudge()` so subscriptions reconcile. Final status:
  - `completed` when every action succeeded or there were none;
  - `partial` when there is at least one success and at least one rejection or skip;
  - `failed` when no action succeeded.
- `app/api/chat.py`: the routes.
  - `POST /api/chat` takes `{request_id, message}`. The message is 1 to 4,000 characters after trimming, otherwise 422. The route returns the PLAN 9 response JSON with 200.
  - The work runs in an `asyncio` task that the route awaits through `asyncio.shield`. A client disconnect therefore never cancels a running request. Keep a module-level set of tasks so they are not garbage collected.
  - `GET /api/chat` returns `{chat_revision, messages}` with the latest 50 by `sequence`, ascending.

**Action IDs:** `a0`, `a1` and so on, scoped to the request. Trades are stored with `request_id` set to the chat request ID and `action_id` set to the action ID.

**Backend tests (required):**
- plan validation, valid and invalid;
- each mock rule;
- ordered sell-then-buy;
- interleaved add then buy;
- a rejected middle action followed by a later success;
- an unexpected error mid-plan: the rest are skipped and committed results stay;
- a provider exception or timeout persisted as failed;
- completion text when the model claims success but the action was rejected;
- same-ID replay returns the stored response and runs nothing again;
- 409 while running, and 409 for another request while one is active;
- `mark_interrupted` on a leftover row with executed and pending actions, after which new requests work;
- the history cap.

Patch the single `acompletion` call site in provider tests. Never call the network in tests.

**Live check (manual, the user runs it):** with `LLM_MOCK=false`, one chat request that buys and adds a ticker returns a valid plan whose actions execute.

### Milestone 2: chat panel (frontend)

- Replace the `AI Chat` placeholder in `frontend/app/page.tsx`.
  - **At full width (1440 and up):** a 320px column.
  - **Below 1440:** the existing 40px rail gets a button, "Open chat". It opens the panel as a 320px overlay docked on the right, over the center column, and the button changes to "Close chat". Escape also closes the panel and returns focus to the rail button.
- **History:** load `GET /api/chat` on page load and keep at most 50 messages.
- **A loaded message still `running`:** this happens after a reload mid-request. Show it as "Thinking" with Send disabled, and poll `GET /api/chat` every 2 seconds until it is final. *(Builder's call.)*
- **Empty conversation:** show three fixed starter prompts. Choosing one fills the input without sending it. My proposed prompts:
  - "How diversified is my portfolio?"
  - "Buy 1 share of the top mover on my watchlist"
  - "Add AMD to my watchlist"
- **Input:**
  - a textarea with a visible counter, `n / 4000`, and an inline error over the limit;
  - Send is purple `#753991` and disabled while pending or empty;
  - Enter sends, Shift+Enter adds a newline.
- **Pending:**
  - Show a "Thinking" line.
  - Generate the request UUID once per send. On a network error, retry once with the same ID.
  - On 409 "still running", keep pending and retry the same ID every 2 seconds until the response is final. A fetch error after that shows an inline error.
  - On 409 for another active request, show its detail inline.
- **Assistant messages:** below the text, each action shows one line with a text status word, never color alone. Examples:
  - "Executed: Bought 1 AAPL at $190.50"
  - "Rejected: Not enough cash ..."
  - "Skipped"

  Failed requests show their content.
- **After a response with actions:** refetch portfolio, watchlist and trades through the existing sync modules.
- **State:** a small module store like the existing `*-store.ts` modules, read with `useSyncExternalStore`.
- **Frontend unit tests:** the pure parts only:
  - action line text;
  - counter and limit;
  - the retry decision on 409 versus network error;
  - message bounding to 50.

### Milestone 3: portfolio panels

- **Snapshots (backend, `app/portfolio/snapshots.py`):**
  - `record_snapshot(db_path, market)` runs one iteration. It reads cash, positions and `state_version` in one read transaction, takes one `market.snapshot()`, values with `value_portfolio`, and inserts the row with `session_id`, `market_mode`, `valuation_status` and nullable `total_value`.
  - A lifespan task records one snapshot after startup registration, then one every 30 seconds.
  - It also records one extra snapshot on the first transition to fully priced in this session. Checking once a second is enough.
  - Tests call one iteration directly with the injected clock. They never sleep 30 seconds.
- **`GET /api/portfolio/history`:** the PLAN 8 shape, the last 24 hours by server clock, ordered by `(recorded_at, id)`.
- **`GET /api/portfolio/trades`:** `{state_version, trades}`, the latest 50 by `(executed_at, id)` descending, with the trade fields from the trade response.
- **P&L panel (Lightweight Charts):**
  - a total-value line in USD;
  - a dashed $10,000 price line;
  - a whitespace point (`{time}` only) for each null value and at each `session_id` or `market_mode` change;
  - a marker labeled "Simulator reset" on the first point of each new session;
  - a "Profit" label showing `total - 10000`, or `--` when null.
  - Poll history every 30 seconds and on session change.
  - Pure mapper from points to series data, unit tested.
- **Heatmap:**
  - A squarified treemap of absolutely positioned divs, sized by market value.
  - Color by `pnl_percent`, green up and red down, with intensity clamped at plus or minus 10%.
  - Each tile shows the ticker and a signed P&L % as text.
  - Placeholders: "No positions yet" when there are no positions, and "Waiting for fresh prices" when any holding is not fresh.
  - Pure layout function, unit tested.
- **Trades panel:**
  - Columns: time (local `HH:MM:SS`), ticker, side as a word, quantity, price, total.
  - Placeholder "No trades yet".
  - Fetched on load, after trades, after chat responses with actions, and on a newer `state_version`.

### Milestone 4: delivery

- **Scripts:**
  - `scripts/start_windows.ps1` and `scripts/stop_windows.ps1`: ASCII only. The start script copies `.env.example` to `.env` if `.env` is missing. In that new copy it sets `LLM_MOCK=true` and prints "Chat runs in mock mode. Add OPENROUTER_API_KEY to .env and set LLM_MOCK=false for the real AI." So the first run always gives a working demo. An existing `.env` is never changed. *(Builder's call.)* The start script also builds the image if it is missing or `-Build` is passed, replaces any old container, runs with `-p 127.0.0.1:8000:8000 -v finally-data:/app/db --env-file .env`, prints the URL and opens the browser. Both scripts are idempotent.
  - `scripts/start_mac.sh` and `scripts/stop_mac.sh`: the same behavior, with LF line endings.
  - Verify the Windows scripts by running start, start, stop, stop, start and checking that data persists.
- **Smoke check:** fix the three issues in `test/container-smoke.sh` (audit C-7) and run it.
- **Keyboard and layout pass:**
  - Tab through every new control at 1024 x 768 and 1440 x 900, checking visible focus and labels.
  - Fix audit C-2 and C-8 if they are still present.
- **README:** quick start with the scripts, environment variables, testing commands, and what the demo does. Keep it short.
- **Definition of done:**
  - Run backend tests and lint, frontend tests and typecheck, both browser suites, and the smoke check.
  - The user runs the live chat check.
  - Fill `DONE.md` and report what was run.

### Testing (browser, added by this work)

One spec per new surface, in the existing `test/tests/` style, against the local runner with `LLM_MOCK=true`:
- **Chat:** send "buy". The response shows "Executed: Bought 1 AAPL ...", and the positions table and trades panel show the trade. Reload, and the conversation and outcome are still there. The empty conversation shows starter prompts that fill the input.
- **Trades panel:** shows a placeholder before any trade, then rows newest first after a buy and a sell.
- **Heatmap:** shows a placeholder with no positions; after a buy, one tile appears with its ticker and P&L text.
- **P&L:** the chart renders with at least one point and the $10,000 line label. Use the fixture app with the controlled clock, or the startup snapshot.

## What is left to the builder

- Exact module splits within the limits above, file names of new components, and Tailwind classes, following the existing patterns and the Phase 1 to 3 UI specs (`.planning/phases/0*/0*-UI-SPEC.md`) for spacing, type and colors.
- The squarify algorithm details, and the tile color scale within the stated rules.
- The exact system prompt wording, within the PLAN 9 guidance.
- How to fake time in the snapshot tests, using the existing injected clock.
- Commit granularity: small commits, each with passing tests.
