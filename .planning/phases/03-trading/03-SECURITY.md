---
phase: "3"
slug: "trading"
status: verified
# threats_open = count of OPEN threats at or above workflow.security_block_on severity (the blocking gate)
threats_open: 0
asvs_level: 1
created: "2026-12-03"
---

# Phase 3 — Security

> Per-phase security contract: threat register, accepted risks, and audit trail.

---

## Trust Boundaries

| Boundary | Description | Data Crossing |
|----------|-------------|---------------|
| Browser to FastAPI | Trade, portfolio and watchlist requests from the single local page | Trade bodies (ticker, side, quantity, request ID), portfolio JSON; simulated money only |
| Request to write transaction | One `run_mutation` transaction per trade, with one captured quote | Cash, positions, trades, operation rows |
| Host to review container | `finally-review-03` published on loopback only | HTTP on 127.0.0.1:8004 |
| Package registries to build | npm and uv installs | Committed lockfiles only |

---

## Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation | Status |
|-----------|----------|-----------|----------|-------------|------------|--------|
| T-03-01 | Tampering | TradeRequest body | medium | mitigate | `extra="forbid"`, `StrictFloat` with `allow_inf_nan=False` in backend/app/api/portfolio.py | closed |
| T-03-02 | Tampering | Retry or double click | medium | mitigate | `run_mutation` identity check in the trade route; trades `UNIQUE (user_id, request_id, action_id)` in schema.sql | closed |
| T-03-03 | Tampering | Fill price | medium | mitigate | One `capture_quote` call inside the mutation in backend/app/api/portfolio.py | closed |
| T-03-04 | Denial of service | Event loop blocked by the write lock | low | mitigate | `asyncio.to_thread(run_mutation, ...)` in the trade route | closed |
| T-03-05 | Information disclosure | 400 and 422 bodies | low | mitigate | Fixed detail strings in backend/app/portfolio/trading.py; error sweep in tests/api/test_error_contract.py | closed |
| T-03-06 | Spoofing | Cross-origin POST driving a trade | high | mitigate | `LocalOnly` middleware; foreign Origin 403 tested in backend/tests/api/test_trade.py | closed |
| T-03-07 | Tampering | Subnormal, huge or non-finite quantities | medium | mitigate | `invalid_quantity` and `math.isfinite` guards in backend/app/portfolio/trading.py | closed |
| T-03-08 | Tampering | Partial commit of a trade with its watchlist insert | medium | mitigate | One transaction; trigger rollback test in backend/tests/api/test_trade.py | closed |
| T-03-09 | Tampering | Overspend or oversell by competing requests | medium | mitigate | Balances read after `BEGIN IMMEDIATE` (backend/app/db/core.py, mutations.py); race proof is TRADE-05 in Phase 6 | closed |
| T-03-10 | Information disclosure | GET /api/portfolio read by another origin | low | accept | Loopback single-user app, LocalOnly Host check, no CORS headers (see Accepted Risks) | closed |
| T-03-11 | Repudiation | A partial valuation shown as a complete total | medium | mitigate | `total_value`/`profit` null unless all fresh in backend/app/portfolio/valuation.py; shared case table tests | closed |
| T-03-12 | Repudiation | Header Total shown as current while a holding is stale or missing | medium | mitigate | `headerTotal` in frontend/lib/valuation.ts used by Header.tsx | closed |
| T-03-13 | Tampering | An older or pre-restart portfolio answer overwriting a newer one | low | mitigate | `reducePortfolio` in frontend/lib/portfolio-state.ts, wired in portfolio-sync.ts | closed |
| T-03-14 | Repudiation | A holding hidden or valued at zero when its quote is stale or missing | medium | mitigate | Every holding renders a row with `--` values and a reason sub-row (PositionRow.tsx); positions.spec.ts | closed |
| T-03-15 | Tampering | Double fill from a double click or a resend | medium | mitigate | One UUID per action and `withOneRetry` in frontend/lib/request.ts; fixture resend test | closed |
| T-03-16 | Tampering | Script injection through a ticker or a server detail | low | mitigate | No `dangerouslySetInnerHTML` in frontend/components or frontend/app (count 0) | closed |
| T-03-17 | Repudiation | Trader told a trade failed when it may have committed | medium | mitigate | "status unknown" message plus refetch; asserted in test/tests/trade.spec.ts | closed |
| T-03-18 | Tampering | Sell all posting a rounded quantity | medium | mitigate | Exact stored double posted; 0.1 + 0.2 close in test/tests/positions.fixture.spec.ts | closed |
| T-03-19 | Information disclosure | Error bodies across routes | low | mitigate | backend/tests/api/test_error_contract.py sweep (26 passed) | closed |
| T-03-20 | Elevation of privilege | Review container exposed beyond loopback | medium | mitigate | `docker port finally-review-03` prints only 127.0.0.1:8004 | closed |
| T-03-SC | Tampering | npm and uv installs | high | mitigate | No dependency file changed in Phase 3; run-local.sh installs from committed locks with `--ignore-scripts` | closed |

*Status: open · closed · open — below high threshold (non-blocking)*
*Severity: critical > high > medium > low — only open threats at or above workflow.security_block_on count toward threats_open*
*Disposition: mitigate (implementation required) · accept (documented risk) · transfer (third-party)*

---

## Accepted Risks Log

| Risk ID | Threat Ref | Rationale | Accepted By | Date |
|---------|------------|-----------|-------------|------|
| AR-03-01 | T-03-10 | Single-user app published on loopback only; LocalOnly rejects a foreign Host (DNS rebinding) and no CORS headers are sent, so another origin's page cannot read the body | Plan 03-03 threat model | 2026-12-03 |

*Accepted risks do not resurface in future audit runs.*

---

## Security Audit Trail

| Audit Date | Threats Total | Closed | Open | Run By |
|------------|---------------|--------|------|--------|
| 2026-12-03 | 21 | 21 | 0 | /gsd-secure-phase 3 (L1 grep verification by orchestrator) |

---

## Sign-Off

- [x] All threats have a disposition (mitigate / accept / transfer)
- [x] Accepted risks documented in Accepted Risks Log
- [x] `threats_open: 0` confirmed
- [x] `status: verified` set in frontmatter

**Approval:** verified 2026-12-03
