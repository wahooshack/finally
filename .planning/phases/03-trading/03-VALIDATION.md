---
phase: "3"
slug: "trading"
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
# audit-milestone §5.5 distinguishes NOT-VALIDATED (draft) from PARTIAL (validated + nyquist_compliant: false) (#2117)
status: draft
nyquist_compliant: true
wave_0_complete: true
created: "2026-12-01"
---

# Phase 3 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution. Source: 03-RESEARCH.md "Validation Architecture"; task map filled at planning (10 plans, 20 tasks; 03-09 was split out of 03-04 in plan revision 1 and runs in wave 2, 03-02 moved to wave 3 after 03-03; in plan revision 3 Sell all, formerly 03-07 Task 3, became 03-10 in wave 6 and 03-08 moved to wave 7).

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | pytest 9.2.0 + pytest-asyncio 1.5.0; Vitest 5.1.2 (`environment: node`); Playwright 1.65.1 (system Chrome, 1 worker) |
| **Config file** | `backend/pyproject.toml`, `frontend/vitest.config.ts`, `test/playwright.config.ts` |
| **Quick run command** | `cd backend && uv run pytest <test file> -q` or `npm --prefix frontend test -- <name>` |
| **Full suite command** | `cd backend && uv run pytest -q && uv run ruff check app tests`; `npm --prefix frontend test && npm --prefix frontend run typecheck` |
| **E2E** | `bash test/run-local.sh <spec>` (port 8010, fake stream or real backend); `E2E_FIXTURE=1 bash test/run-local.sh <spec>.fixture.spec.ts` (port 8011, scripted quotes and clock); `bash test/run-container.sh` (port 8000); `bash test/container-smoke.sh` (port 8001) |
| **Estimated runtime** | ~10 s backend, ~2 s Vitest at the Phase 2 baseline (393 and 241 tests); one E2E spec 20-60 s including the static build |

---

## Sampling Rate

- **After every task commit:** Run the task's own `<automated>` commands (its test file, then its specs)
- **After every plan wave:** Run both full suite commands
- **Before `/gsd-verify-work`:** Full suites, all local specs, all fixture specs, container specs and `bash test/container-smoke.sh` green (03-08 Task 2)
- **Max feedback latency:** 30 seconds for unit tests; E2E at the end of each task

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 03-01 T1 | 03-01 | 1 | TRADE-01, TRADE-02, TRADE-03 | T-03-01 to T-03-05 | Strict body model; one captured quote inside the transaction; rejection stored, nothing changed | E2E fixture + unit | `E2E_FIXTURE=1 bash test/run-local.sh trade.fixture.spec.ts`; `cd backend && uv run pytest -q && uv run ruff check app tests` | ❌ created in task | ⬜ pending |
| 03-02 T1 | 03-02 | 3 | TRADE-01, TRADE-02, TRADE-04 | T-03-07, T-03-08 | PLAN check order; no tolerance; subnormal and unchanged values rejected; one version bump with the watchlist insert | unit (TDD) | `cd backend && uv run pytest tests/portfolio/test_trading.py tests/db/test_mutations.py tests/api/test_watchlist_mutations.py -q` | ✅ extends 03-01 file | ⬜ pending |
| 03-02 T2 | 03-02 | 3 | PLAT-04, TRADE-03 | T-03-06, T-03-09 | Replay, 409, 422 matrix, 503, trigger rollback, foreign Origin 403 | API (TDD) | `cd backend && uv run pytest tests/api/test_trade.py -q` | ❌ created in task | ⬜ pending |
| 03-03 T1 | 03-03 | 2 | PORT-01, PORT-02 | T-03-11 | Totals null unless every holding is fresh; no holding dropped or zeroed | unit (TDD) + shared case table | `cd backend && uv run pytest tests/portfolio/test_valuation.py -q` | ❌ created in task | ⬜ pending |
| 03-03 T2 | 03-03 | 2 | PORT-02, WATCH-03, TRADE-02 | T-03-10 | GET contract; a held ticker removed from the watchlist stays subscribed | API (TDD) | `cd backend && uv run pytest tests/api/test_portfolio.py -q` | ❌ created in task | ⬜ pending |
| 03-09 T1 | 03-09 | 2 | PORT-01, PORT-02 | — | N/A (pure display formats; stored numbers unchanged) | Vitest (TDD) | `npm --prefix frontend test -- format` | ✅ extends existing file | ⬜ pending |
| 03-09 T2 | 03-09 | 2 | PORT-01 | T-03-13 | Lower version and pre-restart answers discarded | Vitest (TDD) | `npm --prefix frontend test -- portfolio-state && npm --prefix frontend run typecheck` | ❌ created in task | ⬜ pending |
| 03-04 T1 | 03-04 | 3 | PORT-01 | T-03-12 | Frontend valuation equals the backend case table | Vitest (TDD) | `npm --prefix frontend test -- valuation` | ❌ created in task | ⬜ pending |
| 03-04 T2 | 03-04 | 3 | PORT-01 | T-03-13 | Every portfolio answer goes through the guarded reducer with the mount generation | Vitest suite + typecheck | `npm --prefix frontend test && npm --prefix frontend run typecheck` | ✅ extends 03-01 file | ⬜ pending |
| 03-04 T3 | 03-04 | 3 | PORT-01, WATCH-03 | T-03-12 | Header Total blank with a spoken reason when not fresh | E2E fixture + E2E | `E2E_FIXTURE=1 bash test/run-local.sh portfolio-header.fixture.spec.ts`; `bash test/run-local.sh layout.spec.ts header.spec.ts` | ❌ created in task | ⬜ pending |
| 03-05 T1 | 03-05 | 4 | PORT-02, PORT-01, WATCH-06 | T-03-14 | Every holding listed; stale indicative and labelled | E2E fixture | `E2E_FIXTURE=1 bash test/run-local.sh positions.fixture.spec.ts` | ❌ created in task | ⬜ pending |
| 03-05 T2 | 03-05 | 4 | UI-05, PORT-02 | T-03-14 | Stale while disconnected; restart and version refetch | E2E (fake stream) | `bash test/run-local.sh positions.spec.ts restart-notice.spec.ts tab-sync.spec.ts layout.spec.ts` | ❌ created in task | ⬜ pending |
| 03-06 T1 | 03-06 | 4 | TRADE-03, UI-05 | T-03-15 | One request ID per action, one same-ID resend; refetch only when the answer may have committed (UI-SPEC flow step 5) | Vitest (TDD) | `npm --prefix frontend test -- trade request watchlist-sync` | ❌ created in task | ⬜ pending |
| 03-06 T2 | 03-06 | 4 | TRADE-03, UI-05, TRADE-01 | T-03-15, T-03-16 | Resend fills once; text rendered as text only | E2E fixture | `E2E_FIXTURE=1 bash test/run-local.sh trade.fixture.spec.ts` | ✅ extends 03-01 spec | ⬜ pending |
| 03-06 T3 | 03-06 | 4 | TRADE-03, UI-05 | T-03-17 | Unknown outcome never reported as failed; offline pause | E2E (fake stream) | `bash test/run-local.sh trade.spec.ts watchlist-add.spec.ts watchlist-remove.spec.ts` | ❌ created in task | ⬜ pending |
| 03-07 T1 | 03-07 | 5 | WATCH-03, WATCH-06 | — | N/A (pure selection and message rules) | Vitest (TDD) | `npm --prefix frontend test -- watchlist-state` | ✅ extends Phase 2 file | ⬜ pending |
| 03-07 T2 | 03-07 | 5 | WATCH-03, WATCH-06, TRADE-04 | — | N/A | Vitest + E2E fixture | `npm --prefix frontend test -- watchlist-sync && E2E_FIXTURE=1 bash test/run-local.sh held.fixture.spec.ts` | ❌ created in task | ⬜ pending |
| 03-10 T1 | 03-10 | 6 | TRADE-02 | T-03-18 | Sell all posts the exact stored double | Vitest + E2E fixture | `npm --prefix frontend test -- portfolio-state && E2E_FIXTURE=1 bash test/run-local.sh positions.fixture.spec.ts held.fixture.spec.ts` | ✅ extends 03-09 and 03-05 files | ⬜ pending |
| 03-08 T1 | 03-08 | 7 | PLAT-04 | T-03-19 | Every error is one string detail with the PLAN status | API sweep | `cd backend && uv run pytest tests/api/test_error_contract.py -q` | ❌ created in task | ⬜ pending |
| 03-08 T2 | 03-08 | 7 | all ten | T-03-20 | Review container on loopback only, own volume | E2E + image | `bash test/run-local.sh trade-layout.spec.ts`; `bash test/run-local.sh`; `E2E_FIXTURE=1 bash test/run-local.sh`; `bash test/run-container.sh`; `bash test/container-smoke.sh` | ❌ created in task | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

