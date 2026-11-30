---
phase: "01"
slug: "live-watchlist"
status: verified
# threats_open = count of OPEN threats at or above workflow.security_block_on severity (the blocking gate)
threats_open: 0
asvs_level: 1
created: "2026-11-30"
---

# Phase 01 — Security

> Per-phase security contract: threat register, accepted risks, and audit trail.

Register authored at plan time. Verified at ASVS level 1 (pattern and probe depth) by the orchestrator; no auditor agent ran.

---

## Trust Boundaries

| Boundary | Description | Data Crossing |
|----------|-------------|---------------|
| package registries -> developer machine and image | Third-party code runs next to a live provider key | Packages |
| working tree -> git history and image layers | Secrets could be committed or baked in | Env files |
| host network -> container port | Unauthenticated app | Simulated prices, watchlist |
| browser -> FastAPI (REST, SSE, static paths) | Any local page or process can call read-only routes | Request paths, payloads |
| market provider -> cache | Provider data is untrusted | Quotes |
| API payloads -> DOM | Server text becomes page content | Quotes, status |
| backend events -> displayed condition | The page must not claim more than it knows | Feed status |
| test harness -> production image | No test controls or real keys in runs | Env, routes |

---

## Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation and evidence | Status |
|-----------|----------|-----------|----------|-------------|-------------------------|--------|
| T-01-01 | Information disclosure | .gitignore | medium | mitigate | `.gitignore` ignores `.env.*` except the example, databases and build output; `git ls-files` tracks only `.env.example` | closed |
| T-01-02 | Tampering | static mount in app/main.py | medium | mitigate | StaticFiles on the absolute STATIC_DIR, mounted last; two traversal probes on the live container returned 404 | closed |
| T-01-03 | Information disclosure | FastAPI docs routes | low | mitigate | docs_url, redoc_url, openapi_url are None; live /docs, /redoc, /openapi.json all 404 | closed |
| T-01-04 | Tampering | SQL in app/db/core.py | low | mitigate | Fixed statements with bound parameters; no request data reaches SQL | closed |
| T-01-05 | Information disclosure | DNS rebinding read of the local API | low | accept | AR-01 | closed |
| T-01-06 | Information disclosure | image build context and layers | high | mitigate | `**/.env*` in .dockerignore, backend copied by named path, the frontend stage is not shipped; captured `docker history` has 0 key-name matches, image env holds no key, no env file in /app | closed |
| T-01-07 | Information disclosure | container port publishing | high | mitigate | `docker port finally` is 127.0.0.1:8000; README and scripts use the loopback mapping | closed |
| T-01-08 | Elevation of privilege | container user | medium | mitigate | `USER app`; live `id -u` is 10001; only /app/db is chowned | closed |
| T-01-09 | Denial of service | shutdown with open SSE streams | low | mitigate | `--timeout-graceful-shutdown 3` in CMD; smoke stop check under 5 s (3516 ms in 01-VERIFICATION.md) | closed |
| T-01-10 | Tampering | PriceCache.update | medium | mitigate | is_valid_quote and the out-of-order check return before any state change; cache tests pass | closed |
| T-01-11 | Repudiation | quote status on the wire | medium | mitigate | Single quote_status predicate on the cache clock; boundary tests in test_freshness.py | closed |
| T-01-12 | Information disclosure | page resources | low | mitigate | No remote URL in frontend app, components or lib (only the SVG namespace); fresh-start spec asserts one origin | closed |
| T-01-13 | Tampering | rendering API text | low | mitigate | No innerHTML, dangerouslySetInnerHTML or eval in the frontend | closed |
| T-01-14 | Information disclosure | GET /api/health | low | mitigate | Four fixed fields; test_health_has_exactly_four_fields | closed |
| T-01-15 | Information disclosure | provider failure logging | low | mitigate | massive_client logs only the exception; api_key is never formatted into a message | closed |
| T-01-16 | Denial of service | health under database contention | low | mitigate | Health reads memory only; a test holds the write lock | closed |
| T-01-17 | Tampering | WatchlistRow price and title writes | low | mitigate | No HTML-parsing API used in the frontend | closed |
| T-01-18 | Spoofing | stale price presented as live | medium | mitigate | effectiveStatus returns any non-fresh server status unchanged | closed |
| T-01-19 | Denial of service | unbounded SSE connections | low | accept | AR-02 | closed |
| T-01-20 | Tampering | stream payload encoding | low | mitigate | raw_data with json.dumps allow_nan=False in stream.py | closed |
| T-01-21 | Information disclosure | feed_status payload | low | mitigate | feed_payload: three market fields plus the two state fields; payload asserted in stream tests | closed |
| T-01-22 | Spoofing | displayed connection and feed state | medium | mitigate | shownFeed returns unknown unless connected with a feed event | closed |
| T-01-23 | Denial of service | reconnect attempts | low | mitigate | backoffMs capped at 10 s; header.spec.ts asserts one live EventSource | closed |
| T-01-24 | Elevation of privilege | test controls in the production image | medium | mitigate | No test route, flag or module in backend/app; `test` is in .dockerignore | closed |
| T-01-25 | Information disclosure | credentials in test runs | medium | mitigate | Container scripts use the example env file with an explicit empty MASSIVE_API_KEY; playwright.config.ts sets it empty for local runs | closed |
| T-01-26 | Information disclosure | finished image contents and publishing | high | mitigate | Checks of T-01-06 to T-01-08 run on the image built for UAT | closed |
| T-01-27 | Information disclosure | error responses (api/errors.py) | medium | mitigate | Fixed 500 text; 422 from loc and msg only; body-content tests in test_errors.py | closed |
| T-01-SC | Tampering | npm and uv installs | high | mitigate | Hash-carrying locks, human-approved on 2026-11-29 and unchanged since plan 01-01; host `npm ci --ignore-scripts`; image `npm ci` and `uv sync --frozen`; no litellm. Plans 01-04, 01-06 and 01-08 marked it accept because they add no package | closed |

*Status: open · closed · open — below high threshold (non-blocking)*

Backend suite on 2026-11-30: 217 passed. Browser specs were not re-run here; see 01-VERIFICATION.md.

Follow-up (not a blocker): 01-REVIEW.md WR-01, the smoke script's key-name check can pass vacuously. The fact was proved independently above, but the script should be fixed before Phase 7 reuses it.

---

## Accepted Risks Log

| Risk ID | Threat Ref | Rationale | Accepted By | Date |
|---------|------------|-----------|-------------|------|
| AR-01 | T-01-05 | Only simulated prices and the default watchlist are readable, no mutating route exists; Host and Origin checks are PLAT-07 in Phase 2 | Plan 01-02 disposition | 2026-11-29 |
| AR-02 | T-01-19 | Local single user; each stream costs one generator and one 0.3 ms read per second | Plan 01-08 disposition | 2026-11-29 |

---

## Security Audit Trail

| Audit Date | Threats Total | Closed | Open | Run By |
|------------|---------------|--------|------|--------|
| 2026-11-30 | 28 | 28 | 0 | Claude (gsd-secure-phase, L1) |

---

## Sign-Off

- [x] All threats have a disposition (mitigate / accept / transfer)
- [x] Accepted risks documented in Accepted Risks Log
- [x] `threats_open: 0` confirmed
- [x] `status: verified` set in frontmatter

**Approval:** verified 2026-11-30
