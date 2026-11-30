# FinAlly — AI Trading Workstation

An AI-powered trading workstation: live streaming prices, a simulated $10k portfolio, and an LLM chat assistant that can analyze positions and execute trades. Built by coding agents as the capstone of an agentic AI coding course.

## Status

The core market data subsystem (`backend/app/market/`) is built and tested; its quote-freshness work and the rest of the platform are in development. See [planning/MARKET_DATA_SUMMARY.md](planning/MARKET_DATA_SUMMARY.md) and [planning/PLAN.md](planning/PLAN.md).

## Features

- Live prices over SSE with flash animations and sparklines
- Market orders with instant fills against a simulated portfolio
- Portfolio heatmap, P&L chart, and positions table
- AI chat that trades and manages the watchlist via natural language
- Built-in market simulator, or real data via the Massive (Polygon.io) API

## Architecture

One Docker container on port 8000: FastAPI (Python 3.13, uv) serves the REST/SSE API and a static Next.js export. SQLite persists state in a named volume. LLM calls go through LiteLLM to OpenRouter (Cerebras).

## Quick Start

Create the env file once (Phase 1 needs no secrets; an empty `MASSIVE_API_KEY` uses the simulator):

```bash
[ -f .env ] || cp .env.example .env                                  # Git Bash, macOS, Linux
# PowerShell: if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Build, run and stop (start/stop scripts arrive in Phase 7):

```bash
docker build -t finally .
docker run -d --name finally -v finally-data:/app/db -p 127.0.0.1:8000:8000 --env-file .env finally
# open http://localhost:8000
docker stop finally && docker rm finally    # the finally-data volume stays
```

In Git Bash prefix `docker` commands that take container paths with `MSYS_NO_PATHCONV=1`.

Local development, two terminals:

```bash
cd backend && uv sync && uv run --env-file ../.env uvicorn app.main:app --reload
npm --prefix frontend run dev    # http://localhost:3000, proxies /api to port 8000
cd backend && uv run pytest
```

## Testing

```bash
cd backend && uv run pytest && uv run ruff check app tests     # backend
npm --prefix frontend test                                      # frontend logic
bash test/run-local.sh fresh-start.spec.ts header.spec.ts       # browser specs against local uvicorn (port 8010)
bash test/run-container.sh fresh-start.spec.ts resilience.spec.ts  # browser specs against the container (port 8000 must be free)
bash test/container-smoke.sh                                    # image and container checks (port 8001)
```

The container commands need Docker running. They use only the names `finally-e2e`, `finally-smoke` and their `-data` volumes, and the example env file. The resilience spec runs only in the container because it stops and starts it.

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `OPENROUTER_API_KEY` | Unless `LLM_MOCK=true` | OpenRouter key for AI chat |
| `MASSIVE_API_KEY` | No | Real market data; empty uses the simulator |
| `LLM_MOCK` | No | `true` for deterministic mock LLM responses |
| `DB_PATH` | No | SQLite file; leave unset, the image sets `/app/db/finally.db` |

## Layout

```
backend/    FastAPI uv project
frontend/   Next.js static export
planning/   Specs and agent contracts
scripts/    Start/stop scripts
test/       Playwright E2E tests
```

The app is single-user and unauthenticated; it binds to localhost only.

## License

See [LICENSE](LICENSE).
