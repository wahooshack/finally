---
phase: "02"
slug: "interactive-terminal"
status: verified
# threats_open = count of OPEN threats at or above workflow.security_block_on severity (the blocking gate)
threats_open: 0
asvs_level: 1
created: "2026-12-01"
---

# Phase 02 — Security

> Per-phase security contract: threat register, accepted risks, and audit trail.

Register authored at plan time (12 plans, 36 entries). Verified at ASVS level 1 (pattern and probe depth) by the orchestrator on HEAD 552989e; no auditor agent ran. Runtime evidence on the same HEAD: backend 393 passed, Vitest 241 passed, local E2E 133 passed, fixture E2E 3 passed, container E2E 135 passed, `test/container-smoke.sh` all checks ok (foreign Host 400, foreign Origin 403, control path 404, no tests in the image, replay stores one row).

---

## Trust Boundaries

| Boundary | Description | Data Crossing |
|----------|-------------|---------------|
| other web origins -> local API | A page on another site (or a rebinding DNS name) tries to drive the unauthenticated app | Host and Origin headers, POST/DELETE requests |
| browser -> watchlist mutations | Client-generated request IDs and tickers enter SQL and the stored-response table | Ticker, request ID |
| package registries -> frontend | Two new packages (lightweight-charts, fancy-canvas) enter the build | npm tarballs |
| test fixture -> production image | Scripted-quote fixture app and reset controls must never ship | Test code, control routes |
| backend restart -> open tabs | Pre-restart answers and frames could be applied as current | Session ID, state version |

---

## Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation | Status |
|-----------|----------|-----------|----------|-------------|------------|--------|
| T-02-01 | Tampering | SQL through ticker or request ID | medium | mitigate | `Ticker` full match, UUID parse, `extra="forbid"`, bound parameters only (`fields.py`, `watchlist.py`) | closed |
| T-02-02 | Denial of service | Event loop blocked by a waiting write lock | medium | mitigate | `run_mutation` through `asyncio.to_thread` (`watchlist.py`) | closed |
| T-02-03 | Information disclosure | Validation errors of the new route | low | mitigate | Fixed text, details from loc and msg only (`errors.py`) | closed |
| T-02-04 | Tampering | Lock drift while resolving | medium | mitigate | Resolved outside the checkout, two-key diff check (02-02) | closed |
| T-02-05 | Spoofing | Host header (DNS rebinding) | high | mitigate | `LocalOnly` allows localhost and 127.0.0.1 only, port validated (WR-04 fix), 400; matrix test + smoke | closed |
| T-02-06 | Tampering | Cross-site POST/DELETE, `Origin: null` | high | mitigate | `LocalOnly` 403 before routing; matrix test with call counter + smoke | closed |
| T-02-07 | Elevation of privilege | Allowed hosts widened for tests | medium | mitigate | `tests/client.py` local base_url; no host list outside `local_only.py` | closed |
| T-02-08 | Tampering | One intent executed twice | high | mitigate | Identity check inside `BEGIN IMMEDIATE`, stored response, race tests on separate connections | closed |
| T-02-09 | Tampering | Request ID reused with another payload | medium | mitigate | `payload_hash` mismatch answers 409, writes nothing | closed |
| T-02-10 | Information disclosure | 503 and 500 bodies | low | mitigate | Fixed strings, tested | closed |
| T-02-11 | Denial of service | Threads wait up to 5 s on a held lock | low | accept | See accepted risks AR-02-01 | closed |
| T-02-12 | Denial of service | `operation_requests` grows without bound | low | accept | See accepted risks AR-02-02 | closed |
| T-02-13 | Elevation of privilege | Fixture controls reachable in production | high | mitigate | Fixture only under `backend/tests`; image copies `backend/app` only; smoke asserts control path 404 | closed |
| T-02-14 | Denial of service | Raising provider ends the reconcile loop | medium | mitigate | Per-ticker block and loop guard (`service.py`), loop tests | closed |
| T-02-15 | Repudiation | Feed reads Healthy although a subscription failed | medium | mitigate | `feed_status` ORs the reconcile result; unit, API and fixture browser tests | closed |
| T-02-16 | Tampering | Markup in ticker text | low | mitigate | Letters and dots only; React text nodes, no `dangerouslySetInnerHTML` | closed |
| T-02-17 | Tampering | Double submit | medium | mitigate | Pending state, one `randomUUID` per action, server replay | closed |
| T-02-18 | Repudiation | Old list answer overwrites newer | medium | mitigate | Version and generation guards in `watchlist-state.ts`, out-of-order tests | closed |
| T-02-19 | Repudiation | Session change from a reseeded price | medium | mitigate | Last-price memory `_last` in `simulator.py`, reproduce-first tests | closed |
| T-02-20 | Denial of service | `_last` grows per removed ticker | low | accept | See accepted risks AR-02-03 | closed |
| T-02-21 | Tampering | Cross-site DELETE | high | mitigate | `LocalOnly`; DELETE origin tests | closed |
| T-02-22 | Tampering | Path ticker reaching SQL | low | mitigate | `Ticker` validation, bound parameter, 422 matrix | closed |
| T-02-23 | Tampering | Accidental removal on touch | medium | mitigate | pointer-events rule, touch spec | closed |
| T-02-24 | Denial of service | Older point throws in `series.update` | medium | mitigate | Monotonic guard in `appendPoint`, page-error assertion | closed |
| T-02-25 | Repudiation | Late frame of an old session shown as current | medium | mitigate | `filterFrame` by applied session, unit and browser tests | closed |
| T-02-26 | Information disclosure | Chart library contacting another origin | low | mitigate | fresh-start spec asserts one origin for every request | closed |
| T-02-27 | Tampering | Ticker text in labels and titles | low | mitigate | React text and attributes only | closed |
| T-02-28 | Denial of service | Drawn main series grows over a long session | low | accept | See accepted risks AR-02-04 (review WR-03 deferred to UI-07) | closed |
| T-02-29 | Information disclosure | Attribution link opens a third-party site | low | accept | See accepted risks AR-02-05 | closed |
| T-02-30 | Tampering | Pre-restart answer applied after restart | medium | mitigate | Generation guard, session filter for frames | closed |
| T-02-31 | Denial of service | Refetch storm from feed_status | low | mitigate | One retry loop, refetch only on a higher version (`watchlist-sync.ts`) | closed |
| T-02-32 | Repudiation | Wrong restart wording | medium | mitigate | Two fixed texts by `market_mode` (`restart.ts`), asserted literally | closed |
| T-02-33 | Elevation of privilege | Test code in the shipped image | high | mitigate | Smoke: control path 404, no tests directory | closed |
| T-02-34 | Spoofing | Guard lost between unit test and image | high | mitigate | Smoke: foreign Host 400, foreign Origin 403 on the running container | closed |
| T-02-35 | Tampering | Locked bytes differ from approved ones | medium | mitigate | Version, integrity and host compared with the committed Package lines (02-02) | closed |
| T-02-SC | Tampering | npm and uv installs (incl. two SUS packages) | high | mitigate | Exact pin 5.3.0, hash-carrying lock, approval committed first (02-02-APPROVAL.md); `npm ci --ignore-scripts`, `uv sync --frozen` | closed |

