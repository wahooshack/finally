---
phase: 01-live-watchlist
verified: 2026-11-30T07:10:00Z
status: human_needed
score: 5/5 must-haves verified
covered_files:
  - ".dockerignore"
  - ".env.example"
  - ".planning/phases/01-live-watchlist/01-01-PLAN.md"
  - ".planning/phases/01-live-watchlist/01-01-SUMMARY.md"
  - ".planning/phases/01-live-watchlist/01-02-PLAN.md"
  - ".planning/phases/01-live-watchlist/01-02-SUMMARY.md"
  - ".planning/phases/01-live-watchlist/01-03-PLAN.md"
  - ".planning/phases/01-live-watchlist/01-03-SUMMARY.md"
  - ".planning/phases/01-live-watchlist/01-04-PLAN.md"
  - ".planning/phases/01-live-watchlist/01-04-SUMMARY.md"
  - ".planning/phases/01-live-watchlist/01-05-PLAN.md"
  - ".planning/phases/01-live-watchlist/01-05-SUMMARY.md"
  - ".planning/phases/01-live-watchlist/01-06-PLAN.md"
  - ".planning/phases/01-live-watchlist/01-06-SUMMARY.md"
  - ".planning/phases/01-live-watchlist/01-07-PLAN.md"
  - ".planning/phases/01-live-watchlist/01-07-SUMMARY.md"
  - ".planning/phases/01-live-watchlist/01-08-PLAN.md"
  - ".planning/phases/01-live-watchlist/01-08-SUMMARY.md"
  - ".planning/phases/01-live-watchlist/01-09-PLAN.md"
  - ".planning/phases/01-live-watchlist/01-09-SUMMARY.md"
  - ".planning/phases/01-live-watchlist/01-10-PLAN.md"
  - ".planning/phases/01-live-watchlist/01-10-SUMMARY.md"
  - "Dockerfile"
  - "README.md"
  - "backend/app/api/errors.py"
  - "backend/app/api/health.py"
  - "backend/app/api/watchlist.py"
  - "backend/app/db/core.py"
  - "backend/app/db/schema.sql"
  - "backend/app/main.py"
  - "backend/app/market/cache.py"
  - "backend/app/market/freshness.py"
  - "backend/app/market/quotes.py"
  - "backend/app/market/service.py"
  - "backend/app/market/simulator.py"
  - "backend/app/market/stream.py"
  - "frontend/app/page.tsx"
  - "frontend/components/Banner.tsx"
  - "frontend/components/Header.tsx"
  - "frontend/components/WatchlistPanel.tsx"
  - "frontend/components/WatchlistRow.tsx"
  - "frontend/lib/age.ts"
  - "frontend/lib/connection.ts"
  - "frontend/lib/flash.ts"
  - "frontend/lib/market-store.ts"
  - "frontend/lib/quote-status.ts"
  - "frontend/lib/stream-client.ts"
  - "test/container-smoke.sh"
  - "test/run-container.sh"
  - "test/tests/fresh-start.spec.ts"
  - "test/tests/resilience.spec.ts"
covered_digest: "v4:sha256:0a7c2e53555618694fee49fc7fa12bd19f0033888e40bf9717e99b31dd74db5b"
behavior_unverified: 0
overrides_applied: 0
human_verification:
  - test: "Open http://localhost:8002 (container finally-review) at 1440 x 900 and at 1024 x 768 and watch it for about a minute"
    expected: "Dense dark terminal in the CONTEXT layout; price flashes read as green up / red down with a triangle and fade smoothly over about 500 ms; the flash feel is pleasant, not strobing; header segments Connection, Feed and Source age are legible; nothing overlaps, wraps or jumps"
    why_human: "Appearance and the feel of an animation are judgments. Plan 01-10 declares this check human_judgment: true and the user has not done it. Automated evidence (below) covers geometry, colors, shapes and timing, not taste."
---

# Phase 1: Live Watchlist Verification Report

**Phase Goal:** As a trader, I want to open one container and watch live prices stream, so that I can see the market at a glance.
**Verified:** 2026-11-30T07:10:00Z
**Status:** human_needed
**Re-verification:** No, initial verification
**Mode:** MVP. The goal passes the user-story format (As a / I want to / so that). The outcome clause ("see the market at a glance") is observed in the live screenshots and the container specs.

