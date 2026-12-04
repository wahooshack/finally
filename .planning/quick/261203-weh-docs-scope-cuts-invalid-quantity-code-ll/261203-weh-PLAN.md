---
phase: 261203-weh-docs-scope-cuts-invalid-quantity-code-ll
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - planning/PLAN.md
  - .planning/research/LLM-SPIKE.md
  - .planning/REQUIREMENTS.md
  - .planning/ROADMAP.md
  - .planning/STATE.md
  - .planning/AUDIT.md
autonomous: true
requirements: [CHAT-06, UI-03, UI-07, PORT-05]

estimate:
  tokens: 35000
  raw_tokens: 35000
  tasks: 3
  confidence: low

must_haves:
  truths:
    - "PLAN.md section 7 no longer finalizes interrupted chat from recorded outcomes: on startup every chat request still running is marked failed, pending actions become skipped, content becomes \"Interrupted by a server restart.\", the operation response is stored as failed, executed actions stay committed, nothing is re-run (user decision 1)"
    - "The four-write chat journal, the same-ID 409 while running, and the active-chat 409 rules are still in PLAN.md unchanged"
    - "chat_revision stays in the schema, the feed_status payload and GET /api/chat, documented as reserved and unused (may stay 0); no PLAN rule increments it or refetches chat across tabs; tabs still sync trades and watchlist through state_version (user decision 2)"
    - "PLAN.md keeps snapshots indefinitely and still serves the last 24 hours; no pruning test remains (user decision 3)"
    - "PLAN.md keeps the 1,000-point per-ticker cap and discards buffers for symbols neither watched nor held; the LRU buffer cap is gone (user decision 4)"
    - "PLAN.md section 9 lists invalid_quantity among chat error codes and requires an explicit max_tokens on the chat call (user decisions 5, 6)"
    - ".planning/research/LLM-SPIKE.md records the 2026-12-03 spike; ROADMAP Phase 5 notes point to it and STATE marks C5 settled and C2 pinned to 1.110.2 (user decision 6)"
    - "STATE.md says all 10 Phase 3 plans are executed and verified and only the two human UAT checks in 03-VERIFICATION.md remain; audit follow-ups are listed under Blockers/Concerns; the Quick Tasks Completed table is untouched (user decision 7)"
    - "REQUIREMENTS CHAT-06, UI-03, UI-07, PORT-05 and the ROADMAP criteria/notes match the cuts; ROADMAP still has 7 phases with the same plans (user decision 8)"
    - "AUDIT.md ends with a Status (2026-12-03) section listing what was done and what remains (user decision 9)"
  artifacts:
    - path: planning/PLAN.md
      provides: "product contract with the four scope cuts, invalid_quantity and max_tokens"
      contains: "Interrupted by a server restart."
    - path: .planning/research/LLM-SPIKE.md
      provides: "record of the live Cerebras/OpenRouter spike"
      contains: "max_tokens"
    - path: .planning/REQUIREMENTS.md
      provides: "CHAT-06 rewritten to the simple startup rule"
      contains: "marked failed at startup"
    - path: .planning/ROADMAP.md
      provides: "Phase 4-6 criteria and notes matching the cuts, spike pointer"
      contains: "LLM-SPIKE.md"
    - path: .planning/STATE.md
      provides: "accurate current position and audit follow-ups"
      contains: "03-VERIFICATION.md"
    - path: .planning/AUDIT.md
      provides: "status of every audit finding"
      contains: "Status (2026-12-03)"
  key_links:
    - from: .planning/ROADMAP.md
      to: .planning/research/LLM-SPIKE.md
      via: "Phase 5 planning note replacing the spike-before-planning note"
      pattern: "LLM-SPIKE.md"
    - from: .planning/REQUIREMENTS.md
      to: planning/PLAN.md
      via: "CHAT-06 names PLAN 7, which holds the startup rule"
      pattern: "marked failed at startup"
    - from: .planning/STATE.md
      to: .planning/phases/03-trading/03-VERIFICATION.md
      via: "Current Position names the pending human UAT checks"
      pattern: "03-VERIFICATION.md"
