---
phase: 02-interactive-terminal
plan: 03
subsystem: api
tags: [security, asgi, middleware, dns-rebinding, csrf]
requires: []
provides:
  - "LocalOnly Host and Origin guard covering every API, stream and static path"
  - "tests.client.local_client, the TestClient every API test uses"
affects: [02-01, 02-05]
tech-stack:
  added: []
  patterns: ["stateless pure ASGI middleware", "Origin compared by string partition, never parsed"]
key-files:
  created:
    - backend/app/api/local_only.py
    - backend/tests/client.py
    - backend/tests/api/test_local_only.py
  modified:
    - backend/app/main.py
    - backend/tests/api/test_health.py
    - backend/tests/api/test_watchlist.py
    - backend/tests/api/test_errors.py
    - backend/tests/api/test_stream_route.py
    - backend/tests/test_main.py
key-decisions:
  - "Origin is compared with str.partition, not a URL parser, so a malformed Origin such as http://[ is a 403 and not a 500"
  - "Every non-GET/HEAD/OPTIONS method counts as mutating (superset of PLAN's POST and DELETE)"
requirements-completed: [PLAT-07]
duration: 15 min
completed: 2026-12-01
status: complete
commits: 2
plan_head_before: cc20c0027a97c75cb155be87183f503144c45121
plan_head_after: 432fb7bcd278805a8c0f92f374457ea21de72e86
actuals:
  tokens: 9000
  tasks: 1
  commits: 2
coverage:
  deliverables:
    - name: "Foreign Host rejected with JSON 400 on API, unknown API, static and stream paths"
      verification:
        - {kind: test, ref: "backend/tests/api/test_local_only.py#test_foreign_host_gets_400_everywhere", status: pass}
      human_judgment: false
    - name: "Mutating foreign Origin rejected with JSON 403 before routing"
      verification:
        - {kind: test, ref: "backend/tests/api/test_local_only.py#test_mutating_foreign_origin_gets_403_and_never_reaches_the_route", status: pass}
      human_judgment: false
    - name: "Same-origin POST, no-Origin POST and foreign-Origin GET still work; SSE passes while foreign requests are rejected"
      verification:
        - {kind: test, ref: "backend/tests/api/test_local_only.py#test_stream_passes_and_foreign_requests_are_rejected_while_it_is_open", status: pass}
      human_judgment: false
---

# Phase 2 Plan 03: Local-only Host and Origin guard Summary

One stateless pure-ASGI middleware, `LocalOnly`, answers JSON 400 for any Host other than localhost or 127.0.0.1 and JSON 403 for a non-safe request whose Origin differs from its own Host, app-wide.

## Accomplishments

- `backend/app/api/local_only.py`: `LocalOnly` with `LOCAL_HOSTS` and `SAFE_METHODS`; no environment switch, no widened host set. Installed in `create_app` after `install_error_handlers`, so routers, the JSON 404 router and the static mount are all covered.
- `backend/tests/client.py`: `local_client(app, **kwargs)` with `base_url="http://localhost"`; the 13 `TestClient(...)` calls over `create_app` apps now use it (the `small_app` client in test_errors.py is unchanged).
- `backend/tests/api/test_local_only.py`: 61 cases covering the whole behavior matrix, including a call-counting route proving a rejected request never reaches routing, a raw ASGI call for the missing-Host case, and an open SSE stream that keeps delivering while foreign requests are rejected.

## Task Commits

1. RED: `441fb23` test(02-03): host and origin guard matrix
2. GREEN: `432fb7b` feat(02-03): reject foreign Host and mutating foreign Origin app-wide

## Verification

- `uv run pytest tests/api/test_local_only.py -q`: 61 passed
- `uv run pytest -q`: 278 passed (217 existing + 61 new)
- `uv run ruff check app tests`: clean
- `grep -rn "TestClient(" backend/tests | grep -v import | wc -l`: 2
- local_only.py names exactly two hosts and reads no environment variable

## Deviations from Plan

None - plan executed exactly as written. Ruff import-sort was applied (`ruff check --fix`) to four test files after the helper import was added.

## Known Stubs

None.

## Threat Flags

None. T-02-05, T-02-06 and T-02-07 are mitigated as planned.

## Notes for downstream plans

- Any new API test must use `tests.client.local_client`; a bare `TestClient` sends Host `testserver` and gets 400.
- `next dev` proxy rewrites Host, so POST and DELETE through it get 403; verify mutations with build-and-serve (documented by 02-12).

## Self-Check: PASSED
