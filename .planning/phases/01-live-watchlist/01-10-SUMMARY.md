---
phase: 01-live-watchlist
plan: 10
subsystem: testing
tags: [docker, playwright, e2e, smoke, sse-resilience]
status: complete

requires:
  - phase: 01-live-watchlist
    provides: "01-03 image and smoke script; 01-08 feed_status stream; 01-09 header states and banner"
provides:
  - "fresh-start.spec.ts: live header states, Fresh rows with source times, price flash, four health fields"
  - "resilience.spec.ts: container stop and start, Reconnecting, Disconnected, recovery without reload"
  - "run-container.sh: isolated finally-e2e container on 127.0.0.1:8000 with cleanup trap"
  - "container-smoke.sh: health fields, session change on restart, JSON 404, feed_status first"
affects: [phase-02, phase-07]

actuals:
  tokens: 2600   # chars/4 over the 10182-char diff
  tasks: 3
  commits: 2
plan_head_before: 0efbe9675f585d4762f253181f3812b6f7830bf0
plan_head_after: 6107a3f7eae679e8a97d1842ed6c5eec3d7e297b

tech-stack:
  added: []
  patterns:
    - "Container E2E drives the unmodified production image from the host; no test route or flag in app/"
    - "Scripts remove only finally-e2e, finally-e2e-data, finally-smoke, finally-smoke-data"

key-files:
  created:
    - test/tests/resilience.spec.ts
    - test/run-container.sh
  modified:
    - test/tests/fresh-start.spec.ts
    - test/container-smoke.sh
    - README.md

key-decisions:
  - "The root content-type check in the smoke script compares a captured value instead of piping into grep -q"

requirements-completed: [DEL-01, DEL-03, WATCH-01, WATCH-04, UI-02, PLAT-01, PLAT-03, MKT-01, MKT-03, MKT-04]

coverage:
  - id: D1
    description: "Container smoke script passes on the finished image"
    verification:
      - kind: integration
        ref: "bash test/container-smoke.sh -> SMOKE OK"
        status: pass
    human_judgment: false
  - id: D2
    description: "fresh-start and resilience specs pass against the container, twice"
    verification:
      - kind: e2e
        ref: "bash test/run-container.sh fresh-start.spec.ts resilience.spec.ts -> 4 passed, 0 skipped (two runs)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Dense dark terminal in the CONTEXT layout at 1440 x 900 and 1024 x 768; the feel of the flash; nothing overlaps, wraps or jumps"
    verification: []
    human_judgment: true
    rationale: "Appearance is a judgment. NOT DONE: the container finally-review is running for the human to look at."
---

# Phase 1 Plan 10: Container Acceptance Summary

**Live fresh-start and SSE resilience scenarios pass against the real container (two runs), and the smoke script ends SMOKE OK; the visual check by a human is still open.**

## Task commits

| Task | Commit | What |
|------|--------|------|
| 1 | 6123b33 | specs, run-container.sh, smoke extension, README Testing section |
| 2 | - | human-action checkpoint, answered "started" by the user |
| 3 | 6107a3f | fix: smoke root content-type check (see Deviations) |

## Results

### Smoke (`bash test/container-smoke.sh`, final run)

```
ok: health answers
ok: health has status ok, market_mode simulator, feed_status and uuid session_id 145585df-9f7a-4d9c-8e20-746563a0c668
ok: published only on 127.0.0.1:8001 (8000/tcp -> 127.0.0.1:8001)
ok: database lives in volume finally-smoke-data
ok: runs as uid 10001
ok: no env file and no key name in the image
ok: one uvicorn process
ok: page, asset /_next/static/chunks/0j1we3cwg31qe.js and ten-item watchlist served
ok: unknown API path answers a JSON 404 and / stays HTML
ok: stream starts with event: feed_status
ok: ticker and added_at list unchanged after restart
ok: session_id changed after restart (346cb5bf-0bbb-4bac-84fc-a6ecf83127ed)
ok: docker stop with an open stream took 3483 ms
SMOKE OK
```

Measured `docker stop` with an open stream: 3483 ms (limit 5000).

### Container Playwright (`bash test/run-container.sh fresh-start.spec.ts resilience.spec.ts`)

- Run 1: `4 passed (24.1s)`, exit 0, none skipped.
- Run 2: `4 passed (23.5s)`, exit 0, none skipped.
- No finally-e2e container or volume remained after either run.