---

<objective>
Apply the user's 2026-12-03 audit decisions to the documentation only. No code changes.

Cut four PLAN.md rules (chat crash recovery replaced by one simple startup rule, cross-tab chat sync, snapshot pruning, LRU buffer cap), add `invalid_quantity` to the PLAN 9 error codes and `max_tokens` to PLAN 9 step 3, record the live LLM spike, and bring REQUIREMENTS, ROADMAP, STATE and AUDIT in line.

User decisions (numbered as given on 2026-12-03, all locked): 1 chat crash recovery cut and replaced, 2 cross-tab chat sync cut (`chat_revision` kept, reserved), 3 snapshot pruning cut, 4 LRU buffer cap cut, 5 `invalid_quantity` error code, 6 spike record, 7 STATE fix, 8 REQUIREMENTS/ROADMAP update, 9 AUDIT status.

Purpose: PLAN.md stays the single contract, and Phase 4-6 planning starts from the reduced scope.
Output: edited planning/PLAN.md, .planning/REQUIREMENTS.md, .planning/ROADMAP.md, .planning/STATE.md, .planning/AUDIT.md; new .planning/research/LLM-SPIKE.md.
</objective>

<execution_context>
@D:/projects/finally/.claude/gsd-core/workflows/execute-plan.md
@D:/projects/finally/.claude/gsd-core/templates/summary.md
</execution_context>

<context>
@.planning/STATE.md
@.planning/ROADMAP.md
@.planning/REQUIREMENTS.md
@.planning/AUDIT.md

planning/PLAN.md is already in context through CLAUDE.md. Line numbers below are at HEAD `dbd0091`; find each target by section and content, not by number alone.

Rules for every task:
- Use scoped Edit for every existing file. Never Write a whole existing file. Preserve PLAN.md style (backticked identifiers, plain double quotes for literal UI text, one rule per bullet).
- Change only the sentences named. Do not touch frontend/, test/, backend/ or .planning/phases/03-trading/03-REVIEW-DISPOSITION.md (another executor is editing them).
- Stage files by explicit path only (`git add <path>`), never `git add -A` or `git add .`: `.planning/state.json`, `.planning/ui-reviews/` and `.claude/worktrees/` are untracked and must stay out. `.planning/AUDIT.md` is untracked today; stage it explicitly in Task 3.
</context>

<tasks>

<task type="tracer">
  <name>Task 1: Snapshot retention cut through contract, requirements and roadmap (user decision 3)</name>
  <files>planning/PLAN.md, .planning/REQUIREMENTS.md, .planning/ROADMAP.md</files>
  <action>
Carry the thinnest cut (user decision 3) through all three contract layers so the edit pattern is proven before the larger cuts.

1. planning/PLAN.md section 7, the paragraph after the portfolio_snapshots columns (line 258): replace only its first sentence (the retention sentence that begins "Retain") with: Snapshots are kept indefinitely; the API serves the last 24 hours. Leave the rest of the paragraph unchanged.
2. planning/PLAN.md section 12, backend "History:" bullet (line 642): remove the pruning item and its trailing comma-space so the list reads "... null-valued valuation gaps, 24-hour filtering, deterministic ordering, simulator-session boundaries, ...".
3. .planning/REQUIREMENTS.md PORT-05: drop the retention clause so the line reads exactly: - [ ] **PORT-05**: Portfolio value is recorded at startup, every 30 seconds and once when first fully priced (PLAN 7)
4. .planning/ROADMAP.md Phase 4 success criterion 3: replace with (same two-space indent): 3. Points appear at startup, every 30 seconds and once when first fully priced, and they survive a restart

