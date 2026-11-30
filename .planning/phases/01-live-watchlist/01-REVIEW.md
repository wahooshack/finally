---
phase: 01-live-watchlist
reviewed: 2026-11-30T07:00:00Z
depth: standard
files_reviewed: 87
files_reviewed_list:
  - .gitattributes
  - .gitignore
  - .dockerignore
  - .env.example
  - Dockerfile
  - README.md
  - db/.gitkeep
  - backend/pyproject.toml
  - backend/README.md
  - backend/CLAUDE.md
  - backend/app/main.py
  - backend/app/api/__init__.py
  - backend/app/api/errors.py
  - backend/app/api/health.py
  - backend/app/api/watchlist.py
  - backend/app/db/__init__.py
  - backend/app/db/core.py
  - backend/app/db/schema.sql
  - backend/app/market/__init__.py
  - backend/app/market/cache.py
  - backend/app/market/clock.py
  - backend/app/market/freshness.py
  - backend/app/market/interface.py
  - backend/app/market/massive_client.py
  - backend/app/market/models.py
  - backend/app/market/quotes.py
  - backend/app/market/service.py
  - backend/app/market/simulator.py
  - backend/app/market/stream.py
  - backend/tests/manual_clock.py
  - backend/tests/test_env_example.py
  - backend/tests/test_main.py
  - backend/tests/api/__init__.py
  - backend/tests/api/test_errors.py
  - backend/tests/api/test_health.py
  - backend/tests/api/test_stream_route.py
  - backend/tests/api/test_watchlist.py
  - backend/tests/db/__init__.py
  - backend/tests/db/test_core.py
  - backend/tests/market/test_cache.py
  - backend/tests/market/test_freshness.py
  - backend/tests/market/test_massive.py
  - backend/tests/market/test_models.py
  - backend/tests/market/test_quotes.py
  - backend/tests/market/test_simulator_source.py
  - backend/tests/market/test_stream.py
  - frontend/app/globals.css
  - frontend/app/icon.svg
  - frontend/app/layout.tsx
  - frontend/app/page.tsx
  - frontend/components/Banner.tsx
  - frontend/components/Header.tsx
  - frontend/components/NotAvailableYet.tsx
  - frontend/components/Panel.tsx
  - frontend/components/StatusShape.tsx
  - frontend/components/WatchlistPanel.tsx
  - frontend/components/WatchlistRow.tsx
  - frontend/lib/age.test.ts
  - frontend/lib/age.ts
  - frontend/lib/connection.test.ts
  - frontend/lib/connection.ts
  - frontend/lib/flash.test.ts
  - frontend/lib/flash.ts
  - frontend/lib/format.test.ts
  - frontend/lib/format.ts
  - frontend/lib/market-store.test.ts
  - frontend/lib/market-store.ts
  - frontend/lib/quote-status.test.ts
  - frontend/lib/quote-status.ts
  - frontend/lib/stream-client.ts
  - frontend/lib/types.ts
  - frontend/next.config.ts
  - frontend/package.json
  - frontend/postcss.config.mjs
  - frontend/tsconfig.json
  - frontend/vitest.config.ts
  - test/container-smoke.sh
  - test/package.json
  - test/playwright.config.ts
  - test/run-container.sh
  - test/run-local.sh
  - test/tests/fake-stream.ts
  - test/tests/fresh-start.spec.ts
  - test/tests/header.spec.ts
  - test/tests/layout.spec.ts
  - test/tests/resilience.spec.ts
  - test/tests/rows.spec.ts
findings:
  critical: 0
  warning: 4
  info: 4
  total: 8
  necessity: 1
status: issues_found
---

# Phase 01: Code Review Report

**Reviewed:** 2026-11-30
**Depth:** standard
**Files Reviewed:** 87 (the SUMMARY key-files, minus `.planning`, lock files and generated output)
**Status:** issues_found

## Summary

The product code (freshness predicate, snapshot, SSE generator, DB init and seed, error mapping, EventSource owner) holds up. I traced the quote lifecycle end to end and found no incorrect behavior in it. Specifically: freshness limits are inclusive and use one predicate; snapshot status uses a single clock reading; baselines survive `remove()`; `feed_status` is the first event; the heartbeat runs on wall time and not the market clock; state is read once a second through `to_thread` on a fresh connection; the seed is guarded by the missing profile row only; and `stream-client.ts` clears its reopen timer, tick subscription, clock and source on cleanup.

Verified by runs: `uv run --frozen pytest` gives 217 passed, `ruff check app tests` is clean, `npm --prefix frontend test` gives 50 passed, and `tsc --noEmit` is clean. No server, docker command or Playwright run was done, so the E2E specs and the container script were reviewed by reading plus small shell reproductions in the session scratchpad. `test/tests/layout.spec.ts`, `rows.spec.ts`, most of `header.spec.ts`, `test_massive.py`, `test_simulator_source.py`, `test_cache.py` and the two doc files were skimmed rather than traced line by line.

The defects are concentrated in `test/container-smoke.sh` (three) and in simulator behavior that Phase 2 will expose (one). There are no critical findings. Two judgment calls on the lead's known point:

