# FinAlly — AI Trading Workstation

An AI-powered trading workstation: live streaming prices, a simulated $10k portfolio, and an LLM chat assistant that can analyze positions and execute trades. Built by coding agents as the capstone of an agentic AI coding course.

## Status

Complete as a working demo. What each requirement is covered by, and the final test counts, are in [planning/DONE.md](planning/DONE.md). The contract is [planning/PLAN.md](planning/PLAN.md).

## Features

- Live prices over SSE with flash animations, sparklines and a detail chart
- Market orders with instant fills, positions table and trade history
- Portfolio heatmap and a 24-hour P&L chart with a $10,000 reference line
- AI chat that analyzes the portfolio, trades and manages the watchlist, and shows what actually happened
- Built-in market simulator, or real data via the Massive (Polygon.io) API

## Quick Start

Needs Docker. Run from the project root:
```bash
scripts/start_mac.sh            # macOS / Linux; --build rebuilds the image
scripts/stop_mac.sh
```

```powershell
scripts\start_windows.ps1       # Windows; -Build rebuilds the image
scripts\stop_windows.ps1
```

The app opens at http://localhost:8000. Without a `.env` the start script creates one in mock chat mode; add `OPENROUTER_API_KEY` and set `LLM_MOCK=false` for the real AI. Data lives in the `finally-data` volume and survives stop and start.

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `OPENROUTER_API_KEY` | Unless `LLM_MOCK=true` | OpenRouter key for AI chat |
| `MASSIVE_API_KEY` | No | Real market data; empty uses the simulator |
| `LLM_MOCK` | No | `true` for deterministic mock chat responses |
| `DB_PATH` | No | SQLite file; leave unset, the image sets `/app/db/finally.db` |

## Architecture

One Docker container on port 8000, published on 127.0.0.1 only: FastAPI (Python 3.13, uv) serves the REST/SSE API and a static Next.js export. SQLite persists state in a named volume. LLM calls go through LiteLLM to OpenRouter (Cerebras). The app is single-user and unauthenticated.

## Development

```bash
cd backend && uv sync && uv run --env-file ../.env uvicorn app.main:app --reload
npm --prefix frontend run dev    # http://localhost:3000, proxies /api to port 8000
```

POST and DELETE through the `next dev` proxy answer 403 by design (the local-only Origin check), so editing is tested with build-and-serve (`test/run-local.sh`).

## Testing

```bash
cd backend && uv run pytest && uv run ruff check app tests     # backend
npm --prefix frontend test                                      # frontend logic
bash test/run-local.sh                                          # browser specs against local uvicorn (port 8010)
E2E_FIXTURE=1 bash test/run-local.sh                            # fixture specs against the scripted app (port 8011)
bash test/run-container.sh                                      # browser specs against the container (port 8000 must be free)
bash test/container-smoke.sh                                    # image and container checks (port 8001)
```

Each script takes spec file names to run only those. Browser specs run with `LLM_MOCK=true` and the simulator, so they need no keys.

## Layout

```
backend/    FastAPI uv project
frontend/   Next.js static export
planning/   Specs, audit and done checklist
scripts/    Start/stop scripts
test/       Playwright E2E tests
```

## License

See [LICENSE](LICENSE).