All five ROADMAP success criteria are verified against the code and against a real container that I rebuilt and ran myself. The only open item is the human visual and flash-feel check from plan 01-10, which has not been done and is not marked done. No gap blocks the phase goal.

## Goal Achievement

### Observable Truths (ROADMAP success criteria, the contract)

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | Container at `http://localhost:8000` shows the 10 default tickers in PLAN order, prices streaming, each change flashing green/red with a non-color cue, then fading | VERIFIED (feel pending human) | Container run of `fresh-start.spec.ts`: ten `watchlist-row-*` in the order AAPL..NFLX, ten prices matching `^\d{1,3}(,\d{3})*\.\d{2}$`, price list changes within 15 s, a `data-flash` attribute mutation observed within 15 s on the real stream. Live screenshots of the review container at both sizes show up/down triangles and green/red tints on real prices. The fade over 500 ms, the triangle shape, and the reduced-motion variant are asserted in `rows.spec.ts` (fake stream, computed styles: tint not transparent at flash, transparent after 500 ms; tick opacity 0 after). Fade and color were not measured in the container; feel is the human item. |
| 2 | Every row shows source time and a `fresh`/`stale`/`unavailable` status; a ticker without a quote shows waiting; an aging quote turns stale without a price change | VERIFIED (fresh case in container; stale and waiting by fake-stream and backend tests only) | Container: all ten rows read `Fresh` with an `HH:MM:SS` source time (spec plus screenshots). Waiting (`Waiting` price, `Unavailable`, `--:--:--`) and aging to Stale after 61 s of page clock with no message are asserted in `rows.spec.ts` and `header.spec.ts` (Playwright fake clock and fake EventSource). Backend side: `backend/tests/market/test_stream.py::test_freshness_limit_gives_one_status_only_frame` and `test_tracked_ticker_without_quote_is_unavailable_in_ascending_order`; limits tested at the 60 s / 24 h boundaries in `test_freshness.py`. Stale and unavailable states were never exercised in the real container (the simulator always ticks). |
| 3 | Header shows connection, feed condition and source age separately; connection goes Reconnecting and back to Connected when the backend stops and returns, without reload | VERIFIED (in the container) | `resilience.spec.ts` against the container: `docker stop` then Reconnecting plus banner, Disconnected within 25 s plus second banner text, `docker start`, Connected within 30 s, window marker kept (no reload), `Healthy Simulator`, banner gone, AAPL price changes. Header DOM text from the live container at both sizes: `Connection | Connected | Feed | Healthy | Simulator | Source age | 0s`, header 40 px high, zero horizontal overflow. Timer rules (15 s limit not restarted by repeated errors, Unknown feed while not connected, one EventSource) are unit-tested in `connection.test.ts` and `header.spec.ts`. |
| 4 | Start on an empty volume has full schema and seed; repeated starts change nothing; `/api/health` reports market mode, feed status and session ID | VERIFIED (container: seed, restart, health; schema contents by pytest and one read-only inspection) | `container-smoke.sh` (my run): four health fields, `status` ok, `market_mode` simulator, uuid `session_id`, ticker/`added_at` list unchanged after `docker restart`, new `session_id` after restart. Read-only query inside `finally-review`: seven tables (`chat_messages, operation_requests, portfolio_snapshots, positions, trades, users_profile, watchlist`), one profile with cash 10000.0, state_version 0, chat_revision 0, ten watchlist rows with `added_at` 1 ms apart in PLAN order, journal mode `wal`. `test_core.py` covers idempotent second init, no re-seed after emptying the watchlist, and PLAN 7 constraints. |
| 5 | Published only on 127.0.0.1:8000, data in a named volume, image has no `.env`, `.env.example` documents every variable | VERIFIED | Smoke: `8000/tcp -> 127.0.0.1:8001` (script isolation port); `docker port finally-review` and `HostConfig.PortBindings` show `127.0.0.1` only; README run command and `run-container.sh` use `-p 127.0.0.1:8000:8000` and a named volume (`finally-review-data` mounted at `/app/db`). Independent of the smoke script (see WR-01): `docker history --no-trunc finally` captured into a variable has 0 matches for `OPENROUTER`, `API_KEY` or `.env`; `docker inspect` image env holds no key names; `find / -name '.env*'` inside `finally-review` printed no path (only permission-denied noise); `.dockerignore` has `**/.env*`; `git ls-files` lists only `.env.example`. `test_env_example.py` (in the 217) proves the four documented names equal the names the backend reads (`DB_PATH`, `MASSIVE_API_KEY`) plus the PLAN-5 names. The running user is uid 10001. |

