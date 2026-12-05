---
phase: "01"
slug: "live-watchlist"
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
# audit-milestone §5.5 distinguishes NOT-VALIDATED (draft) from PARTIAL (validated + nyquist_compliant: false) (#2117)
status: draft
nyquist_compliant: false
wave_0_complete: false
created: "2026-11-29"
---

# Phase 01 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution. Source: 01-RESEARCH.md, "Validation Architecture".

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Backend: pytest 9.x, pytest-asyncio (`asyncio_mode = "auto"`), httpx. Frontend: Vitest 5.1.2 (`environment: 'node'`). E2E: Playwright 1.65.1 (needs Docker) |
| **Config file** | `backend/pyproject.toml` (exists); `frontend/vitest.config.ts` and `test/playwright.config.ts` — Wave 0 installs |
| **Quick run command** | `cd backend && uv run pytest -q` and `cd frontend && npm test` |
| **Full suite command** | Quick run, plus `npm run typecheck`, `npm run build`, `uv run ruff check app tests`, container smoke |
| **Estimated runtime** | Backend measured at about 3 seconds (101 existing tests); frontend and container not yet measured |

---

## Sampling Rate

- **After every task commit:** `uv run pytest -q` and `npm test`
- **After every plan wave:** add `npm run typecheck`, `npm run build`, `uv run ruff check app tests`
- **Before `/gsd-verify-work`:** Full suite green, plus the container checks (human checkpoint)
- **Max feedback latency:** 30 seconds for the quick run

---

## Per-Task Verification Map

Task IDs are phase-plan-task. Commands run from `backend/` (pytest, uv), `frontend/` (npm without --prefix) or the repository root (marked, and every `bash test/...` command). E2E (local) serves the built page from uvicorn on port 8010 and needs no Docker. Tests for a task are written inside that task, before its code, so `W0` means the file does not exist yet.

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 01-01-01 | 01 | 1 | DEL-03 | T-01-01 | Secrets, databases and build output cannot be committed | CLI | `uv lock --check`; `git check-ignore` gate from the plan (repository root) | n/a | ⬜ pending |
| 01-01-02 | 01 | 1 | DEL-03 | T-01-SC | Locks resolve without installing anything | CLI | `npm --prefix frontend ci --dry-run --ignore-scripts` (repository root) | ❌ W0 | ⬜ pending |
| 01-01-03 | 01 | 1 | DEL-03 | T-01-SC | Human approves locks before the first install | checkpoint | human (blocking) | n/a | ⬜ pending |
| 01-02-01 | 02 | 2 | PLAT-01 | N/A | N/A | checkpoint | human (one-way schema decision) | n/a | ⬜ pending |
| 01-02-02 | 02 | 2 | WATCH-01, PLAT-01 | T-01-02, T-01-03, T-01-04 | Static mount only serves the export; docs routes 404; bound SQL | E2E (local) | `bash test/run-local.sh fresh-start.spec.ts` (repository root) | ❌ W0 | ⬜ pending |
| 01-02-03 | 02 | 2 | PLAT-01, WATCH-01 | T-01-04 | N/A | unit + E2E (local) | `uv run pytest tests/db -q`; `bash test/run-local.sh fresh-start.spec.ts` | ❌ W0 | ⬜ pending |
| 01-03-01 | 03 | 3 | DEL-03 | T-01-06 | No `.env` in the build context; placeholders only | unit | `uv run pytest tests/test_env_example.py -q` | ❌ W0 | ⬜ pending |
| 01-03-02 | 03 | 3 | DEL-01 | N/A | N/A | checkpoint | human starts Docker Desktop | n/a | ⬜ pending |
| 01-03-03 | 03 | 3 | DEL-01, DEL-03, PLAT-01 | T-01-06, T-01-07, T-01-08, T-01-09 | Published on 127.0.0.1 only, non-root, no `.env` in the image | smoke | `bash test/container-smoke.sh` (repository root) | Docker | ⬜ pending |
| 01-04-01 | 04 | 3 | MKT-01 | T-01-10 | Invalid, future and out-of-order quotes change nothing; create_app's clock reaches the cache | unit + app | `uv run pytest tests/market/test_models.py tests/market/test_cache.py tests/test_main.py -q` | ✅ changed, test_main ❌ W0 | ⬜ pending |
| 01-04-02 | 04 | 3 | MKT-01 | T-01-11 | One predicate on one clock | unit | `uv run pytest tests/market/test_freshness.py tests/market/test_quotes.py -q` | ❌ W0 | ⬜ pending |
| 01-05-01 | 05 | 3 | WATCH-01 | T-01-12, T-01-13 | Same-origin resources only | build + E2E (local) | `npm run typecheck`; `npm run build`; `bash test/run-local.sh fresh-start.spec.ts` | ❌ W0 | ⬜ pending |
| 01-05-02 | 05 | 3 | UI-01 (Phase 1 part, completes in Phase 5) | N/A | N/A | E2E (local) | `bash test/run-local.sh layout.spec.ts` (repository root) | ❌ W0 | ⬜ pending |
| 01-06-01 | 06 | 4 | MKT-01, PLAT-03 | T-01-15 | API key never logged | unit | `uv run pytest tests/market -q` | ✅ changed | ⬜ pending |
| 01-06-02 | 06 | 4 | PLAT-03, WATCH-01 | T-01-14, T-01-16 | Four health fields only; no database read | route | `uv run pytest tests/api/test_health.py -q`; `uv run pytest tests/api -q` | ❌ W0 | ⬜ pending |
| 01-07-01 | 07 | 4 | MKT-01, WATCH-04 | T-01-18 | Server status is never upgraded | unit | `npm test -- quote-status`; `npm test -- flash` | ❌ W0 | ⬜ pending |
| 01-07-02 | 07 | 4 | WATCH-04, WATCH-01, MKT-01 | T-01-17, T-01-18 | Text-only DOM writes | unit + E2E (local) | `npm test`; `bash test/run-local.sh rows.spec.ts layout.spec.ts` | ❌ W0 | ⬜ pending |
| 01-08-01 | 08 | 5 | MKT-03, MKT-04 | T-01-19, T-01-20, T-01-21 | Finite JSON, fixed payload fields | unit | `uv run pytest tests/market/test_stream.py -q` | ✅ rewrite | ⬜ pending |
| 01-08-02 | 08 | 5 | MKT-04, MKT-03 | T-01-21 | N/A | route + E2E (local) | `uv run pytest tests/api/test_stream_route.py -q`; `bash test/run-local.sh fresh-start.spec.ts` | ❌ W0 | ⬜ pending |
| 01-08-03 | 08 | 5 | PLAT-04 (Phase 1 part, completes in Phase 3) | T-01-27 | No stack trace, exception text or submitted value in an error body | unit + route | `uv run pytest tests/api/test_errors.py -q` | ❌ W0 | ⬜ pending |
| 01-09-01 | 09 | 6 | UI-02 | T-01-22 | Unknown unless connected | unit | `npm test -- connection age` | ❌ W0 | ⬜ pending |
| 01-09-02 | 09 | 6 | UI-02, MKT-04 | T-01-22, T-01-23 | One live EventSource, capped backoff | unit + E2E (local) | `npm test`; `bash test/run-local.sh header.spec.ts rows.spec.ts` | ❌ W0 | ⬜ pending |
| 01-10-01 | 10 | 7 | WATCH-01, WATCH-04, UI-02 | T-01-24, T-01-25 | No test controls in the image; no real credentials | E2E (local) | `bash test/run-local.sh fresh-start.spec.ts resilience.spec.ts` | ❌ W0 | ⬜ pending |
| 01-10-02 | 10 | 7 | DEL-01 | N/A | N/A | checkpoint | human starts Docker Desktop and frees port 8000 (blocking-human, no defer) | n/a | ⬜ pending |
| 01-10-03 | 10 | 7 | DEL-01, DEL-03, UI-02, PLAT-01, PLAT-03 | T-01-26 | Finished image re-checked | smoke + E2E | `bash test/container-smoke.sh`; `bash test/run-container.sh fresh-start.spec.ts resilience.spec.ts` | Docker | ⬜ pending |

