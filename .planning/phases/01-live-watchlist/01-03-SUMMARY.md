---
phase: 01-live-watchlist
plan: 03
subsystem: infra
tags: [docker, uv, nextjs-static-export, env-example, smoke-test]

requires:
  - phase: 01-live-watchlist
    provides: "01-02 app factory, static mount, health and watchlist routes, approved locks"
provides:
  - "Two-stage Dockerfile (node:24-slim export, python:3.13-slim-trixie runtime), non-root uid 10001, exec-form uvicorn with one worker"
  - ".dockerignore with **/.env* and explicit COPY of named paths only"
  - ".env.example with the four PLAN 5 variables, tested against the names the backend reads"
  - "test/container-smoke.sh with isolated finally-smoke names and loopback port 8001"
  - "README run instructions that need no scripts"
affects: [01-10, phase-7-scripts]

actuals:
  tokens: 2400   # chars/4 over the hand-written files of this plan
  tasks: 3
  commits: 1
plan_head_before: 14708fddd6d6088bea7ee79fd26ca39389253307
plan_head_after: f6e8613

tech-stack:
  added: []
  patterns:
    - "Explicit COPY of backend/app, the two lock inputs and the export; no COPY of the whole context"
    - "uv sync --frozen --no-dev --no-install-project; venv on PATH, no uv at runtime"
    - "Smoke script owns its names, removes them in an EXIT trap, bounds every wait"

key-files:
  created:
    - Dockerfile
    - .dockerignore
    - .env.example
    - backend/tests/test_env_example.py
    - test/container-smoke.sh
    - db/.gitkeep
  modified:
    - README.md
    - backend/README.md

key-decisions:
  - "Runtime user is non-root (uid 10001); the fresh named volume was writable by it, so no root fallback was needed"
  - "The image is built from the repository root and tagged finally; the smoke script removes its container and volume but leaves the image to the caller"

requirements-completed: []  # DEL-01 and DEL-03 are also declared by plan 01-10, so the shared-ID gate keeps them open

coverage:
  - id: D1
    description: "Image builds from the Windows locks and the page, assets and watchlist are served from the container"
    requirement: DEL-01
    verification:
      - kind: integration
        ref: "bash test/container-smoke.sh (page, asset, ten-item watchlist, restart)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Container published only on 127.0.0.1, one uvicorn process, data in a named volume, uid 10001"
    requirement: DEL-01
    verification:
      - kind: integration
        ref: "bash test/container-smoke.sh (docker port, mount name, id -u, docker top)"
        status: pass
    human_judgment: false
  - id: D3
    description: "No env file and no key name in the image; .env.example documents exactly the PLAN 5 variables"
    requirement: DEL-03
    verification:
      - kind: unit
        ref: "backend/tests/test_env_example.py"
        status: pass
      - kind: integration
        ref: "bash test/container-smoke.sh (find /app, docker history)"
        status: pass
    human_judgment: false
  - id: D4
    description: "docker stop with an open SSE stream finishes under 5 seconds"
    verification:
      - kind: integration
        ref: "bash test/container-smoke.sh (timed stop)"
        status: pass
    human_judgment: false

duration: 50min
completed: 2026-11-29
status: complete
---

# Phase 1 Plan 03: Container Packaging Summary

**One non-root container image built from the committed locks, with a smoke script that proved loopback publishing, volume persistence, one worker and a 3.6 s `docker stop` with an open stream.**

## Performance

- **Duration:** about 50 min (the first image build and the Python sync dominate)
- **Completed:** 2026-11-29
- **Tasks:** 3 (Task 2 satisfied by a daemon check, see below)
- **Files modified:** 8 (6 created, 2 modified)

## Accomplishments

- Dockerfile with `production` as the only runtime stage, `npm ci` from the Windows lock, `uv sync --frozen --no-dev --no-install-project`, `USER app`, exec-form `CMD` with `--workers 1` and `--timeout-graceful-shutdown 3`.
- `.env.example` and `backend/tests/test_env_example.py`: names, order, no quotes or inline comments, LF endings, DB_PATH commented out, placeholder value, every `os.environ` name under `backend/app` documented, `.dockerignore` and COPY lines checked.
- `test/container-smoke.sh` ran to `SMOKE OK` on the first run against a running daemon.
- README now shows build, run, stop, env-file creation (bash and PowerShell), the Git Bash path note and the two dev commands; `--extra dev` removed from both READMEs.

## Task Commits

1. **Task 1: Image recipe, env example, smoke script, run instructions** - `f6e8613` (feat)
2. **Task 2: Start Docker Desktop** - no commit. Verified by `docker info` (server 29.9.3, exit 0); no human reply was needed. Docker Desktop was not started by the agent.
3. **Task 3: Build and prove the skeleton in the container** - no commit (no file changed; evidence below).

**Plan metadata:** the commit that adds this SUMMARY.

## Verification Results (real output)