### Non-Docker suite

- `uv run pytest -q`: 217 passed (218 warnings).
- `uv run ruff check app tests`: All checks passed.
- `npm --prefix frontend test`: 6 files, 50 tests passed.
- `npm --prefix frontend run typecheck`: exit 0. `npm --prefix frontend run build`: exit 0.
- `bash test/run-local.sh` (all specs, local uvicorn on 8010): 40 passed, 1 skipped (resilience, container only).
- Task 1 runs: `fresh-start.spec.ts` x3 locally, 3 passed each time.

## ROADMAP Phase 1 success criteria

1. Page at port 8000, ten tickers in PLAN order, streaming, flash: container run of `fresh-start.spec.ts` (order, ten prices matching the price format, prices change, a `data-flash` mutation within 15 s). The non-color triangle cue and the fade are covered by earlier local specs and are part of the open human check.
2. Row status and source time: container run asserts all ten rows read `Fresh` with an `HH:MM:SS` source time. The waiting and aging-to-stale cases were verified only in local fake-stream specs (rows.spec.ts), not in the container.
3. Separate header segments, reconnect without reload: container run of `resilience.spec.ts` (`docker stop finally-e2e`, Reconnecting and banner, Disconnected within 25 s and second message, `docker start`, Connected within 30 s, window marker kept, Healthy Simulator, price changes, banner gone).
4. Empty volume, seed, repeated starts, health: every `run-container.sh` run starts on a fresh volume and shows ten seeded tickers; smoke shows tickers and `added_at` unchanged across `docker restart` and the four health fields. Full schema contents are covered by backend pytest, not inspected inside the container.
5. Loopback only, named volume, no env file: smoke shows `8000/tcp -> 127.0.0.1:8001`, database in the named volume, no `.env*` in /app, no key name in image history, uid 10001, one uvicorn process. `docker port finally-review` prints `8000/tcp -> 127.0.0.1:8002`. `.env.example` documenting every variable relies on the 01-03 test, which passes in the pytest run above.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Smoke check "/ is not text/html" failed on a correct response**
- **Found during:** Task 3, first smoke run
- **Evidence:** a manual container showed `content-type: text/html; charset=utf-8`. In an isolated script the pipeline `curl -w '%{content_type}' | grep -q '^text/html'` under `set -o pipefail` and exported `MSYS_NO_PATHCONV=1` reproduced `PIPESTATUS = 23 0` (curl write error after grep -q closed the pipe); without the export the same line passed.
- **Fix:** compare the captured content type: `[[ "$(curl ...)" == text/html* ]]`. The check is not weakened.
- **Files modified:** test/container-smoke.sh
- **Commit:** 6107a3f

Other `grep -q` pipelines in the script (`curl "$BASE/" | grep -qi '<html'`, `docker history | grep -q`) were not changed; they passed in every run.

## Known Stubs

None.

## Container evidence still open

- Human visual check (human_judgment: true, NOT done): open http://localhost:8002 at 1440 x 900 and 1024 x 768 and judge density, flash feel, status words, three header segments and absence of overlap or jumps.
- Stale and unavailable row states and the waiting state were not exercised in the container (local fake-stream specs only).
- Assumptions Log (01-RESEARCH): A1, A3, A4, A7, A8, A9 (uvicorn as locked) and A10 are confirmed again by these runs (fresh volumes writable by uid 10001, stop 3483 ms with the feed_status stream, build and run as uid 10001). A2 (missing `--env-file` error text), A5 (CRLF env values) and A6 (Docker VM clock drift) were not exercised and stay open; none blocks a check above.

## Review container

Start command (already running):

```
docker run -d --name finally-review -v finally-review-data:/app/db -p 127.0.0.1:8002:8000 --env-file .env.example -e MASSIVE_API_KEY= -e LLM_MOCK=true finally
```

Removal after the human check:

```
docker rm -f finally-review
docker volume rm finally-review-data
```

State at the end: `docker port finally-review` prints `8000/tcp -> 127.0.0.1:8002`; no finally-smoke or finally-e2e container or volume; nothing listening on 8000, 8001 or 8010.

## Self-Check: PASSED

Files exist (resilience.spec.ts, run-container.sh); commits 6123b33 and 6107a3f are on the branch.
