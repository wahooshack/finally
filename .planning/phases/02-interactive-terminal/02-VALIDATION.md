---
phase: "2"
slug: "interactive-terminal"
# status lifecycle: draft (seeded by plan-phase) -> validated (set by validate-phase §6)
# audit-milestone §5.5 distinguishes NOT-VALIDATED (draft) from PARTIAL (validated + nyquist_compliant: false) (#2117)
status: validated
nyquist_compliant: true
wave_0_complete: true
created: "2026-11-30"
validated: "2026-12-01"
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
| **E2E** | `bash test/run-local.sh <spec>` (port 8010); `E2E_FIXTURE=1 bash test/run-local.sh` (port 8011); `bash test/run-container.sh <spec>` (port 8000); `bash test/container-smoke.sh` (port 8001) |
| **Estimated runtime** | ~10 s backend (393 passed), ~1 s Vitest (241 passed); local E2E 1.1 min (133 passed, 2 container-only skipped); fixture E2E 12 s (3 passed); container E2E 1.5 min (135 passed) |

---

## Sampling Rate

- **After every task commit:** Run the task's own test file
- **After every plan wave:** Run the full suite command
- **Before `/gsd-verify-work`:** Full suites, all local E2E specs, fixture specs, container specs including restart, and `bash test/container-smoke.sh` green
- **Max feedback latency:** 30 seconds (unit); E2E at plan end

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 02-07 T1 | 02-07, 02-08, 02-10 | 4-7 | MKT-02 | — | Re-add keeps last price and baseline; late client sees the same baseline | unit + API + E2E | `cd backend && uv run pytest tests/market/test_simulator.py tests/market/test_simulator_source.py tests/api/test_session_baseline.py tests/api/test_watchlist_mutations.py -q`; `session-change.spec.ts` | ✅ | ✅ green |
| 02-06 T1-T2 | 02-01, 02-06 | 2-3 | MKT-05 | — | Failed subscription keeps the commit, shows degraded, retried; held stays subscribed | unit + E2E fixture | `cd backend && uv run pytest tests/market/test_service_reconcile.py tests/e2e_support/test_app.py -q`; `E2E_FIXTURE=1 bash test/run-local.sh` | ✅ | ✅ green |
| 02-04 T2, 02-08 T1 | 02-01, 02-04, 02-05, 02-08 | 2-5 | PLAT-05 | replay / ID reuse | One execution per request ID; conflict 409 | unit + API + Vitest + image | `cd backend && uv run pytest tests/db/test_mutations.py tests/api/test_watchlist_mutations.py -q`; `watchlist-state.test.ts`; `bash test/container-smoke.sh` (replay) | ✅ | ✅ green |
| 02-04 T1 | 02-01, 02-04, 02-08 | 2-5 | PLAT-06 | — | No partial change; lock timeout 503 | unit + API | `cd backend && uv run pytest tests/db/test_mutations.py -q` | ✅ | ✅ green |
| 02-03 T1, 02-12 T1 | 02-03, 02-12 | 1, 9 | PLAT-07 | DNS rebinding, CSRF | Foreign Host 400, mutating foreign Origin 403, SSE unaffected | API + image | `cd backend && uv run pytest tests/api/test_local_only.py -q`; `bash test/container-smoke.sh` | ✅ | ✅ green |
| 02-01 T1, 02-05 T3, 02-08 T3 | 02-01, 02-04, 02-05, 02-06, 02-08 | 2-5 | WATCH-02 | input validation | Row appears as Waiting, then streams; remove by mouse, keyboard, touch | API + E2E | `cd backend && uv run pytest tests/api/test_watchlist_mutations.py -q`; `watchlist-add.spec.ts`, `watchlist-edit.spec.ts`, `watchlist-remove.spec.ts` | ✅ | ✅ green |
| 02-09 T1-T2, 02-10 T1-T2 | 02-02, 02-09, 02-10 | 1, 6-7 | WATCH-05 | — | Sparkline grows; selection shows the larger chart | Vitest + E2E | `npm --prefix frontend test -- series frame chart-view`; `bash test/run-local.sh sparkline.spec.ts chart.spec.ts` | ✅ | ✅ green |
| 02-11 T1-T3 | 02-11 | 8 | UI-04 | — | Restart clears quotes and charts, reconnects, shows the strip | Vitest + E2E + E2E container | `npm --prefix frontend test -- restart watchlist-sync`; `bash test/run-local.sh restart-notice.spec.ts tab-sync.spec.ts`; `bash test/run-container.sh restart.spec.ts resilience.spec.ts` | ✅ | ✅ green |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [x] `backend/tests/client.py` (`local_client`) and the 13 `TestClient(app)` call sites moved to it, with PLAT-07
- [x] `backend/tests/db/test_mutations.py`, `backend/tests/api/test_watchlist_mutations.py`, `backend/tests/api/test_local_only.py`, `backend/tests/market/test_service_reconcile.py`
- [x] `backend/tests/e2e_support/` fixture app, `E2E_FIXTURE` switch and fixture-spec ignore rule in `test/playwright.config.ts`
- [x] `frontend/lib/*.test.ts` for each pure function in 02-UI-SPEC "Pure logic"
- [x] `BUSY_TIMEOUT_S` in `backend/app/db/core.py`, lowered by tests
- [x] `lightweight-charts` exact pin, after the human-verify checkpoint

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| New npm package approval | WATCH-05 | Legitimacy seam returned SUS (release age, missing repository metadata) | Done in 02-02 (02-02-APPROVAL.md, answer approved) |
| Visual look of sparklines, area chart and restart strip | WATCH-05, UI-04 | Appearance judgement | Done in 02-UAT.md (5/5 passed) |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [x] Feedback latency < 30s
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** approved 2026-12-01 (validate-phase audit on HEAD 552989e: all 8 requirements COVERED, every suite green)

## Validation Audit 2026-12-02

| Metric | Count |
|---|---|
| Gaps found | 0 |
| Resolved | 0 |
| Escalated | 0 |