Task 1 automated checks:

- `uv run pytest tests/test_env_example.py -q`: `6 passed, 6 warnings in 0.48s` (the warnings are the known pytest-asyncio `event_loop_policy` deprecation).
- `uv run ruff check tests`: `All checks passed!`
- `bash -n test/container-smoke.sh`: exit 0; `git check-ignore -q db/finally.db` true; `db/.gitkeep` not ignored.
- Acceptance greps: Dockerfile has 2 FROM lines with the Python stage last, `npm ci`, `USER app`, `"--workers", "1"`, `--timeout-graceful-shutdown`; the smoke script has no `curl` without `--max-time` and no unbounded loop; README contains `127.0.0.1:8000:8000`.

Task 3, `bash test/container-smoke.sh` (log in the plan scratch folder), final lines:

```
ok: health answers
ok: published only on 127.0.0.1:8001 (8000/tcp -> 127.0.0.1:8001)
ok: database lives in volume finally-smoke-data
ok: runs as uid 10001
ok: no env file and no key name in the image
ok: one uvicorn process
ok: page, asset /_next/static/chunks/0j1we3cwg31qe.js and ten-item watchlist served
ok: ticker and added_at list unchanged after restart
ok: docker stop with an open stream took 3572 ms
SMOKE OK
```

Measured values:

| Fact | Value |
|------|-------|
| `docker stop` with an open stream | 3572 ms |
| `docker port` | `8000/tcp -> 127.0.0.1:8001` (the plan's `8000` mapping is only the README recipe; the smoke script uses 8001 on purpose) |
| uid | 10001 |
| uvicorn processes (`docker top`) | 1 |
| Image size | 546 MB |
| Build | `npm ci`: added 73 packages in 12 s; `next build` exported 3 static pages; `uv sync` installed from the lock |

After the run `docker ps -a` and `docker volume ls` showed no finally-smoke leftovers. The `finally:latest` image I built was removed afterwards with `docker image rm finally` (only my own image). `finally-data` and the other users' containers, volumes and images were not touched.

Assumptions: A1 confirmed (fresh volume writable by uid 10001: `finally.db` created there). A3 confirmed (stop 3.6 s with the shipped CMD and the locked uvicorn 0.40.0, which also covers A9 for that version only). A4 confirmed (`npm ci` from the Windows lock worked in `node:24-slim`). A7 confirmed (app runs as uid 10001 with a root-owned venv). A8 confirmed (`--no-install-project` needed no README.md). A10 confirmed (`ghcr.io/astral-sh/uv:0.13.10` copy-from worked). A2 (missing `--env-file` error text), A5 (CRLF env values) and A6 (VM clock drift) were not exercised.

## Container evidence still open

These are not proven by this plan and stay for plan 01-10 (run with Docker):

- DEL-01 and DEL-03 are not marked complete: both are also declared by plan 01-10, and the smoke run used port 8001, not the documented 8000 mapping with the `finally-data` volume.
- ROADMAP success criteria 1 to 3 as observed in the container with the finished app (live prices updating, flash and sparklines, add/remove ticker): only the skeleton page, assets and watchlist route were checked here.
- The four health fields (`market_mode`, `feed_status`, `session_id`, status) and PLAT-03 in the container: the smoke script waits on `/api/health` but does not assert its body.
- PLAT-01 in the container beyond "ten watchlist items and an identical list after restart".
- Assumptions A2, A5 and A6 above, and the stop timing again once the SSE stream carries `feed_status` and the heartbeat (plans 01-04 and later change the stream).
- The `useradd` warning `uid 10001 is greater than SYS_UID_MAX 999` appeared in the build; it is harmless (the user was created and the container ran as it).

## Decisions Made

- Non-root uid 10001 held; no root fallback was needed, so no user decision was triggered.
- The smoke script does not delete the `finally` image (later runs reuse the tag); this run removed its own image by hand afterwards.

## Deviations from Plan

None - plan executed exactly as written. Task 2 was resolved by the instructed `docker info` check (exit 0, server 29.9.3) instead of a human reply.

## Issues Encountered

- My first smoke invocation wrote its log to a scratch folder that did not exist yet, so it failed before running; the folder was created and the run repeated. No product code was involved.

## User Setup Required

Docker Desktop must be running to repeat the smoke script. No other configuration.

## Threat Flags

None. The only new surface is the image and its loopback publishing, both covered by T-01-06 to T-01-09 and checked by the smoke script.

## Known Stubs

None.

## Next Phase Readiness

Plans 01-04 onward can rely on `docker build -t finally .` working from the committed locks. Plan 01-10 reruns the same script as its gate.

## Self-Check: PASSED

- Created files exist: Dockerfile, .dockerignore, .env.example, backend/tests/test_env_example.py, test/container-smoke.sh, db/.gitkeep (all present in commit `f6e8613`).
- Commit `f6e8613` is on this branch.