*Status: open · closed · open — below high threshold (non-blocking)*
*Severity: critical > high > medium > low — only open threats at or above workflow.security_block_on count toward threats_open*
*Disposition: mitigate (implementation required) · accept (documented risk) · transfer (third-party)*

---

## Accepted Risks Log

| Risk ID | Threat Ref | Rationale | Accepted By | Date |
|---------|------------|-----------|-------------|------|
| AR-02-01 | T-02-11 | Single local user; reads use WAL and health reads memory only, both tested while the lock is held | plan 02-04 | 2026-11-30 |
| AR-02-02 | T-02-12 | PLAN.md requires request rows for the database lifetime; one small row per user action | plan 02-04 | 2026-11-30 |
| AR-02-03 | T-02-20 | One float per ticker the single local user removed in one process | plan 02-07 | 2026-11-30 |
| AR-02-04 | T-02-28 | One point per second of one ticker, reset on selection; bounded by UI-07 in Phase 6 (review WR-03 deferred) | plan 02-10 | 2026-11-30 |
| AR-02-05 | T-02-29 | Link opens only on a user click and is required by the licence; no automatic request | plan 02-10 | 2026-11-30 |

*Accepted risks do not resurface in future audit runs.*

---

## Security Audit Trail

| Audit Date | Threats Total | Closed | Open | Run By |
|------------|---------------|--------|------|--------|
| 2026-12-01 | 36 | 36 | 0 | orchestrator (secure-phase, ASVS L1) |

---

## Sign-Off

- [x] All threats have a disposition (mitigate / accept / transfer)
- [x] Accepted risks documented in Accepted Risks Log
- [x] `threats_open: 0` confirmed
- [x] `status: verified` set in frontmatter

**Approval:** verified 2026-12-01
