---
phase: 01-live-watchlist
plan: 01
subsystem: infra
tags: [uv, python-3.13, fastapi, nextjs, tailwind, vitest, playwright, lockfiles, gitignore]

requires: []
provides:
  - Python 3.13 backend manifest with FastAPI 0.165.0 (native SSE) and httpx, dev tools in a dependency group
  - Human-approved lockfiles for backend, frontend and E2E (nothing installed before approval)
  - Repository ignore and line-ending rules that let frontend/lib be committed and keep databases, build output and env files out of git
  - Frontend configuration files (phase-gated Next config, strict tsconfig, PostCSS) and E2E Playwright config with the E2E_LOCAL mode and run-local.sh
affects: [01-02, 01-03, 01-10, docker, e2e]

actuals:
  tokens: 4000   # chars/4 over the hand-written files only; the three lockfiles are excluded
  tasks: 3
  commits: 2
plan_head_before: c837889e959fd818991aace276e6ae9e6f798a8d
plan_head_after: 8d90339aaa5c3300703963f384cb806b8c8321f6

tech-stack:
  added: [fastapi 0.165.0, starlette 1.10.0, httpx 0.29.0, next 16.4.6, react 19.3.1, typescript 7.0.2, tailwindcss 4.3.5, vitest 5.1.2, vite 8.4.0, "@playwright/test 1.65.1"]
  patterns:
    - "Phase-gated next.config.ts: dev proxy to the backend, production export"
    - "Locks generated with --no-sync / --package-lock-only --ignore-scripts, reviewed before first install"
    - "E2E_LOCAL=1 runs uvicorn on 8010 with a throwaway database; otherwise tests target the container on 8000"

key-files:
  created:
    - .gitattributes
    - frontend/package.json
    - frontend/package-lock.json
    - frontend/next.config.ts
    - frontend/tsconfig.json
    - frontend/postcss.config.mjs
    - test/package.json
    - test/package-lock.json
    - test/playwright.config.ts
    - test/run-local.sh
  modified:
    - .gitignore
    - backend/pyproject.toml
    - backend/uv.lock
    - backend/CLAUDE.md

key-decisions:
  - "Lockfiles approved by the human on 2026-11-29 before any install, including the unplanned transitive opentelemetry-api 1.45.2 and the 6 bundled WASM entries"
  - "No litellm in any lock this phase"

patterns-established:
  - "Nothing from a newly locked package is installed or executed until the human approves the lockfiles"

requirements-completed: [DEL-03]

coverage:
  - id: D1
    description: "Ignore rules and .gitattributes: frontend/lib trackable; databases, build output, node_modules, test reports and env variants except .env.example ignored"
    requirement: "DEL-03"
    verification:
      - kind: other
        ref: "git check-ignore over 11 ignored paths (all ignored) and frontend/lib/format.ts, .env.example (not ignored)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Backend manifest on Python 3.13 with FastAPI >=0.135 and a lock in sync, without litellm"
    requirement: "DEL-03"
    verification:
      - kind: other
        ref: "cd backend && uv lock --check"
        status: pass
    human_judgment: false
  - id: D3
    description: "Frontend and E2E manifests, configuration and locks in sync, nothing installed"
    requirement: "DEL-03"
    verification:
      - kind: other
        ref: "npm --prefix frontend ci --dry-run --ignore-scripts; npm --prefix test ci --dry-run --ignore-scripts; bash -n test/run-local.sh"
        status: pass
    human_judgment: false
  - id: D4
    description: "Human review and approval of the three lockfiles before first install"
    verification: []
    human_judgment: true
    rationale: "Package legitimacy gate; only a human can approve it. Approved on 2026-11-29."

duration: 25min
completed: 2026-11-29
status: complete
---

# Phase 1 Plan 01: Dependency Scaffold and Lock Approval Summary

**Python 3.13 / FastAPI 0.165 backend lock, exact-pinned Next 16.4.6 frontend lock and Playwright 1.65.1 E2E lock, generated without installing anything and approved by the human before first install.**

## Performance

- **Duration:** about 25 min of executor time, plus the checkpoint wait
- **Tasks:** 3 (2 auto, 1 blocking-human checkpoint)
- **Files:** 14 created or modified

## Accomplishments

- Repository hygiene: removed the `lib/` and `lib64/` ignore rules that hid `frontend/lib`, ignored env variants (except `.env.example`), local databases, build output, `node_modules`, tsbuildinfo and test reports; added `.gitattributes` forcing LF for shell scripts, Dockerfile, `.dockerignore` and `.env.example`.
- Backend: `requires-python >=3.13`, ruff `py313`, `fastapi>=0.135.0` (locks 0.165.0), `uvicorn[standard]>=0.40`, dev tools moved to `[dependency-groups] dev` with httpx added; `uv run pytest` no longer needs `--extra dev` and `backend/CLAUDE.md` says so.
- Frontend: hand-written `package.json` with exact pins, phase-gated `next.config.ts`, strict `tsconfig.json`, PostCSS config, and a lock that includes the Linux native packages the image build needs.
- E2E: `test/package.json`, one-worker `playwright.config.ts` with `E2E_LOCAL` mode, and `run-local.sh`.
- Task 3: the lock review table was presented and the user answered "approved" on 2026-11-29, after seeing opentelemetry-api 1.45.2, the 6 bundled WASM entries and the httpx deprecation note.

## Task Commits

1. **Task 1: Repository hygiene and Python 3.13 manifest** - `590d09e` (chore)
2. **Task 2: Frontend and E2E manifests, configuration and locks** - `8d90339` (chore)
3. **Task 3: Lockfile approval** - checkpoint, no commit; recorded here

## Lock review results (Task 3)

- frontend lock: 167 packages, 161 from registry.npmjs.org, only install script is optional macOS `fsevents@2.3.3`; the 6 entries without a registry URL are bundled inside the optional `@tailwindcss/oxide-wasm32-wasi`.
- test lock: 3 packages, all registry.npmjs.org, no install scripts.
- uv.lock: 41 packages, 40 from pypi.org plus the editable project; new vs base: httpx 0.29.0, httpcore 1.0.9, opentelemetry-api 1.45.2 (transitive of fastapi 0.165.0); bumps: fastapi, starlette 1.10.0, coverage, iniconfig, packaging, pluggy, pytest, pytest-asyncio, pytest-cov, ruff.
- litellm is absent from every lock.

## Deviations from Plan

None - plan executed exactly as written. Notes: this host has `core.autocrlf=true`, so git warns that the working copy converts LF to CRLF on touch; the index holds LF. `uv` rewrote `pyproject.toml` with LF endings.

## Issues Encountered

None. The worktree guard refused compound git commands, so verification commands were split into plain calls; no effect on results.

## Known Stubs

None.

## Threat Flags

None. T-01-01 (ignore rules) and T-01-SC (locks reviewed before install, `--ignore-scripts`, no litellm) are mitigated as planned.

## Next Phase Readiness

Ready for plan 01-02 (tracer). The first `npm ci --ignore-scripts` and `uv sync` are now permitted. If `npm ci` in the Docker build misses a Linux native package, regenerate the frontend lock; the lock already lists the three expected ones.

## Self-Check: PASSED

- All 14 plan files exist on disk; commits 590d09e and 8d90339 are ancestors of HEAD.
- Task 1 and Task 2 acceptance criteria and automated verifications re-run and pass; `frontend/node_modules`, `test/node_modules` and `backend/.venv` do not exist.