Commit: docs(quick-261203-weh): keep snapshots indefinitely (scope cut 3)
  </action>
  <verify>
    <automated>test "$(grep -c '7-day\|7 days' planning/PLAN.md)" -eq 0 && test "$(grep -c 'kept indefinitely' planning/PLAN.md)" -ge 1 && test "$(grep -c 'kept 7 days' .planning/REQUIREMENTS.md)" -eq 0 && test "$(grep -c 'pruned after 7 days' .planning/ROADMAP.md)" -eq 0 && grep -qF '**PORT-05**: Portfolio value is recorded at startup, every 30 seconds and once when first fully priced (PLAN 7)' .planning/REQUIREMENTS.md && grep -q 'the last 24 hours' planning/PLAN.md</automated>
    Gate baselines:
    - `grep -c '7-day\|7 days' planning/PLAN.md` [HEAD=2 EXPECT==0]
    - `grep -c 'kept indefinitely' planning/PLAN.md` [HEAD=0 EXPECT>=1]
    - `grep -c 'kept 7 days' .planning/REQUIREMENTS.md` [HEAD=1 EXPECT==0]
    - `grep -c 'pruned after 7 days' .planning/ROADMAP.md` [HEAD=1 EXPECT==0]
  </verify>
  <done>PLAN.md, REQUIREMENTS.md and ROADMAP.md agree that snapshots are kept indefinitely and the API serves 24 hours; no pruning rule or test remains; one commit.</done>
</task>

<task type="auto">
  <name>Task 2: Remaining PLAN.md cuts and additions, plus the spike record (user decisions 1, 2, 4, 5, 6)</name>
  <files>planning/PLAN.md, .planning/research/LLM-SPIKE.md</files>
  <action>
A. planning/PLAN.md edits, in file order:

a. Section 6, the `feed_status` event bullet (line 193), user decision 2. In the sentence that starts "`chat_revision` is the committed `users_profile.chat_revision`,", replace everything after that comma up to the end of the sentence with: which is reserved and unused (may stay 0); tabs do not sync chat. Change the bullet's last sentence to: This event lets every open tab detect backend restarts and portfolio/watchlist changes committed by other tabs. Keep the payload example (it still includes `chat_revision`) and the "Read both during the once-a-second recompute." sentence unchanged.

b. Section 7 schema, the `chat_revision` column bullet (line 218), user decision 2: replace its parenthetical with: (default: `0`; reserved and unused, may stay 0)

c. Section 7 "Transactions and Request Identity", the last bullet (bold label beginning "Startup", line 296), user decision 1: replace the whole bullet with exactly this text:
- **Interrupted chat at startup**: on startup, before serving requests, mark every chat request still `running` as `failed`: `pending` actions become `skipped`, the assistant content becomes "Interrupted by a server restart.", and the operation response is stored with status `failed`. Actions already executed stay committed and recorded; nothing is resumed or re-run. A same-ID retry returns this stored response.
Keep the four-write journal list above it and the same-ID 409 bullet unchanged (the journal is how each action outcome commits with its mutation).

d. Section 8, the `GET /api/chat` paragraph (line 434), user decision 2: delete the clause between "`{chat_revision, messages: [...]}`" and "containing" (the clause about reading the counter together with the messages) so the sentence begins: `GET /api/chat` returns `{chat_revision, messages: [...]}` (`chat_revision` is reserved, Section 7), containing the latest 50 messages by `sequence`, ... Leave the rest unchanged.

e. Section 9 "How It Works" step 3 (line 460), user decision 6: after "with structured output," insert: an explicit `max_tokens` (4,000 is enough; without it OpenRouter reserves the model maximum of 40,960 tokens and can reject the call with 402),

f. Section 9 "Auto-Execution", the error-code sentence (line 510), user decision 5: insert after "`insufficient_shares`,": `invalid_quantity` (a trade that floating-point precision would leave unchanged, Section 8),

g. Section 9, the "Final request status" sentence (line 512), user decision 1: append: A request interrupted by a restart is `failed` (Section 7).

h. Section 9 "Failure Handling" (line 518), user decision 1: replace the sentence about a backend crash mid-request with: A request interrupted by a backend crash or restart is marked `failed` at startup (Section 7). Keep the active-chat 409 rule and the other sentences unchanged.

i. Section 10 "Data Flow", the "Keep tabs in sync" bullet (line 562), user decision 2: delete its last sentence (the one that refetches the chat endpoint when the chat counter changes) and append: Chat is not synced between tabs; `chat_revision` is ignored.