**Score:** 5/5 truths verified, 0 present but behavior-unverified, 1 human item (visual feel, not a truth failure).

### Plan-level must-haves cross-checked (not part of the score)

| Source | Truth | Status | Evidence |
|--------|-------|--------|----------|
| 01-03 (backstop) | Smoke passes every check including `docker stop` under 5 s with an open stream | VERIFIED | My own `bash test/container-smoke.sh`: SMOKE OK, stop took 3516 ms |
| 01-10 (backstop) | Container shows ten tickers, flashes, statuses, header segments | VERIFIED | `run-container.sh fresh-start.spec.ts resilience.spec.ts`: 4 passed (24.1 s) |
| 01-10 (backstop) | Stop, Reconnecting, Disconnected, Connected again without reload | VERIFIED | `resilience.spec.ts` in the container, same run |
| 01-09 (backstop) | 40 px header single line at 1024 x 768 with the worst-case words | VERIFIED | `header.spec.ts` 1024 x 768 specs pass in the local run; real-stream header measured: 40 px, overflow 0, text on one row, both sizes |
| 01-09 (backstop) | Total and Cash slots on the same line with no wrap or truncation | VERIFIED | Same specs plus the real-stream measurement (`Total -- Cash --` on the line). The plan notes the check is re-run when Phase 3 fills amounts. |
| 01-08 | `feed_status` first, empty map when nothing tracked, 15 s heartbeat on wall time, JSON 404 under `/api` | VERIFIED | `test_stream.py` (15 tests), `test_errors.py`; live `curl` to `finally-review`: first event `event: feed_status` with five fields and `retry: 1000`, then a quote map with ten entries including `timestamp`; `GET /api/nope` gives `404 application/json {"detail":"not found"}` |
| 01-04 | One predicate, one injectable clock, inclusive limits, baseline kept | VERIFIED | `freshness.py`, `cache.py` read in full; `create_app` passes `clock` into `PriceCache(clock)` and into `init_db`; boundary tests in `test_freshness.py`, `test_cache.py` |
| 01-06 | Health has exactly four fields; watchlist has `state_version`, `feed_status` and ten items in `(added_at, ticker)` order with the 11 quote fields; held tickers registered at startup | VERIFIED | `test_health.py`, `test_watchlist.py`; live `/api/health` and `/api/watchlist` bodies match PLAN 8 shape; `read_tracked_tickers` is the UNION of watchlist and positions and `MarketData.start` registers it |
| 01-07, 01-09 prohibitions | No flash on stale; no Fresh word for server stale; no Connected/Healthy when nothing known; Simulator word shown | VERIFIED | `flashDirection` returns null unless status is fresh; `effectiveStatus` never upgrades; `shownFeed` returns `unknown` unless connected and a feed event arrived; Header shows the mode word; all covered by `flash.test.ts`, `quote-status.test.ts`, `connection.test.ts`, `rows.spec.ts`, `header.spec.ts` |

### Required Artifacts

`verify.artifacts` and `verify.key-links` were run on all ten plans. 9 of 10 plans pass entirely. The four misses are stale or invalid plan patterns, not missing wiring, each checked by hand:

| Artifact or link | Tool result | Manual check | Status |
|------------------|-------------|--------------|--------|
| 01-02 link `page.tsx` to watchlist API (pattern `api/watchlist`) | not found in `page.tsx` | Plan 01-05 moved the fetch into the panel: `frontend/components/WatchlistPanel.tsx` calls `fetch("/api/watchlist")` and `page.tsx` renders `<WatchlistPanel />` | WIRED (plan superseded) |
| 01-06 link `main.py` to `MarketData` (pattern `MarketData(`) | pattern is invalid RE2 | `backend/app/main.py:38` `market = MarketData(cache, source_factory(cache), read_tracked)`; lifespan calls `market.start()` and `market.stop()` | WIRED |
| 01-07 artifact `WatchlistRow.tsx` contains `data-flash` | missing pattern | The row sets it through `el.dataset.flash` (renders attribute `data-flash`); the specs observe the attribute on the real page | VERIFIED |
| All other artifacts and links | passed | | VERIFIED |

