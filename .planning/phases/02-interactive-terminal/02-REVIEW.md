---
phase: 02-interactive-terminal
reviewed: 2026-12-01T15:23:18Z
depth: standard
files_reviewed: 80
files_reviewed_list:
  - backend/app/api/errors.py
  - backend/app/api/fields.py
  - backend/app/api/local_only.py
  - backend/app/api/watchlist.py
  - backend/app/db/core.py
  - backend/app/db/mutations.py
  - backend/app/main.py
  - backend/app/market/clock.py
  - backend/app/market/service.py
  - backend/app/market/simulator.py
  - backend/tests/api/test_errors.py
  - backend/tests/api/test_health.py
  - backend/tests/api/test_local_only.py
  - backend/tests/api/test_session_baseline.py
  - backend/tests/api/test_stream_route.py
  - backend/tests/api/test_watchlist.py
  - backend/tests/api/test_watchlist_mutations.py
  - backend/tests/client.py
  - backend/tests/db/test_mutations.py
  - backend/tests/e2e_support/__init__.py
  - backend/tests/e2e_support/app.py
  - backend/tests/e2e_support/test_app.py
  - backend/tests/market/test_service_reconcile.py
  - backend/tests/market/test_simulator.py
  - backend/tests/market/test_simulator_source.py
  - backend/tests/test_main.py
  - frontend/app/globals.css
  - frontend/app/page.tsx
  - frontend/components/AddForm.tsx
  - frontend/components/ChartHeader.tsx
  - frontend/components/ChartPanel.tsx
  - frontend/components/Header.tsx
  - frontend/components/MessageLine.tsx
  - frontend/components/Panel.tsx
  - frontend/components/PriceChart.tsx
  - frontend/components/QuoteState.tsx
  - frontend/components/RemoveButton.tsx
  - frontend/components/RestartStrip.tsx
  - frontend/components/Sparkline.tsx
  - frontend/components/WatchlistPanel.tsx
  - frontend/components/WatchlistRow.tsx
  - frontend/components/quote-cells.ts
  - frontend/components/status-words.ts
  - frontend/lib/chart-theme.ts
  - frontend/lib/chart-view.test.ts
  - frontend/lib/chart-view.ts
  - frontend/lib/format.test.ts
  - frontend/lib/format.ts
  - frontend/lib/frame.test.ts
  - frontend/lib/frame.ts
  - frontend/lib/live-quote.ts
  - frontend/lib/market-store.ts
  - frontend/lib/restart.test.ts
  - frontend/lib/restart.ts
  - frontend/lib/series.test.ts
  - frontend/lib/series.ts
  - frontend/lib/stream-client.ts
  - frontend/lib/ticker.test.ts
  - frontend/lib/ticker.ts
  - frontend/lib/watchlist-state.test.ts
  - frontend/lib/watchlist-state.ts
  - frontend/lib/watchlist-sync.test.ts
  - frontend/lib/watchlist-sync.ts
  - frontend/package.json
  - test/container-smoke.sh
  - test/playwright.config.ts
  - test/run-local.sh
  - test/tests/chart.spec.ts
  - test/tests/degraded.fixture.spec.ts
  - test/tests/fake-server.ts
  - test/tests/layout.spec.ts
  - test/tests/restart-notice.spec.ts
  - test/tests/restart.spec.ts
  - test/tests/rows.spec.ts
  - test/tests/session-change.spec.ts
  - test/tests/sparkline.spec.ts
  - test/tests/tab-sync.spec.ts
  - test/tests/watchlist-add.spec.ts
  - test/tests/watchlist-edit.spec.ts
  - test/tests/watchlist-remove.spec.ts
findings:
  critical: 0
  warning: 7
  info: 7
  total: 14
  necessity: 0
status: issues_found
---

# Phase 02: Code Review Report

**Reviewed:** 2026-12-01T15:23:18Z
**Depth:** standard
**Files Reviewed:** 80
**Status:** issues_found

## Summary

I read every production file in scope in full. I read the tests and specs for what they claim to prove. I ran throwaway probes against the real app through `TestClient` (script at `C:/Users/u6049/AppData/Local/Temp/claude/1fd475109a6c3144/1bcbaa24-d471-4d5c-abcb-4b7ed5fc5525/scratchpad/probe.py`). **I ran no test suites** (no pytest, no vitest, no Playwright, no `test/run-*.sh`), so nothing here says whether the existing tests pass. The git file list also included `test/tests/header.spec.ts`, `fake-stream.ts`, `fresh-start.spec.ts` and `resilience.spec.ts`; the dispatch scope did not list them, but I read the `header.spec.ts` and `rows.spec.ts` clock setup for WR-05.