j. Section 10 "Data Flow", the buffer bullet (line 568), user decision 4: its first sentence becomes: Bound each frontend price-series buffer to 1,000 points per displayed ticker and discard buffers for symbols neither watched nor held. Keep the 50-message and 4,000-character sentences.

k. Section 12 backend "Chat:" bullet (line 641), user decision 1: replace the final list item (from ", and an interruption" through "a same-ID retry returns it.") with: , and a chat request left `running` by a restart, which startup marks `failed` with executed actions kept and pending ones skipped, so it no longer blocks a new request and a same-ID retry returns it. Keep the "Assert completion text ..." sentence.

l. Section 12 E2E "Two tabs:" bullet (line 669), user decision 2: replace with: - Two tabs: a trade or watchlist change in one tab appears in the other via the `feed_status` event

B. Create .planning/research/LLM-SPIKE.md (new file, Write is fine), user decision 6. Keep it short, plain Markdown, no emojis, no keys or raw response bodies:
- Title "LLM Provider Spike", **Date:** 2026-12-03, **Outcome:** passed; the Phase 5 design stands, plus an explicit `max_tokens`.
- "## Setup": scratch project outside the repo; `litellm==1.110.2`; `acompletion` with `response_format` set to a Pydantic `Plan` model; model `openrouter/openai/gpt-oss-120b`; `extra_body` provider routing `{"order": ["cerebras"], "allow_fallbacks": false, "require_parameters": true}`; `reasoning_effort="low"`; `timeout=30`; `num_retries=0`; `LITELLM_LOCAL_MODEL_COST_MAP=True`.
- "## Results": strict `json_schema` with an `anyOf` union of three action models (`Literal` type tag, `extra="forbid"`) was accepted, and both replies validated with `Plan.model_validate_json`; OpenRouter reported provider Cerebras, latency 0.89 s and 0.28 s; the prompt "Sell 1 AAPL, add NVDA to my watchlist, then buy 2 NVDA, and remove MSFT" returned exactly 4 actions in that order; an analysis prompt returned `actions: []` with a message; the action reply's message claimed "Executed requested trades and watchlist updates." before anything ran; without `max_tokens` OpenRouter returned 402 "requested up to 40960 tokens, but can only afford 32111", and `max_tokens=4000` worked.
- "## Consequences for Phase 5": C5 settled (keep the plain `anyOf` union with `Literal` tags and `extra="forbid"`, bounds in validators); C2 pinned to `litellm==1.110.2`; pass `max_tokens` on every chat call (PLAN 9 step 3); the false execution claim confirms PLAN 9's rule to discard the model message when actions were proposed; keep the routing settings above.