Plans with a declared human gate (`autonomous: false`): 01-01, 01-02, 01-03, 01-10. Waves: 1 (01-01), 2 (01-02), 3 (01-03, 01-04, 01-05), 4 (01-06, 01-07), 5 (01-08), 6 (01-09), 7 (01-10). At most one plan per wave runs `test/run-local.sh` (port 8010, `frontend/out`, `backend/static`).

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `backend/tests/db/` (01-02-03), `backend/tests/api/` (01-06-02, 01-08-02, 01-08-03) — PLAT-01, PLAT-03, WATCH-01, PLAT-04 part
- [ ] `backend/tests/market/test_freshness.py`, `backend/tests/market/test_quotes.py` (01-04-02), `backend/tests/manual_clock.py` and `backend/tests/test_main.py` (01-04-01) — MKT-01
- [ ] `backend/tests/test_env_example.py` (01-03-01) — DEL-03
- [ ] `frontend/vitest.config.ts`, `frontend/lib/*.test.ts` (01-07-01, 01-07-02, 01-09-01) — WATCH-04, UI-02, MKT-01
- [ ] `test/package.json`, `test/playwright.config.ts` (`workers: 1`, `fullyParallel: false`, baseURL `http://localhost:8000`, or 8010 with `E2E_LOCAL=1`) (01-01-02); specs in 01-02, 01-05, 01-07, 01-09, 01-10
- [ ] `httpx` in the dev group; dev tools moved to `[dependency-groups]` (01-01-01)

---

## Manual-Only Verifications

The Docker daemon was not running during research, so every container behavior below is unproven until Docker Desktop is started. Without Docker, plan 01-10 stays open (no SUMMARY), no requirement is marked complete and the phase is not recorded complete; 01-03-SUMMARY.md and the 01-10 checkpoint name each open criterion.

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Loopback publish, named volume, one worker | DEL-01 | Needs a running Docker daemon | `bash test/container-smoke.sh` (uses `docker port`, `docker inspect`, `docker top`; the slim image has no `ps`) |
| No `.env` in the image | DEL-03 | Needs a running Docker daemon | `bash test/container-smoke.sh` |
| `docker stop` under 5 s with an open stream | SC 5 | Needs a running Docker daemon | `bash test/container-smoke.sh` |
| Reconnect without reload after a restart | UI-02 | Playwright against the container | `bash test/run-container.sh resilience.spec.ts` |
| Visual check of the dark terminal and flash | UI-02, WATCH-04 | Appearance judgment | Open `http://localhost:8002` (container finally-review left by 01-10) at 1440x900 and 1024x768; then `docker rm -f finally-review` and `docker volume rm finally-review-data` |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 30s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
