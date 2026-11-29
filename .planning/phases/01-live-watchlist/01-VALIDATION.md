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

Task, plan, wave and threat IDs are filled once the plans exist. Commands below run from `backend/` (pytest) or `frontend/` (npm).

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| TBD | TBD | TBD | MKT-01 | TBD | N/A | unit | `uv run pytest tests/market/test_freshness.py -q`; `npm test -- quote-status` | ❌ W0 | ⬜ pending |
| TBD | TBD | TBD | MKT-03 | TBD | N/A | unit | `uv run pytest tests/market/test_stream.py -q` | ✅ rewrite | ⬜ pending |
| TBD | TBD | TBD | MKT-04 | TBD | N/A | unit + route | `uv run pytest tests/market/test_stream.py -q` | ✅ rewrite | ⬜ pending |
| TBD | TBD | TBD | PLAT-01 | TBD | N/A | unit + smoke | `uv run pytest tests/db -q` | ❌ W0 | ⬜ pending |
| TBD | TBD | TBD | PLAT-03 | TBD | TBD | route | `uv run pytest tests/api/test_health.py -q` | ❌ W0 | ⬜ pending |
| TBD | TBD | TBD | WATCH-01 | TBD | N/A | route + E2E | `uv run pytest tests/api -q` | ❌ W0 | ⬜ pending |
| TBD | TBD | TBD | WATCH-04 | TBD | N/A | unit | `npm test -- flash` | ❌ W0 | ⬜ pending |
| TBD | TBD | TBD | UI-02 | TBD | N/A | unit + E2E | `npm test -- connection age` | ❌ W0 | ⬜ pending |
| TBD | TBD | TBD | DEL-01 | TBD | Published on 127.0.0.1 only | smoke | `docker port finally` | Docker | ⬜ pending |
| TBD | TBD | TBD | DEL-03 | TBD | No `.env` in the image | unit + smoke | `uv run pytest tests/test_env_example.py -q` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `backend/tests/db/`, `backend/tests/api/` — PLAT-01, PLAT-03, WATCH-01
- [ ] `backend/tests/market/test_freshness.py`, `backend/tests/market/test_quotes.py` — MKT-01
- [ ] `backend/tests/test_env_example.py` — DEL-03
- [ ] `frontend/vitest.config.ts`, `frontend/lib/*.test.ts` — WATCH-04, UI-02, MKT-01
- [ ] `test/package.json`, `test/playwright.config.ts` (`workers: 1`, `fullyParallel: false`, baseURL `http://localhost:8000`)
- [ ] `httpx` in the dev group; dev tools moved to `[dependency-groups]`

---

## Manual-Only Verifications

The Docker daemon was not running during research, so every container behavior below is unproven until Docker Desktop is started.

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Loopback publish, named volume, one worker | DEL-01 | Needs a running Docker daemon | `docker port finally`, `docker volume ls`, `docker exec finally ps` |
| No `.env` in the image | DEL-03 | Needs a running Docker daemon | `docker run --rm finally ls -a /app` |
| `docker stop` under 5 s with an open stream | SC 5 | Needs a running Docker daemon | Time `docker stop` while `curl -N` reads the stream |
| Reconnect without reload after a restart | UI-02 | Playwright against the container | `docker restart finally` with the page open |
| Visual check of the dark terminal and flash | UI-02, WATCH-04 | Appearance judgment | Open `http://localhost:8000` at 1440x900 and 1024x768 |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 30s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