The transaction core is sound. `run_mutation` takes `BEGIN IMMEDIATE`, checks request identity first, and stores the response in the same transaction. It rolls back on any exception and replays stored 404s. The reconcile loop has no lost-wakeup race: `clear()` runs before the DB read, and a commit always precedes its nudge. Cancellation is not swallowed. `watchlist-sync.ts` converges after reordered, duplicate or older GET answers. I found no case where a pending announcement is lost or stuck within one mount.

The defects are mostly at the contract edges:
- A ticker that the API accepts but the browser can never delete (WR-01).
- A PLAN rule that DELETE does not enforce (WR-02).
- A chart series that outgrows the buffer cap (WR-03).
- A test setup that can fail on a slow machine (WR-05).

## Warnings

### WR-01: Tickers `.` and `..` can be added but never removed

**File:** `backend/app/api/fields.py:10-18`, `frontend/lib/ticker.ts:1`, `frontend/lib/watchlist-sync.ts:292`
**Issue:** The regex `[A-Z.]{1,10}` accepts a ticker made only of dots. `POST /api/watchlist {"ticker":"."}` returned 200 and `status: added` in my probe.
- `removeTicker` sends `DELETE /api/watchlist/.?request_id=...`. Browsers and the WHATWG URL parser drop the dot segment, and `encodeURIComponent` does not escape `.`. The request therefore arrives as `/api/watchlist/` for `.` and `/api/` for `..`.
- Both fall through to the catch-all not-found router and return 404 `not found`. My probe showed 404 for the normalised form. `httpx` normalised the literal dot too, so I could not send the raw form.
- The UI then treats the 404 as "was already removed" (`watchlist-sync.ts:303`), refetches, and the row stays.
- Failure scenario: a user types `.` and presses Add. A permanent, unremovable row appears. It is also tracked and subscribed forever.
- The frontend `FORMAT` regex accepts it as well.

**Fix:** Require a letter in the ticker and reject the two dot segments. This is stricter than the regex in PLAN §8, so amend PLAN to match. In `normalize_ticker` and `ticker.ts`:
```python
if TICKER.fullmatch(ticker) is None or ticker in {".", ".."}:
    raise ValueError("must be 1 to 10 letters or dots")
```
For example `^(?=.*[A-Z])[A-Z.]{1,10}$` also stops `....`, which is harmless but useless.

### WR-02: DELETE ignores unknown query parameters (PLAN §8 requires 422)

**File:** `backend/app/api/watchlist.py:71-72`
**Issue:** PLAN §8 says unknown fields produce 422. The POST body forbids extras. The DELETE handler declares only `ticker` and `request_id`, and FastAPI ignores any other query key. My probe: `DELETE /api/watchlist/AAPL?request_id=<uuid>&bogus=1` returned 200 and removed AAPL.
- The payload hash covers only `ticker`, so `?request_id=X&x=1` and `?request_id=X` replay as the same request.
- No test covers this. The `extra-field` case in `test_watchlist_mutations.py:198` is body-only.

**Fix:** Reject undeclared keys with a small dependency that reads `request.query_params`. Add a test in `test_watchlist_mutations.py` for `?bogus=1` returning 422 with no row written.

### WR-03: `PriceChart` series grows past the 1,000-point buffer cap

**File:** `frontend/components/PriceChart.tsx:199-207`
**Issue:** `Sparkline.tsx:65` handles `change.trimmed` by redrawing from the buffer. `PriceChart` ignores it and only calls `series.update()`. The buffer is capped at 1,000 points (`series.ts:29-30`), but the chart's own series holds every point since mount.
- It grows without limit in a long-lived terminal tab.
- Selecting another ticker and back calls `load()`, so the chart then shows 1,000 points where it showed more before. The two views disagree.
- `data-point-count` reports the buffer length, so the E2E attribute cannot see this. No spec exercises the cap.

**Fix:** In the listener, `if (change.kind === "update" && change.trimmed) return load();`. This matches the sparkline, and a trimmed update happens at most once per second. Add a `chart.spec.ts` case that drives 1,001 distinct seconds.

### WR-04: `LocalOnly` does not validate the port part of `Host`

**File:** `backend/app/api/local_only.py:37`
**Issue:** `host.partition(":")[0]` accepts anything after the first colon. In my probe, `localhost:abc`, `localhost:8000@evil.com` and `localhost:80:80` all returned 200.
- Browsers cannot send such a Host header, so this is not exploitable from a page. It does contradict "(any port)" in PLAN §2 and the docstring.
- For `localhost:8000@evil.com`, the Origin comparison uses the same malformed string, so `Origin: http://localhost:8000@evil.com` passes too.
- `test_local_only.py` `BAD_HOSTS` has no such case.

