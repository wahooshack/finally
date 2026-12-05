#!/usr/bin/env bash
# Build the static frontend, copy it into backend/static, then run the Playwright specs
# given as arguments against uvicorn on port 8010 (E2E_LOCAL=1 selects that mode).
set -euo pipefail

cd "$(dirname "$0")/.."

[ -d frontend/node_modules/lightweight-charts ] || npm --prefix frontend ci --ignore-scripts
[ -d test/node_modules ] || npm --prefix test ci --ignore-scripts

npm --prefix frontend run build

rm -rf backend/static
cp -r frontend/out backend/static

E2E_LOCAL=1 npm --prefix test test -- "$@"