### Data-Flow Trace (Level 4)

| Artifact | Data variable | Source | Produces real data | Status |
|----------|---------------|--------|--------------------|--------|
| `WatchlistRow` price cell | `quotesStore[ticker].price` | `EventSource` frames from `price_events` over `market.sse_payload(snapshot)` over `PriceCache` written by the GBM simulator loop every 0.5 s; seeded first by `GET /api/watchlist` | Yes: prices differ between reads in the container run | FLOWING |
| `WatchlistRow` status and time | `status`, `quoted_at`, `fetched_at` | Same snapshot via the one `quote_status` predicate | Yes: `Fresh` and `HH:MM:SS` on all ten in the container | FLOWING |
| Header connection and feed | `connectionStore`, `feedStore` | `EventSource` open/error events and the named `feed_status` event | Yes: `Connected`, `Healthy Simulator` in the container, transitions in the resilience spec | FLOWING |
| Header source age | oldest `quoted_at` among listed tickers | `quotesStore` plus the one-second client clock | Yes: `0s` live | FLOWING |
| Header Total and Cash | none by design | D-03: fixed `--` until Phase 3 | n/a, intentional placeholder, no money shown | Not a stub (PLAN prohibition honored) |
| Panels Chart, Heatmap, P&L, Positions, Trades, Trade, AI Chat | none | D-02: shared "Not available yet" line; features belong to Phases 2 to 5 | n/a, intentional | Not a stub (scoped by ROADMAP) |

### Behavioral Spot-Checks and What I Ran

| Check | Command | Result | Status |
|-------|---------|--------|--------|
| Backend unit and API tests | `uv run --frozen pytest -q` in `backend/` | 217 passed | PASS |
| Backend lint | `uv run --frozen ruff check app tests` | All checks passed | PASS |
| Frontend unit tests | `npm --prefix frontend test` | 6 files, 50 passed | PASS |
| Frontend types | `npm --prefix frontend run typecheck` | exit 0 | PASS |
| Local browser suite | `bash test/run-local.sh` (port 8010, fake EventSource for most specs, real uvicorn behind them) | 40 passed, 1 skipped (resilience, container only by design) | PASS |
| Container smoke | `bash test/container-smoke.sh` (rebuilt image, port 8001) | all 13 checks ok, SMOKE OK, stop 3516 ms | PASS |
| Container browser specs | `bash test/run-container.sh fresh-start.spec.ts resilience.spec.ts` (rebuilt image, port 8000) | 4 passed (24.1 s) | PASS |
| Independent secret checks | `docker history --no-trunc finally` captured then grep; `docker inspect finally`; `docker exec finally-review find / -name '.env*'` | no match, no key names in env, no env file | PASS |
| Live contract probes on `finally-review` | `curl` health, watchlist, unknown API path, first 1.2 KB of the SSE stream; read-only sqlite query | PLAN 8 shapes, `feed_status` first, JSON 404, seed and schema as expected | PASS |
| Real-stream layout | One-off Chromium script (not part of the repo) on `finally-review` at 1440 x 900 and 1024 x 768 | Header 40 px, zero overflow, ten rows 48 px, no page scroll at either size, no list overflow; screenshots inspected: coherent dark layout, triangles and tints visible | PASS (automated; see human item) |

Not run: `npm --prefix frontend run build` on its own (the image build and `run-local.sh` both run the production export and succeeded). The smoke script's WR-01 weak check was supplemented by my independent secret checks above.

Cleanup: after my runs only `finally-review` (127.0.0.1:8002) and its volume remain from this project; no `finally-smoke` or `finally-e2e` container or volume; nothing listens on 8000, 8001 or 8010. Two unrelated containers from other projects (`prelegal-prelegal-1`, `pm-mvp-app-1`) exist in a stopped state; I did not touch them.

### Probe Execution

SKIPPED (no `scripts/*/tests/probe-*.sh` and the plans declare no probes).