Commit: docs(quick-261203-weh): cut chat recovery, chat tab sync and LRU cap; add invalid_quantity, max_tokens and spike record
  </action>
  <verify>
    <automated>! grep -qiE 'least-recently-used|finalize every assistant message still|remaining actions were skipped|raised by every chat journal write|incremented in the same transaction as every chat journal write|differs from the latest loaded one|read consistently with the messages|interruption between an action commit|or chat message in one tab|startup recovery' planning/PLAN.md && test "$(grep -cF 'Interrupted by a server restart."' planning/PLAN.md)" -ge 1 && test "$(grep -c 'reserved and unused' planning/PLAN.md)" -ge 2 && grep -q 'invalid_quantity' planning/PLAN.md && grep -q 'max_tokens' planning/PLAN.md && test "$(grep -c 'no longer blocks a new request' planning/PLAN.md)" -ge 1 && test "$(grep -c '1,000 points per displayed ticker' planning/PLAN.md)" -ge 1 && test "$(grep -c 'Chat journals its progress' planning/PLAN.md)" -ge 1 && test "$(grep -c 'while the response is still null returns 409' planning/PLAN.md)" -ge 1 && test "$(grep -c 'reject a different new request with 409 while one is active' planning/PLAN.md)" -ge 1 && test -f .planning/research/LLM-SPIKE.md && grep -q '1.110.2' .planning/research/LLM-SPIKE.md && grep -q 'max_tokens' .planning/research/LLM-SPIKE.md && grep -q '402' .planning/research/LLM-SPIKE.md && grep -q 'anyOf' .planning/research/LLM-SPIKE.md && ! grep -q 'sk-or-' .planning/research/LLM-SPIKE.md</automated>
    Gate baselines (PLAN.md has no comment syntax, so unfiltered counts are exact):
    - `grep -ciE '<the ten removed phrases>' planning/PLAN.md` [HEAD=9 EXPECT==0] (matching lines; several phrases share a line)
    - `grep -cF 'Interrupted by a server restart."' planning/PLAN.md` [HEAD=0 EXPECT>=1] (the old text used a semicolon)
    - `grep -c 'reserved and unused' planning/PLAN.md` [HEAD=0 EXPECT>=2]
    - `grep -c 'invalid_quantity' planning/PLAN.md` [HEAD=0 EXPECT>=1]
    - `grep -c 'max_tokens' planning/PLAN.md` [HEAD=0 EXPECT>=1]
    - `grep -c 'no longer blocks a new request' planning/PLAN.md` [HEAD=0 EXPECT>=1]
    - `grep -c '1,000 points per displayed ticker' planning/PLAN.md` [HEAD=1 EXPECT>=1 GUARD MUTATION: deleting the whole buffer bullet instead of only the LRU clause]
    - `grep -c 'Chat journals its progress' planning/PLAN.md` [HEAD=1 EXPECT>=1 GUARD MUTATION: deleting the four-write journal with the recovery bullet]
    - `grep -c 'while the response is still null returns 409' planning/PLAN.md` [HEAD=1 EXPECT>=1 GUARD MUTATION: deleting the same-ID running 409 bullet]
    - `grep -c 'reject a different new request with 409 while one is active' planning/PLAN.md` [HEAD=1 EXPECT>=1 GUARD MUTATION: rewriting the whole Failure Handling paragraph]
    - `test -f .planning/research/LLM-SPIKE.md` [HEAD=absent EXPECT==present]
    - `grep -c 'sk-or-' .planning/research/LLM-SPIKE.md` [HEAD=absent EXPECT==0]
  </verify>
  <done>PLAN.md carries the simple startup rule, reserved `chat_revision`, no chat tab sync, no LRU cap, `invalid_quantity` and `max_tokens`, with the journal and both 409 rules intact; LLM-SPIKE.md exists with setup, results and consequences and no secrets; one commit.</done>
</task>

<task type="auto">
  <name>Task 3: Tracking docs: REQUIREMENTS, ROADMAP, STATE and AUDIT (user decisions 1, 2, 4, 6, 7, 8, 9)</name>
  <files>.planning/REQUIREMENTS.md, .planning/ROADMAP.md, .planning/STATE.md, .planning/AUDIT.md</files>
  <action>
A. .planning/REQUIREMENTS.md (user decision 8):
- CHAT-06 becomes: - [ ] **CHAT-06**: An interrupted chat request is marked failed at startup: executed actions stay committed and recorded, pending ones are skipped, and nothing is re-run (PLAN 7)
- UI-03 becomes: - [ ] **UI-03**: User's open tabs show each other's trades and watchlist changes (PLAN 6, 10)
- UI-07 becomes: - [ ] **UI-07**: UI stays bounded over long sessions: 1,000 points per ticker, buffers only for watched or held symbols, 50 chat messages, 4,000-character input with counter (PLAN 10)
- Footer line becomes: *Last updated: 2026-12-03 after the audit scope cuts*
Traceability table unchanged.