Existing infrastructure covers all phase requirements: pytest, Vitest and Playwright are installed and configured, and the fixture app already serves scripted quotes and the offset clock. No separate Wave 0 is needed: each `tdd="true"` task writes its failing tests first, and every task's test or spec file is created inside that task (marked "created in task" above). New test files:

- [ ] `backend/tests/portfolio/__init__.py`, `test_trading.py` (03-01, extended in 03-02), `test_valuation.py`, `valuation_cases.json` (03-03)
- [ ] `backend/tests/api/test_trade.py` (03-02), `test_portfolio.py` (03-03), `test_error_contract.py` (03-08)
- [ ] `frontend/lib/portfolio-state.test.ts` (03-09), `valuation.test.ts` (03-04), `trade.test.ts`, `request.test.ts` (03-06)
- [ ] `test/tests/trade.fixture.spec.ts` (03-01), `portfolio-header.fixture.spec.ts` (03-04), `positions.fixture.spec.ts`, `positions.spec.ts` (03-05), `trade.spec.ts` (03-06), `held.fixture.spec.ts` (03-07), `trade-layout.spec.ts` (03-08)

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Trade panel, Positions table, Profit and header look as in 03-UI-SPEC.md at 1440 x 900 and 1024 x 768; the three UI-SPEC backstops (message fits two lines, five columns fit 378px, header on one line) | PORT-01, PORT-02, TRADE-03, UI-05 | Appearance is a judgment; trade-layout.spec.ts measures the backstops, the look needs a person | 03-08 Task 2 `<human-check>` on the review container `finally-review-03` at http://localhost:8004 |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references (none: no task uses a MISSING sentinel)
- [x] No watch-mode flags (`vitest run`, Playwright `--reporter line`)
- [ ] Feedback latency < 3s (unit tests ~10 s backend and ~2 s Vitest; E2E specs 20-60 s, run at task end)
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** pending (validated by `/gsd-validate-phase 3` after execution)