### Requirements Coverage

All ten IDs in the ROADMAP Phase 1 line appear in the union of the plan `requirements` fields, and REQUIREMENTS.md maps exactly these ten to Phase 1. No orphans.

| Requirement | Source plans | Description | Status | Evidence |
|-------------|--------------|-------------|--------|----------|
| MKT-01 | 01-04, 01-06, 01-07, 01-10 | Source time and fresh/stale/unavailable from one predicate on one clock | SATISFIED | `freshness.py`, `quotes.py`, row UI; boundary tests; container rows Fresh with times |
| MKT-03 | 01-08, 01-10 | Quotes for all tracked tickers over SSE incl. no-quote tickers and status-only changes | SATISFIED | `price_events`, `MarketData.sse_payload`, `test_stream.py`; live stream carries all ten |
| MKT-04 | 01-08, 01-09, 01-10 | `feed_status` first and on change, 15 s heartbeat | SATISFIED | `stream.py`; heartbeat tests on a frozen market clock; live first event |
| PLAT-01 | 01-02, 01-10 | Empty volume gets schema and seed, repeats change nothing | SATISFIED | `init_db`; `test_core.py`; smoke restart check; read-only inspection |
| PLAT-03 | 01-06, 01-10 | `/api/health` market mode, feed status, session ID | SATISFIED | `health.py`; `test_health.py`; live body |
| WATCH-01 | 01-02, 01-05, 01-06, 01-07, 01-10 | Ten default tickers with live prices in PLAN order | SATISFIED | seed order; container spec order assertion; screenshots |
| WATCH-04 | 01-07, 01-10 | Flash green/red with a non-color cue, fading | SATISFIED in code and specs; feel is the human item | `flash.ts`, `WatchlistRow.tsx`, `globals.css`; `rows.spec.ts`; container `data-flash` observed |
| UI-02 | 01-09, 01-10 | Connection, feed condition, source age separately in the header | SATISFIED | `Header.tsx`; `header.spec.ts`; container resilience spec |
| DEL-01 | 01-03, 01-10 | One container, loopback 8000, named volume | SATISFIED | `Dockerfile`, README command, `run-container.sh`, port bindings and mount inspected |
| DEL-03 | 01-01, 01-03, 01-10 | Secrets never in the image; `.env.example` documents every variable | SATISFIED | independent checks above; `test_env_example.py` |

Note for the orchestrator: REQUIREMENTS.md already shows all ten as `[x]` and `Complete`. Plan 01-10 said no requirement is marked complete while container evidence is missing. Container evidence is now present; the sole remainder is the human visual check, which touches WATCH-04, WATCH-01 and UI-02 only for look and feel. Whether to keep them marked until the user answers is the orchestrator's decision.

Decision coverage (CONTEXT.md): 5 of 5 trackable decisions honored (`check.decision-coverage-verify`, non-blocking).

### Test Quality Audit

| Test file | Linked req | Active | Skipped | Circular | Assertion level | Verdict |
|-----------|-----------|--------|---------|----------|-----------------|---------|
| `backend/tests/market/test_stream.py` | MKT-03, MKT-04 | 15 | 0 | none | Value and ordering (event order, payloads, cadence on a controlled clock) | Sound |
| `backend/tests/market/test_freshness.py`, `test_cache.py`, `test_quotes.py` | MKT-01 | all | 0 | none | Value at exact boundaries | Sound |
| `backend/tests/db/test_core.py`, `api/test_health.py`, `api/test_watchlist.py`, `test_env_example.py` | PLAT-01, PLAT-03, WATCH-01, DEL-03 | all | 0 | none | Value and contract shape | Sound |
| `test/tests/fresh-start.spec.ts`, `resilience.spec.ts` | WATCH-01/04, UI-02, MKT-04 | 4 | 0 (resilience skips only under `E2E_LOCAL`, by design; it ran in the container) | none | Behavioral against a real container | Sound |
| `test/tests/rows.spec.ts`, `header.spec.ts`, `layout.spec.ts` | WATCH-04, MKT-01, UI-02 | 36 | 1 skipped overall is resilience locally | none | Value (computed styles, text, heights) but on a fake EventSource and fake clock | Sound for logic; not real-browser evidence for stale and waiting |

