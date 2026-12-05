---
status: complete
phase: 01-live-watchlist
source: [01-VERIFICATION.md]
started: 2026-11-30T06:57:38Z
updated: 2026-11-30T08:39:31.298Z
---

## Current Test

[testing complete]

## Tests

### 1. Visual and flash check of the review container
expected: At http://localhost:8002, 1440 x 900 and 1024 x 768: a dense dark terminal in the CONTEXT layout; ten tickers flashing green and red and fading, with a triangle beside the price; status words and times in every row; three separate header segments; nothing overlaps, wraps or jumps
result: pass
reported: "approved"
note: User also asked for a per-row line graph, then chose to leave it as described for Phase 2

### 2. Cold Start Smoke Test
expected: From the repo root run: docker build -t finally . then docker run -d --name finally -v finally-data:/app/db -p 127.0.0.1:8000:8000 --env-file .env finally (no finally-data volume exists yet, so this is a fresh database). Open http://localhost:8000. It starts without errors and within a few seconds shows AAPL, GOOGL, MSFT, AMZN, TSLA, NVDA, META, JPM, V, NFLX in that order with changing prices, and the header reads Connected and Healthy Simulator.
result: pass

### 3. Outage Look and Feel
expected: With http://localhost:8000 open, run: docker stop finally. The header changes to Reconnecting and a banner says 'Reconnecting. Showing last received prices.'; about 15 s later it reads Disconnected with the longer banner, and after about a minute rows turn Stale while keeping their last prices. Run: docker start finally. Without reloading, the header returns to Connected and Healthy, the banner goes away and prices move again. The segments and banner look right throughout, and nothing jumps or overlaps awkwardly.
result: pass

## Summary

total: 3
passed: 3
issues: 0
pending: 0
skipped: 0
blocked: 0

## Gaps