B. .planning/ROADMAP.md (user decisions 1, 2, 6, 8). Phase headings, plan lists, Requirements lines and the Progress table stay unchanged.
- Phase 5 "Also builds": remove the counter-increment phrase so the item reads: the four-write journal and chat history loaded on page load (CHAT-04, Phase 6)
- Phase 5 planning note 1: its second sentence becomes: Marking interrupted requests failed at startup and the active-chat check land together in Phase 6, so a leftover `running` row cannot block chat in between.
- Phase 5 spike note (the "C5" note): replace with: - Live provider spike done 2026-12-03, see `.planning/research/LLM-SPIKE.md`: C5 settled (strict `anyOf` wire schema accepted on Cerebras, routing to Cerebras confirmed, `reasoning_effort` low works); the chat call must pass `max_tokens`.
- Phase 5 C2 note: replace with: - C2: LiteLLM pinned to `==1.110.2` (the spike version); re-check its security page on install day. Use the cerebras skill.
- Phase 5 UI contract note: ends "covers the Phase 6 chat states: refused and interrupted."
- Phase 6 criterion 2: 2. A chat request interrupted by a restart is marked failed, with executed actions kept and the rest skipped; a same-ID retry returns that result, nothing runs again, and new chat requests work
- Phase 6 criterion 4: 4. Each open tab shows the other tabs' trades and watchlist changes, and stays within the PLAN 10 bounds over a long session
- Phase 6 criterion 5: 5. Developer runs the backend tests and they cover every PLAN 12 backend item, including a restart with a chat request still running, and manual/chat overlap
- Phase 6 planning note 1: - Test the startup rule directly from a leftover `running` request with executed and pending actions; `chat_revision` is reserved and never incremented.

C. .planning/STATE.md (user decisions 6, 7). Another quick workflow may update this file concurrently: Read it immediately before editing and use scoped Edits only. Do NOT edit the Quick Tasks Completed table, the body "Last activity:" line, or the frontmatter `last_updated`, `last_activity`, `last_activity_desc` (the quick workflow owns them).
- Frontmatter: `stopped_at: "Phase 3 executed and verified; two human UAT checks pending"`; `completed_plans: 32` (all 10 Phase 3 SUMMARYs exist). Leave `status`, `completed_phases` and `percent`.
- "**Current focus:**" line: Phase 03 — Trading (human UAT pending)
- Current Position: Phase line becomes "Phase: 03 (Trading) — HUMAN UAT PENDING"; replace the stale plan-counter line with "Plan: 10 of 10 executed and verified"; Status line becomes "Status: Awaiting the two human UAT checks in .planning/phases/03-trading/03-VERIFICATION.md (status human_needed)".
- Velocity: "Total plans completed: 32". Add a By Phase row "| 03 | 10 | - | - |".
- Decisions: append "- [Audit 2026-12-03]: scope cuts in PLAN.md: an interrupted chat is marked failed at startup instead of being finalized from its outcomes, no cross-tab chat sync (`chat_revision` reserved), snapshots kept indefinitely, no LRU buffer cap; `invalid_quantity` added to the chat error codes".
- Blockers/Concerns: replace the `[Phase 5]` C2/C5 line with "- [Phase 5]: C5 settled by the 2026-12-03 live spike (.planning/research/LLM-SPIKE.md); C2 pinned to litellm==1.110.2; the chat call must pass `max_tokens`". Add, at the top of the list, "- [Phase 3]: two human UAT checks in .planning/phases/03-trading/03-VERIFICATION.md (status human_needed) close the phase". Add at the end: "- [Any]: audit follow-up: `frontend/components/MessageLine.tsx` (Watchlist) also uses `role=\"alert\"` for info text (same issue as F-2)", "- [Any]: audit follow-up: `frontend/lib/valuation.ts:61` adds cash outside `stableSum` (same issue as F-5)", "- [Any]: audit follow-up: a `StarletteDeprecationWarning` about httpx in `TestClient` remains; needs a user decision".
- Session Continuity: "Stopped at: Phase 3 executed and verified; two human UAT checks pending" and "Resume file: .planning/phases/03-trading/03-VERIFICATION.md". Leave "Last session".