Disabled tests on requirements: 0. Circular patterns: 0 (no script writes expected values from the system under test). Insufficient assertions: 0.

### Anti-Patterns Found

None blocking. Grep for `TBD|FIXME|XXX|TODO|HACK|PLACEHOLDER` over backend app, frontend, test specs, scripts, Dockerfile and README returned no hits. The "Not available yet" panels and the `--` Total/Cash are decided placeholders (D-02, D-03), not stubs: they render fixed text and no data path is claimed.

### Open Code Review Findings (01-REVIEW.md, all 8 still `open`)

Judged against Phase 1 must-haves:

| Finding | Blocks a Phase 1 must-have? | Judgment |
|---------|-----------------------------|----------|
| WR-01 smoke secret check can pass vacuously (`grep -q && fail` under pipefail) | No | It weakens the evidence for criterion 5, so I re-proved the facts independently (captured history, image env, container-wide find): the key name and env files are absent. Recommend fixing the script before Phase 7 reuses it. |
| WR-02 `curl | grep -qi '<html'` can give a false SMOKE FAIL | No | Can only turn a healthy run red. It was green in my run and in the orchestrator's. |
| WR-03 EXIT trap deletes `finally-smoke` and its volume when the guard fires | No | Confined to the script's own names; no app data. |
| WR-04 simulator re-add reseeds with a random price while the baseline is retained (confirmed by reading `simulator.py:146-152`) | No for Phase 1, yes for Phase 2 | Phase 1 has no add or remove route. This will directly break Phase 2 success criterion 1 (MKT-02 after remove and re-add), so it must be fixed in Phase 2 planning. Carry it forward; it is not a Phase 1 gap. |
| IN-01 wrong method on a real API path returns 404 | No | PLAN lists no 405. |
| IN-02 unused re-exports in `cache.py` | No | Cleanup. |
| IN-03 E2E needs installed Google Chrome (`channel: "chrome"`) | No | The local and container runs here used Chrome. Document or switch before CI. |
| IN-04 `date +%s%N` GNU-only | No | Smoke is documented for Git Bash. |

### Honest Limits of the Evidence

- Proven in the real container: order, live changing prices, `data-flash` set on the real stream, Fresh status and source time on every row, Connected / Healthy / Simulator, the stop, Reconnecting, Disconnected, recovery cycle, health, seed and restart stability, port binding, volume, secret absence, JSON 404, `feed_status`-first stream.
- Proven only by fake-stream browser specs or backend tests (not in the container): Stale after 60 s without a message, Waiting and Unavailable rows, flash fade timing and color values, reduced-motion behavior, worst-case header words at 1024 x 768 (Degraded, Unknown), banner height, backend status-only frames, heartbeat cadence. Logic is covered by tests that fail if the rule changes; real-browser rendering of these states was not exercised.
- Not exercised anywhere: Assumptions A2 (missing `--env-file` error text), A5 (CRLF env values), A6 (Docker VM clock drift), per the 01-10 summary. None blocks a success criterion.
- Not done by me or by anyone: the human visual check.

### Human Verification Required

#### 1. Visual density and flash feel in the container

**Test:** Open http://localhost:8002 (the running `finally-review` container, 127.0.0.1 only) at 1440 x 900, then at 1024 x 768. Watch the watchlist for about a minute.
**Expected:** Dense dark Bloomberg-style layout per the CONTEXT and UI-SPEC; green and red flashes with a visible triangle that fade smoothly in about 500 ms and read as pleasant, not noisy; the three header segments are legible; no overlap, wrap or layout jump.
**Why human:** Appearance and animation feel are judgments. My screenshots at both sizes and the geometric measurements look correct (header 40 px, rows 48 px, no overflow, no page scroll), but that is not the user's acceptance.

Cleanup after the check: `docker rm -f finally-review` then `docker volume rm finally-review-data`.

### Gaps Summary

No gaps. All five ROADMAP success criteria and all ten requirement IDs are backed by code I read, tests I ran, and a container I rebuilt and exercised. Status is `human_needed` solely because the plan-declared human visual and flash-feel check is open. WR-04 must be handled when Phase 2 is planned.

---

_Verified: 2026-11-30T07:10:00Z_
_Verifier: Claude (gsd-verifier)_