**Fix:**
```python
HOST = re.compile(r"(localhost|127\.0\.0\.1)(:\d{1,5})?")
if HOST.fullmatch(host) is None: return error_response(400, "invalid host")
```
Add `localhost:abc` and `localhost:80@evil.com` to `BAD_HOSTS`.

### WR-05: `header`, `rows`, `session-change` and `watchlist-add` specs race a running fake clock (the known flake is a real defect)

**File:** `test/tests/header.spec.ts:37-41`, `test/tests/rows.spec.ts:29-33`, `test/tests/session-change.spec.ts:32`, `test/tests/watchlist-add.spec.ts:31`
**Issue:** These specs call `page.clock.install({time: T0})` and then `page.goto("/")` and wait for the first row to be visible. Only after that do they call `page.clock.pauseAt("…15:00:01.000Z")`, which is T0 plus 1 s.
- `install` leaves the fake clock running in real time. Playwright's `ClockController.pauseAt` ends in `_innerFastForwardTo`, which throws `Cannot fast-forward to the past` when the fake time has already passed the target (`test/node_modules/playwright-core/lib/coreBundle.js`).
- Whenever goto, hydration, the list fetch and the creation of 10 charts take more than about 1,000 ms of wall time, `pauseAt` throws before any assertion runs. That is a cold start, a loaded CI host, or the first test of a worker.
- `chart.spec.ts:61`, `restart-notice.spec.ts:47` and `tab-sync.spec.ts:30` use a target 10 s out and do not have the problem.
- I did not reproduce the flake by running the suite; this is from reading the clock implementation.

**Fix:** Use the same margin, for example pause at T0 plus 10 s. If the 1 s offset matters for exact ages, derive the offsets from `NOW`. Alternatively call `pauseAt(T0)` straight after `install` and before `goto`, and drive timers with `runFor`.

### WR-06: Retry loop can start after unmount (`active === null` matches itself)

**File:** `frontend/lib/watchlist-sync.ts:94-104, 154-158`
**Issue:** The cleanup sets `active = null`. In `get()`, `const mount = active` is also `null` when `get()` starts after cleanup. The check `mount !== active` is then false, so the stale `get()` is not dropped. It writes the store, seeds quotes, and on failure arms `ensureRetry()`. That timer re-runs `get()` every 3 s with the same null-equals-null result and never stops.
- Reachable path: `addTicker` or `removeTicker` answers after unmount, then `afterAdd` or `afterRemove` calls `void refetch()`.
- Production has no unmount of the single page. This does matter for tests and HMR. The unit test file runs many mounts in one module, and any leaked timer or write lands in the next mount's state.

**Fix:** Make the guard explicit with `if (active === null || mount !== active) return;` in `get()`, and do the same in `refetch()` and `ensureRetry()`.

### WR-07: `startWatchlist` resets `generation` to 0, so a mutation from an older mount passes the `track` guard

**File:** `frontend/lib/watchlist-sync.ts:31-41, 152, 239-243`
**Issue:** `watchlistStore.set(INITIAL)` rewinds `generation` to 0 on every mount. `track` drops answers only when `generation !== sentIn`.
- A mutation sent in a previous mount with `sentIn === 0` is queued into the new mount's `waiting` when it answers late.
- Its version then lifts `highestSeen`, which can trigger a spurious refetch and an announcement about a list the new mount never showed.
- `hold()` has the same weakness. After `inFlight.clear()`, the old closure's release can decrement a count the new mount owns.

**Fix:** Keep one monotonic module counter and use `generation: ++counter` in the initial state, or store `mount` in `Pending` and ignore entries from other mounts.

## Info

### IN-01: Identical consecutive other-tab announcements are not re-announced

**File:** `frontend/lib/watchlist-sync.ts:131-134`, `frontend/components/WatchlistPanel.tsx:80`
**Issue:** `announcement` is cleared only at the start of the user's own add or remove. A second other-tab change produces the same text, `"Watchlist updated in another tab."`. The state does not change, so the `role="status"` region does not announce it.
**Fix:** Clear the announcement before setting a new one, or key the region on a counter.

### IN-02: Other-tab message can overwrite this tab's own error message

**File:** `frontend/lib/watchlist-sync.ts:131-133`
**Issue:** `if (change.message) settled.message = change.message;` replaces an unrelated add or remove error that is still on screen.
**Fix:** Only set it when `settled.message === null`.

### IN-03: Non-ASCII letters fold into valid tickers