- The `docker history | grep -q && fail` form is a real false-negative path, but it is narrow in practice (see WR-01).
- The positive `curl | grep -qi '<html'` at line 68 is the same defect that already produced one false failure, and the page is large enough to hit it (see WR-02).

Not raised on purpose: Host/Origin rejection (ROADMAP Phase 2, PLAT-07, accepted as T-01-05), 404/409/422/503 mappings beyond the JSON 404 (Phase 3), watchlist refetch after mutation (Phase 2), the session-change cache reset on `session_id` change (Phase 2/6), and the pre-existing Massive end-of-day date cache.

## Warnings

### WR-01: Negative secret check in the smoke script can pass when it should fail

**File:** `test/container-smoke.sh:61` (same class at `:60` and `:69`)
**Issue:** `docker history --no-trunc finally | grep -q OPENROUTER_API_KEY && fail "..."` runs under `set -o pipefail`. The `&&` branch runs only if the whole pipeline returns 0. Two cases make it return non-zero while the key name is present, or the history is unreadable, and `fail` is skipped:
1. `grep -q` exits at the first match while `docker history` is still writing, so the producer gets SIGPIPE and the pipeline status is 141. Race-dependent; history output is small, so rare in practice.
2. `docker history` itself fails (daemon error, tag missing). The pipeline is non-zero, `fail` is skipped, and the script then prints `ok: no env file and no key name in the image`. Deterministic, but needs docker to fail at exactly that step.

Reproduction of the mechanism with stand-in producers (no docker run): with `set -euo pipefail`, `producer | grep -q KEY && echo fail` printed nothing and the status was 141 for a large producer that writes the key first, and a producer that exits 1 also printed nothing. The result is that the one check meant to prove a secret never reached an image layer can report success without having looked. Line 60 has the vacuous variant: `[ -z "$(docker exec ... find ...)" ]` passes when `docker exec` fails and prints nothing. Line 69 (`curl | grep -o | head -1` inside `$(...)`) would exit the script silently on SIGPIPE, with no `SMOKE FAIL` line; grep's output is small and buffered, so this is rare.
**Fix:** Capture first, so a command failure stops the script through `set -e`, then test the text:
```bash
history=$(docker history --no-trunc finally)
case "$history" in *OPENROUTER_API_KEY*) fail "OPENROUTER_API_KEY appears in image history" ;; esac
found=$(docker exec "$NAME" find /app -name '.env*' -not -path '/app/.venv/*')
[ -z "$found" ] || fail "env file inside /app: $found"
```

### WR-02: `curl | grep -qi` at line 68 repeats the defect already fixed at line 78

**File:** `test/container-smoke.sh:68`
**Issue:** `curl -fs --max-time 5 "$BASE/" | grep -qi '<html' || fail "/ is not HTML"`. Commit 6107a3f fixed the identical pipeline for the content-type check (curl exit 23 when `grep -q` closes the pipe early, which fails the pipeline under pipefail). This line was left alone. The body is `backend/static/index.html`, 18,992 bytes, which is more than one 16 KiB curl write. `grep -qi` matches `<html` in the first chunk and exits, and curl's second write can hit a closed pipe, giving exit 23 and a false `SMOKE FAIL: / is not HTML` although `/` is served correctly. The mechanism reproduced in the shell: `page | grep -qi '<html' || echo FALSE FAILURE` took the failure branch with a producer that keeps writing after the match. It is a race, so the smoke script is intermittently red on a healthy container.
**Fix:** Same shape as the line 78 fix:
```bash
page=$(curl -fs --max-time 5 "$BASE/")
case "$page" in *'<html'*) ;; *) fail "/ is not HTML" ;; esac
asset=$(printf '%s' "$page" | grep -o '/_next/static/[^"]*\.js' | head -1)
```
This also removes the second `curl` of `/` at line 69.

### WR-03: The EXIT trap deletes the container and volume that the pre-flight guard says it will not touch

