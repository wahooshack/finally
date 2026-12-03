---
phase: 03-trading
plan: 08
subsystem: testing
tags: [pytest, playwright, docker, error-contract, layout, fastapi, next]

requires:
  - phase: 03-trading
    provides: "Trade route, portfolio route, trade bar, Positions table, Sell all (plans 03-01 to 03-07, 03-09, 03-10)"
provides:
  - "PLAT-04 sweep: 26 parametrized cases proving every API error is JSON with one string detail and the PLAN status"
  - "Measured evidence for the three UI-SPEC layout backstops (trade message, Positions columns, header)"
  - "backend/CLAUDE.md describing the trade route, check order, texts, capture_quote, apply_trade, insert_watch_row, value_portfolio and GET /api/portfolio as built"
  - "Phase 3 acceptance run on the code and on the real image, plus the finally-review-03 review container"
affects: [04-portfolio-insight, 05-ai-copilot, 07-hardening-and-delivery]

actuals:
  tokens: 6800
  tasks: 2
  commits: 3
plan_head_before: b931728429db13a26041a06699da6de7c29b5166
plan_head_after: a92adaf4cb0d8e8b4cdcc0e59fb48def556cd118

tech-stack:
  added: []
  patterns:
    - "Layout backstops are measured with getBoundingClientRect, scrollWidth/clientWidth and Range line boxes on a paused fake clock"

key-files:
  created:
    - backend/tests/api/test_error_contract.py
    - test/tests/trade-layout.spec.ts
  modified:
    - backend/CLAUDE.md
    - frontend/components/PositionRow.tsx
    - frontend/components/PositionsPanel.tsx

key-decisions:
  - "The Sell all cell has no side padding and the Qty / Avg column is a fixed 88px; the ticker keeps its designed ellipsis with a title"
  - "Header backstop is shown in two states (Connected, Degraded Simulator; then Reconnecting) because the feed reads Unknown while not Connected, so those words never appear together"

requirements-completed: [PLAT-04, TRADE-01, TRADE-02, TRADE-03, TRADE-04, PORT-01, PORT-02, WATCH-03, WATCH-06, UI-05]

coverage:
  - id: D1
    description: "Every API error on every route is JSON with exactly one string detail and the PLAN status"
    requirement: PLAT-04
    verification:
      - kind: unit
        ref: "backend/tests/api/test_error_contract.py (26 cases)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Layout backstops: 40px trade message region with the longest texts, five Positions columns at 378px, 40px header with 11-character amounts"
    requirement: UI-05
    verification:
      - kind: automated_ui
        ref: "test/tests/trade-layout.spec.ts (3 tests)"
        status: pass
    human_judgment: false
  - id: D3
    description: "backend/CLAUDE.md matches the built trading code"
    verification:
      - kind: other
        ref: "grep acceptance counts: stale sentences 0 and 0, apply_trade 3, ticker lookahead 1"
        status: pass
    human_judgment: false
  - id: D4
    description: "Phase 3 on the rebuilt image: container specs, smoke check, and the review container"
    verification:
      - kind: e2e
        ref: "bash test/run-container.sh; bash test/container-smoke.sh"
        status: pass
    human_judgment: true
    rationale: "Appearance and feel of the trade panel, Positions table, header and the 70 second stop/start are a judgment; the human check below is harvested at the end of the phase"

duration: 75min
completed: 2026-12-03
status: complete
---

# Phase 3 Plan 08: Error Contract, Layout Evidence and Phase Acceptance Summary

**26-case PLAT-04 error sweep over every route, measured layout evidence for the three UI-SPEC backstops (which exposed and fixed a 4px Positions overflow and a clipped 11-character quantity), updated backend notes, and a green full acceptance run on the code and on the rebuilt Docker image**

## Performance

- **Duration:** about 75 min
- **Completed:** 2026-12-03T21:00Z
- **Tasks:** 2
- **Files modified:** 5 (2 created, 3 modified)

## Accomplishments