D. .planning/AUDIT.md (user decision 9): append after section 7 a new section headed "## 8. Status (2026-12-03)" with two short lists.
"Done": F-1 fixed in quick 261203-vdu; F-2 in quick 261203-w05 (if `.planning/quick/261203-w05-*/261203-w05-SUMMARY.md` exists when you write this, say fixed; otherwise say in progress at the time of writing); F-3, F-5 and F-9 fixed in quick 261203-w06; F-6 stray worktree removed; P-1 scope cuts applied to PLAN.md, REQUIREMENTS and ROADMAP in quick 261203-weh (interrupted chat marked failed at startup instead of finalized from outcomes, no cross-tab chat sync with `chat_revision` reserved, snapshots kept indefinitely, no LRU buffer cap); P-2 live spike run, see `.planning/research/LLM-SPIKE.md` (passed; `max_tokens` now required); P-3 `invalid_quantity` added to PLAN 9; P-4 STATE.md updated in 261203-weh.
"Remains for the user": the two human UAT checks in `03-VERIFICATION.md` (they include F-4, Positions at 1024 x 768); F-7 split `watchlist-sync.ts` next, before Phase 4; F-8 info items IN-01, IN-03, IN-04 (close or wontfix); P-5 not acted on; F-6 remainder (commit or ignore `.planning/state.json` and `.planning/ui-reviews/`); new follow-ups from this session: MessageLine.tsx alert role, valuation.ts:61 cash outside the stable sum, the StarletteDeprecationWarning decision.
Do not change sections 1-7.

Commit (stage the four paths explicitly, including the untracked AUDIT.md): docs(quick-261203-weh): requirements, roadmap, state and audit status after scope cuts
  </action>
  <verify>
    <automated>test "$(grep -c 'marked failed at startup' .planning/REQUIREMENTS.md)" -ge 1 && ! grep -qE '100 buffers|including chat completion|finalized at startup with its committed outcomes' .planning/REQUIREMENTS.md && ! grep -qE 'Run a live provider spike before planning|recovery also increments|chat_revision. increments|Startup recovery and the active-chat check|including chat completion|updated from another tab|shows its committed outcomes with the remaining actions skipped|interruption between an action commit' .planning/ROADMAP.md && grep -q 'LLM-SPIKE.md' .planning/ROADMAP.md && grep -q '1.110.2' .planning/ROADMAP.md && test "$(grep -c '^### Phase [1-7]:' .planning/ROADMAP.md)" -ge 7 && test "$(grep -c 'Plan: 1 of 10' .planning/STATE.md)" -eq 0 && test "$(grep -ci 'stopped.at: Phase 3 UI-SPEC approved' .planning/STATE.md)" -eq 0 && test "$(grep -c 'live spike before planning the runner' .planning/STATE.md)" -eq 0 && grep -q '03-VERIFICATION.md' .planning/STATE.md && grep -q 'MessageLine.tsx' .planning/STATE.md && grep -q 'valuation.ts:61' .planning/STATE.md && grep -q 'StarletteDeprecationWarning' .planning/STATE.md && grep -q 'LLM-SPIKE.md' .planning/STATE.md && grep -q '1.110.2' .planning/STATE.md && test "$(grep -c '^| 261203-vdu\|^| 261203-w06' .planning/STATE.md)" -ge 2 && test "$(grep -c 'Status (2026-12-03)' .planning/AUDIT.md)" -ge 1 && test "$(grep -c '^## ' .planning/AUDIT.md)" -ge 8 && grep -q '261203-vdu' .planning/AUDIT.md && grep -q '261203-w05' .planning/AUDIT.md && grep -q '261203-w06' .planning/AUDIT.md && grep -q 'LLM-SPIKE.md' .planning/AUDIT.md</automated>
    Gate baselines:
    - `grep -c 'marked failed at startup' .planning/REQUIREMENTS.md` [HEAD=0 EXPECT>=1]
    - `grep -cE '<the three removed REQUIREMENTS phrases>' .planning/REQUIREMENTS.md` [HEAD=3 EXPECT==0]
    - `grep -cE '<the eight removed ROADMAP phrases>' .planning/ROADMAP.md` [HEAD=8 EXPECT==0]
    - `grep -c 'LLM-SPIKE.md' .planning/ROADMAP.md` [HEAD=0 EXPECT>=1]
    - `grep -c '1.110.2' .planning/ROADMAP.md` [HEAD=0 EXPECT>=1]
    - `grep -c '^### Phase [1-7]:' .planning/ROADMAP.md` [HEAD=7 EXPECT>=7 GUARD MUTATION: rewriting or dropping a phase section while editing its criteria]
    - `grep -c 'Plan: 1 of 10' .planning/STATE.md` [HEAD=1 EXPECT==0]
    - `grep -ci 'stopped.at: Phase 3 UI-SPEC approved' .planning/STATE.md` [HEAD=2 EXPECT==0]
    - `grep -c 'live spike before planning the runner' .planning/STATE.md` [HEAD=1 EXPECT==0]
    - `grep -c '03-VERIFICATION.md' .planning/STATE.md` [HEAD=0 EXPECT>=1]
    - `grep -c 'MessageLine.tsx' .planning/STATE.md` [HEAD=0 EXPECT>=1]
    - `grep -c 'valuation.ts:61' .planning/STATE.md` [HEAD=0 EXPECT>=1]
    - `grep -c 'StarletteDeprecationWarning' .planning/STATE.md` [HEAD=0 EXPECT>=1]
    - `grep -c 'LLM-SPIKE.md' .planning/STATE.md` [HEAD=0 EXPECT>=1]
    - `grep -c '1.110.2' .planning/STATE.md` [HEAD=0 EXPECT>=1]
    - `grep -c '^| 261203-vdu\|^| 261203-w06' .planning/STATE.md` [HEAD=2 EXPECT>=2 GUARD MUTATION: editing or rewriting the Quick Tasks Completed table]
    - `grep -c 'Status (2026-12-03)' .planning/AUDIT.md` [HEAD=0 EXPECT>=1]
    - `grep -c '^## ' .planning/AUDIT.md` [HEAD=7 EXPECT>=8]
    - `grep -c '261203-w05' .planning/AUDIT.md` [HEAD=0 EXPECT>=1]
    - `grep -c 'LLM-SPIKE.md' .planning/AUDIT.md` [HEAD=0 EXPECT>=1]
  </verify>
  <done>REQUIREMENTS and ROADMAP match the cuts with phase structure unchanged; STATE shows Phase 3 executed and verified with human UAT pending, the spike settled, and the audit follow-ups, with the Quick Tasks table untouched; AUDIT ends with the status section; one commit containing exactly these four files.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| docs -> later agents | PLAN.md and the tracking docs are the contract later planners and executors follow; no runtime code changes here |

