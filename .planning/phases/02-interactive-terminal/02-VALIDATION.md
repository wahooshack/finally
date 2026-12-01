---
phase: "2"
slug: "interactive-terminal"
# status lifecycle: draft (seeded by plan-phase) -> validated (set by validate-phase §6)
# audit-milestone §5.5 distinguishes NOT-VALIDATED (draft) from PARTIAL (validated + nyquist_compliant: false) (#2117)
status: draft
nyquist_compliant: false
wave_0_complete: false
created: "2026-11-30"
---

# Phase 2 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution. Source: 02-RESEARCH.md "Validation Architecture".

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | pytest 9.2.0 + pytest-asyncio 1.5.0; Vitest 5.1.2 (`environment: node`); Playwright 1.65.1 (system Chrome, 1 worker) |
| **Config file** | `backend/pyproject.toml`, `frontend/vitest.config.ts`, `test/playwright.config.ts` |
| **Quick run command** | `cd backend && uv run pytest -q tests/<path>` or `npm --prefix frontend test -- <name>` |
| **Full suite command** | `cd backend && uv run pytest -q && uv run ruff check app tests`; `npm --prefix frontend test && npm --prefix frontend run typecheck` |
| **E2E** | `bash test/run-local.sh <spec>` (port 8010); `bash test/run-container.sh <spec>` (port 8000) |
| **Estimated runtime** | ~5 seconds backend, ~1 second Vitest (baseline: 217 and 50 passed) |

---

## Sampling Rate

- **After every task commit:** Run the task's own test file
- **After every plan wave:** Run the full suite command
- **Before `/gsd-verify-work`:** Full suites, all local E2E specs, fixture specs, container specs including restart, and `bash test/container-smoke.sh` green
- **Max feedback latency:** 30 seconds (unit); E2E at plan end

---

## Per-Task Verification Map

Task IDs and waves are assigned by the plans; this map fixes what each requirement must prove.

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| per plan | - | - | MKT-02 | — | Re-add keeps last price and baseline; late client sees the same baseline | unit + API | `cd backend && uv run pytest tests/market/test_simulator.py tests/market/test_simulator_source.py tests/api/test_watchlist_mutations.py -q` | partial / ❌ W0 | ⬜ pending |
| per plan | - | - | MKT-05 | — | Failed subscription keeps the commit, shows degraded, retried; held stays subscribed | unit + E2E fixture | `cd backend && uv run pytest tests/market/test_service_reconcile.py -q` | ❌ W0 | ⬜ pending |
| per plan | - | - | PLAT-05 | replay / ID reuse | One execution per request ID; conflict 409 | unit + API | `cd backend && uv run pytest tests/db/test_mutations.py tests/api/test_watchlist_mutations.py -q` | ❌ W0 | ⬜ pending |
| per plan | - | - | PLAT-06 | — | No partial change; lock timeout 503 | unit + API | `cd backend && uv run pytest tests/db/test_mutations.py -q` | ❌ W0 | ⬜ pending |
| per plan | - | - | PLAT-07 | DNS rebinding, CSRF | Foreign Host 400, mutating foreign Origin 403, SSE unaffected | API | `cd backend && uv run pytest tests/api/test_local_only.py -q` | ❌ W0 | ⬜ pending |
| per plan | - | - | WATCH-02 | input validation | Row appears as Waiting, then streams | API + E2E fixture | `cd backend && uv run pytest tests/api/test_watchlist_mutations.py -q` | ❌ W0 | ⬜ pending |
| per plan | - | - | WATCH-05 | — | Sparkline grows; selection shows the larger chart | Vitest + E2E | `npm --prefix frontend test` and `bash test/run-local.sh chart.spec.ts` | ❌ W0 | ⬜ pending |
| per plan | - | - | UI-04 | — | Restart clears quotes and charts, reconnects, shows the strip | Vitest + E2E container | `npm --prefix frontend test` and `bash test/run-container.sh restart.spec.ts` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `backend/tests/client.py` (`local_client`) and the 13 `TestClient(app)` call sites moved to it, with PLAT-07
- [ ] `backend/tests/db/test_mutations.py`, `backend/tests/api/test_watchlist_mutations.py`, `backend/tests/api/test_local_only.py`, `backend/tests/market/test_service_reconcile.py`
- [ ] `backend/tests/e2e_support/` fixture app, `E2E_FIXTURE` switch and fixture-spec ignore rule in `test/playwright.config.ts`
- [ ] `frontend/lib/*.test.ts` for each pure function in 02-UI-SPEC "Pure logic"
- [ ] `BUSY_TIMEOUT_S` in `backend/app/db/core.py`, lowered by tests
- [ ] `lightweight-charts` exact pin, after the human-verify checkpoint

These may be created inside the plan that first needs them.

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| New npm package approval | WATCH-05 | Legitimacy seam returned SUS (release age, missing repository metadata) | Review the resolved versions, install scripts and lockfile diff before install |
| Visual look of sparklines, area chart and restart strip | WATCH-05, UI-04 | Appearance judgement | Run the app, compare with 02-UI-SPEC.md at 1024x768 and 1440x900 |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 30s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
