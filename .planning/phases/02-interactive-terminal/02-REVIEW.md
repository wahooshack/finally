---
phase: 02-interactive-terminal
reviewed: 2026-12-01T22:45:00Z
depth: standard
files_reviewed: 14
files_reviewed_list:
  - backend/app/api/fields.py
  - backend/app/api/local_only.py
  - backend/app/api/watchlist.py
  - backend/tests/api/test_local_only.py
  - backend/tests/api/test_watchlist_mutations.py
  - frontend/lib/ticker.test.ts
  - frontend/lib/ticker.ts
  - frontend/lib/watchlist-sync.test.ts
  - frontend/lib/watchlist-sync.ts
  - planning/PLAN.md
  - test/tests/header.spec.ts
  - test/tests/rows.spec.ts
  - test/tests/session-change.spec.ts
  - test/tests/watchlist-add.spec.ts
findings:
  critical: 0
  warning: 0
  info: 2
  total: 2
  necessity: 0
status: issues_found
---

# Phase 02: Code Review Report (incremental re-review)

**Reviewed:** 2026-12-01T22:45:00Z
**Depth:** standard
**Files Reviewed:** 14
**Status:** issues_found

## Summary

This is an incremental re-review of the fix commits since 3ed8f91 (`git diff 3ed8f91 HEAD` over the 14 scoped files). I read the changed files in full for context.

I ran these checks:
- `uv run pytest tests/api/test_local_only.py tests/api/test_watchlist_mutations.py`: 124 passed.
- `npx vitest run lib/ticker.test.ts lib/watchlist-sync.test.ts`: 68 passed.
- `ruff check app/api tests/api`: clean.
- `tsc --noEmit`: clean.

I did not run Playwright, so the WR-05 fix is judged by reading only.

Each prior finding is resolved as follows:

| Prior | Verdict |
|---|---|
| WR-01 dots-only ticker | Fixed. `(?=.*[A-Z])[A-Z.]{1,10}` is in the backend `TICKER`, the frontend `FORMAT` and PLAN §8. Backend cases `.`, `..` and `....` return 422, and the frontend tests cover them. The lookahead cannot be bypassed: `fullmatch` rejects a trailing newline, and JS `$` has no newline allowance without the `m` flag. |
| WR-02 DELETE extra query keys | Fixed. `only_request_id` raises `RequestValidationError` before the handler runs, so no `operation_requests` row is written. `validation_detail` strips the last `loc` element for `extra_forbidden`, so the key name is not echoed. The test asserts 422, a string detail, no echo and unchanged DB state. |
| WR-03 chart buffer trim | Reverted and deferred as instructed. The `PriceChart` series still outgrows the 1,000-point buffer cap and only `load()` trims it. It stays open as a known gap and is not re-counted here. |
| WR-04 Host port | Fixed. `fullmatch` on `(localhost\|127\.0\.0\.1)(:\d{1,5})?` rejects `localhost:abc`, `localhost:80@evil.com`, `localhost:80:80`, `localhost:` and a 6-digit port. The Host is lower-cased first. Python `\d` is Unicode-aware, but a latin-1 decoded header holds no non-ASCII decimal digits, so this is not exploitable. |
| WR-05 clock race | Fixed in all four specs. Install is nine seconds early and the pause target is unchanged, so the exact-age assertions still hold. The page now runs about 10 s of fake time before the pause, which is under `DISCONNECT_AFTER_MS` (15 s). Quotes stamped T0 look ahead of the pre-T0 clock during load. `effectiveStatus` treats that as age zero, and the clock tick recomputes after the pause. The other specs that pause use a 10 s margin. |
| WR-06 retry loop after unmount | Fixed. `get()` returns when `active === null`, and the new tests cover the refetch and retry-timer cases after cleanup. |
| WR-07 generation and holds per mount | Fixed. The generation now increases across mounts, and `hold()` closes over its own map. The three new tests would each fail on the old code. |

No critical or warning-level defects were found in the changes. Two residual items follow.

## Info

### IN-01: A mutation answer from an older mount can still write its error message into the new mount

**File:** `frontend/lib/watchlist-sync.ts:269-271, 304-306`
**Issue:** The WR-07 fix guards the deferred work in `track()` and the holds in `hold()`, but not the message. `afterAdd` and `afterRemove` call `patch({ message })` unconditionally. The new test "an old mount's finished request does not release the new mount's hold" shows the path. The old mount's 422 answers after the remount, and its error message lands in the new mount's store.
- `restartWatchlist()` clears the message and says pre-restart answers belong to the old session, yet a late pre-restart answer can still set one.
- Production has a single mount, so this is limited to dev and HMR (and tests).

**Fix:** Pass `sentIn` to the message write and apply it only when `watchlistStore.get().generation === sentIn`:
```ts
if (message && watchlistStore.get().generation === sentIn) patch({ message });
```

### IN-02: Rows added before the WR-01 fix are still unremovable

**File:** `backend/app/db/core.py` (seed and read path), `backend/app/api/fields.py:10`
**Issue:** The new validation only blocks new additions. A persisted database (Docker volume or local `db/finally.db`) that already holds a `.` or `..` watchlist row is returned by `GET /api/watchlist`. It still cannot be deleted through the API, because the dot segment is normalised away before it reaches the route. This is an edge case, since it needs a prior unfixed build with a persisted volume. The practical fix is a manual `DELETE FROM watchlist WHERE ticker NOT GLOB '*[A-Z]*'`.
**Fix:** If any persisted database could hold such rows, add a one-line cleanup in startup init. Otherwise note it in the WR-01 fix record and make no code change.

---

_Reviewed: 2026-12-01T22:45:00Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