- `backend/tests/api/test_error_contract.py`: 26 parametrized cases. Unknown API paths (3 paths x GET/POST/DELETE) and wrong methods on real paths (GET trade, DELETE portfolio, POST health, PUT watchlist) answer 404 `{"detail": "not found"}`; malformed JSON, a wrong-type ticker, raw NaN and a string quantity answer 422; a trade rejection answers 400; an absent watchlist entry 404; a reused request ID with another payload 409 on trade, watchlist add and watchlist remove; a held write lock 503 on the same three routes. Every case asserts the status, a JSON content type and a body whose only key is a `str` detail. It passed on the first run against the code of the earlier plans, so no route needed a fix.
- `backend/CLAUDE.md` now describes `POST /api/portfolio/trade` (fields, `StrictFloat` in `(0, 1e12]`, 200 keys, the seven 400 texts with their codes, check order, exact liquidation, average cost on buys only, the held-but-unwatched relist with one version bump), `GET /api/portfolio`, `ExecutionQuote` and `MarketData.capture_quote`, `apply_trade`, `insert_watch_row` and `value_portfolio`. The two sentences that assigned quote capture and the trade 400 mappings to a later phase are rewritten, and the ticker rule is given as `(?=.*[A-Z])[A-Z.]{1,10}` as `TICKER` in `fields.py` has it.
- `test/tests/trade-layout.spec.ts`: three tests, each measured on a paused fake clock with the fake stream.
  1. 1024 x 768: the longest 400 text (`The ABCDEFGHIJ quote is stale. Wait for a fresh price, then retry.`) and the longest 200 text (`Bought 12.12345678 ABCDEFGHIJ at 10,000.00. Added to watchlist.`) leave the message region at 40px, with neither the region nor its clamped text clipped, at most two lines, and the Buy button box identical before and after.
  2. 1440 x 900: one holding ABCDEFGHIJ, quantity 12.12345678, price 10,000.00: the Positions scroll body has `scrollWidth <= clientWidth` (378), the row is 40px with five cells, every cell line box is 20px, nothing but the ticker is truncated, and the ticker keeps its full-symbol title.
  3. 1024 x 768 with Total and Cash at `$999,999.99`: the 40px header has no overlap, nothing outside, nothing clipped and no wrap while Connected with `Degraded Simulator` and again while `Reconnecting`.
- The rebuilt image passes the container specs (155 passed, none skipped, so the restart and resilience specs ran) and the smoke check (`SMOKE OK`). The Trade and Positions panels are in it: the container run executes `trade.spec.ts` and `positions.spec.ts`, and the served page contains both panel titles.

## Task Commits

1. **Task 1: Error contract sweep and backend notes** - `4b9080d` (test)
2. **Task 2 fix: Positions row overflow found by the layout evidence** - `f4d8dde` (fix)
3. **Task 2: Layout evidence and acceptance run** - `a92adaf` (test)

**Plan metadata:** the SUMMARY commit that follows this file (docs).

## Files Created/Modified

- `backend/tests/api/test_error_contract.py` - PLAT-04 sweep over every route and status
- `backend/CLAUDE.md` - trading and portfolio notes as built
- `test/tests/trade-layout.spec.ts` - layout evidence for the three backstops
- `frontend/components/PositionRow.tsx` - Action cell without side padding
- `frontend/components/PositionsPanel.tsx` - Qty / Avg column fixed at 88px

## Run results (every command was run in this plan, on the code in this worktree)

| # | Command | Real summary line |
|---|---------|-------------------|
| 0 | `cd backend && uv run pytest tests/api/test_error_contract.py -q` | `26 passed, 27 warnings in 14.29s` |
| 1 | `bash test/run-local.sh trade-layout.spec.ts` | `3 passed (4.4s)` (after the fix below) |
| 2 | `cd backend && uv run pytest -q && uv run ruff check app tests` | `546 passed, 547 warnings in 16.54s`; `All checks passed!` |
| 3 | `npm --prefix frontend test && npm --prefix frontend run typecheck` | `Test Files 17 passed (17)`, `Tests 365 passed (365)`; typecheck: `Types generated successfully`, no `error TS` |
| 4 | `bash test/run-local.sh` | `2 skipped`, `153 passed (1.3m)` (the 2 skipped are `restart.spec.ts` and `resilience.spec.ts`, which skip when `E2E_LOCAL=1` and run in step 6) |
| 5 | `E2E_FIXTURE=1 bash test/run-local.sh` | `30 passed (42.7s)` |
| 6 | `bash test/run-container.sh` | `155 passed (1.7m)`, no skipped spec |
| 7 | `bash test/container-smoke.sh` | 17 `ok:` lines, last line `SMOKE OK` |

The first run of command 1 failed one test (see Deviations); the numbers above are from the run after the fix. Commands 2 to 7 were run after the fix.

## Phase 3 success criteria