## STRIDE Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation Plan |
|-----------|----------|-----------|----------|-------------|-----------------|
| T-weh-01 | Tampering | planning/PLAN.md | medium | mitigate | Edits are limited to named sentences; Task 2 gates assert the four-write journal, the same-ID 409 and the active-chat 409 rules are still present, so a cut cannot silently remove a rule the user kept |
| T-weh-02 | Information Disclosure | .planning/research/LLM-SPIKE.md | medium | mitigate | Record settings and results only, no keys or raw bodies; Task 2 gate rejects any `sk-or-` string |
| T-weh-03 | Tampering | git index | low | mitigate | Stage by explicit path only so untracked state.json, ui-reviews and the concurrent executor's frontend/test files never enter these commits |
| T-weh-SC | Tampering | npm/pip/cargo installs | low | accept | No package is installed by this plan |
</threat_model>

<verification>
- All three task `<automated>` chains pass from the repo root.
- `git show --stat HEAD~2..HEAD` lists only planning/PLAN.md, .planning/research/LLM-SPIKE.md, .planning/REQUIREMENTS.md, .planning/ROADMAP.md, .planning/STATE.md and .planning/AUDIT.md.
- No file under backend/, frontend/ or test/ is changed by this task.
</verification>

<success_criteria>
- The four scope cuts, `invalid_quantity` and `max_tokens` are in planning/PLAN.md, with the replacement startup rule worded as the user gave it.
- `chat_revision` is documented as reserved in the schema, the `feed_status` payload and `GET /api/chat`.
- The spike is recorded and referenced from ROADMAP and STATE.
- STATE.md routes the next `/gsd-next` to the Phase 3 human UAT checks.
- AUDIT.md shows what is done and what remains.
</success_criteria>

<output>
Create `.planning/quick/261203-weh-docs-scope-cuts-invalid-quantity-code-ll/261203-weh-SUMMARY.md` when done
</output>