**File:** `test/container-smoke.sh:18-25`
**Issue:** `trap cleanup EXIT` is installed at line 18, before the guards at lines 24-25. When `docker container inspect finally-smoke` succeeds, `fail "container finally-smoke already exists; remove it first"` exits 1, the trap then runs `docker rm -f finally-smoke` and `docker volume rm finally-smoke-data`, and the resource the script just refused to use is removed. Reproduced with a stub `docker` on `PATH` that logs its arguments and runs lines 1-25 of the script. Output: `SMOKE FAIL: container finally-smoke already exists; remove it first`, and the stub log shows `docker rm -f finally-smoke` and `docker volume rm finally-smoke-data` right after. Failure scenario: two overlapping runs (or a developer's own container with this name). The second invocation fails its guard and its trap kills the first run's container mid-test and deletes its volume. The header comment says "Uses only its own container, volume and port", and the message tells the user to remove it themselves, so the deletion is also not what the script advertises. Impact stays inside the two `finally-smoke*` names, so it is not data loss for the app volume.
**Fix:** Install the trap after the guards pass:
```bash
docker info >/dev/null 2>&1 || fail "..."
docker container inspect "$NAME" >/dev/null 2>&1 && fail "..."
docker volume inspect "$VOLUME" >/dev/null 2>&1 && fail "..."
trap cleanup EXIT
```
(`run-container.sh` deletes its names on purpose and has no such guard, so it is consistent.)

### WR-04: Simulator re-add gives an unknown ticker a new random seed while the baseline is retained

**File:** `backend/app/market/simulator.py:151` and `:246-251` (interacts with `backend/app/market/cache.py:93`, `:129-133`)
**Issue:** `remove_ticker` deletes the simulator's price state and the cache entry, but the cache keeps the session baseline on purpose (PLAN 6, MKT-02). `_add_ticker_internal` then draws `random.uniform(50.0, 300.0)` again for any ticker not in `SEED_PRICES`. Run against the real classes: `add_ticker("ZZZZ")` seeded 176.36, `remove_ticker`, `add_ticker("ZZZZ")` seeded 254.36, baseline still 176.36, so `session_change_percent` = +44.2% appears instantly with no market move. For listed tickers the re-add jumps back to the static seed price instead of resuming the drifted price. Phase 1 has no add/remove route, so nothing visible yet, but Phase 2 success criterion 1 is exactly "after removing and re-adding it ... session change % still uses the same baseline" (WATCH-02, MKT-02), and with this code the retained baseline is compared against an unrelated price. PLAN 6 accepts a new random seed only across a restart ("no cross-session market gain is inferred"), not within a session.
**Fix:** Remember the last simulated price per removed ticker and reuse it on re-add (smallest change, in `GBMSimulator`):
```python
self._last: dict[str, float] = {}          # in __init__

def remove_ticker(self, ticker: str) -> None:
    ...
    self._last[ticker] = self._prices.pop(ticker)

def _add_ticker_internal(self, ticker: str) -> None:
    ...
    self._prices[ticker] = self._last.get(ticker) or SEED_PRICES.get(ticker, random.uniform(50.0, 300.0))
```
Add a test in `tests/market/test_simulator.py` that a remove then re-add keeps the price continuous.

## Info

### IN-01: A wrong method on a real API path answers 404 "not found" instead of 405

**File:** `backend/app/api/errors.py:43-46`
**Issue:** The catch-all matches every method on `/api/{path:path}`, and it is included after the real routers (`main.py:55`). Starlette treats a method mismatch on the real route as only a partial match, so the catch-all wins. Observed through `TestClient`: `POST /api/health`, `POST /api/watchlist` and `DELETE /api/watchlist/AAPL?request_id=x` all return `404 {"detail":"not found"}`. Once Phase 2 and 3 register the real POST and DELETE routes those work, but a wrong-method call on an existing path (for example `DELETE /api/health`) will keep reporting that the path does not exist. PLAN 8 lists no 405, so this is a judgment call.
**Fix:** Either leave it and say so in a comment, or restrict the catch-all to `GET` and let Starlette's 405 handling (already JSON through `http_error`) answer the rest.

### IN-02: Re-exports with no consumer kept for "importability" (necessity: phantom requirement)

**File:** `backend/app/market/cache.py:12-18`
**Category:** necessity
**Issue:** `MAX_FUTURE_SKEW` and `MAX_PRICE` are imported into `cache.py` under `# noqa: F401` so they "stay importable from here" (plan 01-04 task 1; SUMMARY 01-04 decision). The compatibility need cannot occur in this repo: a grep of `backend/app`, `backend/tests` and `market_data_demo.py` finds no import of either name from `app.market.cache`. The only reference is `tests/market/test_freshness.py:60`, which asserts the `is_valid_quote` re-export exists (that function is used by `cache.py` itself, so only its re-export test is redundant). No external consumer exists for a single-container app. Rests on the judgment that no out-of-repo code imports them, so Info and not Warning.
**Fix:** Import only what `cache.py` uses (`is_valid_quote`, `quote_status`, `QuoteStatus`), drop the `noqa` and the re-export test.

### IN-03: E2E config needs an installed Google Chrome, which neither README nor the stack document mention

**File:** `test/playwright.config.ts:13`
**Issue:** `use: { baseURL, channel: "chrome" }` launches the system Chrome. The stack decision in `.claude/CLAUDE.md` is Chromium installed through `npx playwright install chromium`, and the README Testing section lists no browser prerequisite. On a machine or CI runner with only the Playwright Chromium, every spec fails at launch with a missing-executable error.
**Fix:** Either use the default bundled Chromium (drop `channel`) or add one line to the README Testing section: "Needs Google Chrome installed."

### IN-04: `date +%s%N` in the smoke script is GNU-only

**File:** `test/container-smoke.sh:104-106`
**Issue:** BSD `date` on macOS prints a literal `N`, so the `$(( ... ))` on line 106 fails with a syntax error, and the stop-time check never runs. README advertises macOS/Linux; the smoke script is currently documented for Git Bash on Windows, so this only matters if it is run on a Mac.
**Fix:** Use `SECONDS`-based timing in whole seconds (`[ "$elapsed" -lt 5 ]`), or `python3 -c 'import time; print(int(time.time()*1000))'`.

---

_Reviewed: 2026-11-30_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