| # | Criterion | Evidence (run in this plan) |
|---|-----------|-----------------------------|
| 1 | Buy fractional shares with an instant fill; cash, total, profit and Positions update and keep updating live | `backend/tests/api/test_trade.py::TestExecuted`, `backend/tests/portfolio/test_trading.py` (546 passed); `test/tests/trade.fixture.spec.ts` "buys and sells from the trade bar and reads each outcome", `portfolio-header.fixture.spec.ts` and `positions.fixture.spec.ts` "holdings show live values, profit..." (30 passed); the same specs without the fixture in `positions.spec.ts` and `trade.spec.ts` (155 passed in the container) |
| 2 | Partial sell, and Sell all closes the position exactly | `positions.fixture.spec.ts` "a partial sell keeps the row in place with the smaller quantity" and "Sell all after buying 0.1 and 0.2 closes the position exactly"; `test_trade.py` full-sell case (`position` null); `frontend` `trade.test.ts` (365 passed) |
| 3 | Rejected trade shows its reason inline in the check order and changes nothing; every API error is JSON with the PLAN status | `test_trade.py::TestRejected` (texts, stored 400, replay); `trade.fixture.spec.ts` "an untracked ticker stays enabled and gets the server's reason", "a stale quote pauses trading with its age"; `test_error_contract.py` (26 passed) |
| 4 | Remove a held ticker and its price and chart keep going; buying it again relists it in the same transaction; an unheld selected ticker falls back | `held.fixture.spec.ts` "a held ticker leaves the watchlist but keeps its position, stream and chart", "buying a held but unwatched ticker puts it back last without moving the chart", "selling the last share of an unwatched selected ticker switches the chart at once"; `test_trade.py::TestExecuted::test_held_but_unwatched_buy_relists_the_ticker_last`; `test_watchlist_mutations.py::TestRemoveSubscription::test_held_ticker_keeps_its_subscription` |
| 5 | A stale or unavailable held quote, even disconnected, keeps the holding labeled, blanks total and profit and disables trading | `positions.spec.ts` "an unavailable holding stays listed...", "a holding ages into Stale on the local clock while the stream is closed"; `portfolio-header.fixture.spec.ts` "total goes blank with a spoken reason when a holding is no longer fresh"; `trade.spec.ts` "a quote that ages past 60 s pauses trading while the stream is down"; `test_valuation.py` (null and stale rules) |

## Requirement evidence

| ID | Evidence |
|----|----------|
| PLAT-04 | `backend/tests/api/test_error_contract.py`, 26 passed; `test_errors.py` handlers |
| TRADE-01 | `test_trade.py::TestExecuted::test_buy_body_shape_and_values`; `trade.fixture.spec.ts` buy path |
| TRADE-02 | `test_trade.py::test_full_sell_answers_position_null`; `positions.fixture.spec.ts` Sell all and partial sell |
| TRADE-03 | `test_trade.py::TestRejected`; `trade.spec.ts` message cases; `trade-layout.spec.ts` test 1 (longest rejection fits) |
| TRADE-04 | `test_trade.py::test_held_but_unwatched_buy_relists_the_ticker_last`; `held.fixture.spec.ts` re-add |
| PORT-01 | `test_portfolio.py`, `test_valuation.py`; `portfolio-header.fixture.spec.ts`; `trade-layout.spec.ts` test 3 (header with 11-character Total and Cash) |
| PORT-02 | `positions.spec.ts`, `positions.fixture.spec.ts`; `trade-layout.spec.ts` test 2 (five columns at 1440 x 900) |
| WATCH-03 | `held.fixture.spec.ts`; `test_watchlist_mutations.py::TestRemoveSubscription` |
| WATCH-06 | `held.fixture.spec.ts` selection and chart fallback; `watchlist-remove.spec.ts` "removing the selected ticker selects the first listed one" |
| UI-05 | `trade.spec.ts` stale pause while the stream is down; `positions.spec.ts` ageing while the stream is closed; `header.spec.ts` "a fresh row ages to Stale while disconnected" |

## Review container (left running for the human check)

Started with the image just built, the example env file and its own named volume, on loopback only:

```bash
docker run -d --name finally-review-03 -v finally-review-03-data:/app/db -p 127.0.0.1:8004:8000 --env-file .env.example -e MASSIVE_API_KEY= -e LLM_MOCK=true finally
```

Remove it (and only it) with:

```bash
docker rm -f finally-review-03
docker volume rm finally-review-03-data
```

Checks: `docker port finally-review-03` printed `8000/tcp -> 127.0.0.1:8004`; `docker inspect -f '{{range .Mounts}}{{.Name}}:{{.Destination}}{{end}}' finally-review-03` printed `finally-review-03-data:/app/db`; `/api/health` answered `{"status":"ok","market_mode":"simulator","feed_status":"healthy",...}`. The containers `finally-review` and `finally-review-02` were not touched. Ports 8000, 8001 and 8010 to 8013 are free; no local uvicorn is left running.