**File:** `backend/app/api/fields.py:15`
**Issue:** `str.upper()` is Unicode-aware, so `ß` posts as `SS` (probe: 200 and `ticker: "SS"`). `ſ`, `ı` and `ﬁ` fold the same way. PLAN says "uppercased then match `^[A-Z.]{1,10}$`", so this is arguably within the letter of the spec. The result is that a request for one symbol silently adds another.
**Fix:** Reject non-ASCII first, for example `value.isascii()`, then upper-case. The frontend `toUpperCase` has the same fold, so mirror the check.

### IN-04: 503 text and the "never the input" claim are slightly off

**File:** `backend/app/api/errors.py:19-22, 36-40`
**Issue:**
- The 503 handler also covers GET routes (`read_watchlist`, which uses a bare `BEGIN`). The message "retry with the same request id" is meaningless for a GET. A BUSY on that read is very unlikely in WAL mode.
- The docstring says validation errors never echo the input. Pydantic's UUID message includes one character of it. My probe returned `…found \`S\` at 1`. It leaks at most one character per request and is not a security issue, but the docstring and `test_errors.py` overstate it.

**Fix:** Use a neutral 503 text, or branch on method. Soften the docstring, or map UUID errors to a fixed string.

### IN-05: Reconcile calls have no timeout

**File:** `backend/app/market/service.py:88-95`
**Issue:** `await call(ticker)` is not bounded. The two real sources only mutate memory, so this cannot hang today. A future source that awaits the network would stall the whole loop while `feed_status` stays at the source's value, because `_reconcile_failed` is set only on exceptions.
**Fix:** If one is ever added, wrap the call in `asyncio.timeout(...)` and count the timeout as a failure.

### IN-06: Sparkline does a full redraw once per second per row at the cap

**File:** `frontend/components/Sparkline.tsx:65`, `frontend/lib/series.ts:29-30`
**Issue:** Once a buffer holds 1,000 points, every new second marks the update as `trimmed`. Each of the 10 sparklines then runs `points.map(toData)`, `setData(1000)` and `fitContent`, and `appendPoint` copies the array again. That is correct, and it is about 10k allocations a second after roughly 17 minutes. Performance is out of v1 scope, so this is noted only. A sliding window via `update()` plus occasional `setData` would avoid it.
**Fix:** None required for v1.

### IN-07: Small accessibility inaccuracies

**File:** `frontend/components/AddForm.tsx:235,264`, `frontend/components/Header.tsx:30`
**Issue:**
- `AddForm.tsx`: `aria-invalid` is true for any `from === "add"` message, including the informational "already on the watchlist" and a network failure. The input is also cleared in that case.
- `Header.tsx:30`: `aria-label` on a plain `<span>` (the Total and Cash slots) is ignored by most assistive technology.

**Fix:** Set `aria-invalid` only for `tone === "error"` messages. Use `role="status"` or visually hidden text in the header slots.

---

## Answers to the areas asked about

1. **`watchlist-sync.ts`:**
   - Within one mount there is no lost or stuck announcement. Version-0 entries from network failures and 404s settle on the next accepted GET. Equal-version answers are accepted, which is what settles entries pushed after their version was already applied. The `advanced` tail stops after one extra GET, because `before.version` has caught up by then.
   - Restart clears `waiting` and `highestSeen`, bumps the generation, and `track` drops answers sent before it.
   - The attribution window is correct. `own` is built from `waiting` plus `inFlight` before `settleWaiting` runs.
   - The real hazards are WR-06, WR-07, IN-01 and IN-02.
2. **`mutations.py` and `errors.py`:** boundaries and replay are correct. Only `SQLITE_BUSY` becomes 503, and the non-BUSY re-raise ends as 500. GET routes can reach the 503 handler in theory (IN-04). The `added_at` guard and `ms_from_iso` check out, and I found no millisecond-truncation bug.
3. **`service.py`:** no race with `nudge`. `stop()` cancels the loop before the source, a second `stop()` is safe, and `CancelledError` is not caught anywhere in the loop or `_apply`. I found no defect beyond IN-05.
4. **`local_only.py`:** WR-04. Scheme is ignored in the Origin comparison (`https://localhost:8000` passes with Host `localhost:8000`), which is harmless. The `null` origin, a trailing-slash origin and a foreign port all give 403. The websocket and lifespan scopes bypass the guard, and the app has no websocket routes, so that is harmless.
5. **DELETE route:** WR-02 and WR-01. Path casing is fine, because the path ticker is upper-cased.
6. **Sparkline and `PriceChart`:** WR-03 and IN-06. StrictMode is symmetric in both: effects create and remove the chart, and the double-mount order is valid. Status recolouring works. It guards on `fresh` and resets per effect run.
7. **Fake-clock flake:** WR-05, a real test defect.

---

_Reviewed: 2026-12-01T15:23:18Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