### Human check (harvested at the end of the phase)

Open http://localhost:8004 at 1440 x 900 and at 1024 x 768. Buy and sell fractional shares by mouse and by keyboard only, use Sell all, remove a held ticker from the watchlist and buy it again, then stop the container for 70 seconds and start it again. Expected: Trade panel, message region, Positions table, Profit and header values look as in `03-UI-SPEC.md`; nothing overlaps, wraps or jumps; stale holdings say so and pause trading while the stream is down; after the restart the holdings show Unavailable until prices return, then everything is current again. Not performed by this executor; it is a judgment of appearance and feel.

## Decisions Made

- Fixed the two layout defects in the components rather than weakening the backstop: the spec text says the five columns fit with a 10-character ticker, an 11-character quantity and a 9-character price with no wrap and no horizontal scroll.
- The ticker keeps its designed ellipsis (UI-SPEC column table: "ellipsis with `title`"); the test asserts the title carries the full symbol rather than requiring the 10-character ticker to be unclipped, which would need a 78px ticker column the spec does not give.
- The header backstop is shown in two consecutive states, because the feed word reads Unknown whenever the connection is not Connected, so `Reconnecting` and `Degraded` cannot be on screen together.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Sell all button overflowed the 378px Positions body by 4px**
- **Found during:** Task 2 (first run of `trade-layout.spec.ts`, test 2: `scrollWidth` 382 > `clientWidth` 378)
- **Issue:** Root cause measured with a probe (removed afterwards): the only element past the body edge was `position-sell-all-ABCDEFGHIJ`, left 318, right 382. The 64px button sits in a 64px Action column whose cell carried the shared `px-1` padding, so it started 4px in and stuck out 4px. Introduced by 03-10.
- **Fix:** the Action cell uses a padding-free `FLUSH` class, so the button fills its column exactly (right edge 378).
- **Files modified:** `frontend/components/PositionRow.tsx` (outside this plan's `files_modified`)
- **Verification:** probe then showed `scroll` 378, `client` 378; `trade-layout.spec.ts` passes
- **Committed in:** `f4d8dde`

**2. [Rule 1 - Bug] An 11-character quantity was ellipsised in the Qty / Avg column**
- **Found during:** Task 2 (second failure of the same test, after fix 1)
- **Issue:** the three auto columns shared 250px equally (83.3px, 75.3px content) while `12.12345678` needs 77.3px, so it was truncated by 2px, against the UI-SPEC rule that numbers never truncate. The planned column budget ignored the 8px of cell padding per column. Measured natural widths: price 63.3px, P&L 70.3px, average cost 56.3px.
- **Fix:** the Qty / Avg column is a fixed 88px (80px content); price and P&L share the remaining 162px (73px content, above their 63.3px and 70.3px needs).
- **Files modified:** `frontend/components/PositionsPanel.tsx` (outside this plan's `files_modified`)
- **Verification:** `trade-layout.spec.ts` 3 passed; full suites afterwards (rows 4 to 7 above)
- **Committed in:** `f4d8dde`

---

**Total deviations:** 2 auto-fixed (2 Rule 1 bugs), both in frontend files outside `files_modified`, found by the evidence this plan was written to produce.
**Impact on plan:** none on scope; both fixes were needed for the third backstop truth to hold. Compact mode (630px) is unchanged apart from the fixed Qty column.

## Issues Encountered

- `bash test/run-local.sh` built the venv and the frontend on first use, which exceeded the foreground time limit once; the run was left to finish and its output read afterwards.
- The test sweep needed no production fix: every route already answered as PLAT-04 requires.

## Known Stubs

None.

## Threat Flags

None. T-03-19: the sweep asserts one string `detail` per error and the 500 text stays fixed. T-03-20: the review container is bound to `127.0.0.1:8004` and mounts only `finally-review-03-data`, both checked above. T-03-SC: no dependency was added.

## Next Phase Readiness

Phase 3 is demonstrated on the code and on the real image. Remaining for the phase: the human check above on `finally-review-03`. The container and its volume stay until the developer removes them with the two commands above.

---
*Phase: 03-trading*
*Completed: 2026-12-03*

## Self-Check: PASSED

All three created or modified files exist, and commits 4b9080d, f4d8dde, a92adaf and 6ffc9a9 are on this branch.
