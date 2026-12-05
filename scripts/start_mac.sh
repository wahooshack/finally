#!/usr/bin/env bash
# Start FinAlly in Docker on http://localhost:8000. Safe to run again. --build rebuilds the image.
set -euo pipefail

cd "$(dirname "$0")/.."

if [ ! -f .env ]; then
  sed 's/^LLM_MOCK=.*/LLM_MOCK=true/' .env.example > .env
  echo "Chat runs in mock mode. Add OPENROUTER_API_KEY to .env and set LLM_MOCK=false for the real AI."
fi

if [ "${1:-}" = "--build" ] || ! docker image inspect finally > /dev/null 2>&1; then
  docker build -t finally .
fi

if docker container inspect finally > /dev/null 2>&1; then
  docker rm -f finally > /dev/null
fi

docker run -d --name finally -v finally-data:/app/db -p 127.0.0.1:8000:8000 --env-file .env finally > /dev/null

for _ in $(seq 60); do
  if curl -fsS http://127.0.0.1:8000/api/health > /dev/null 2>&1; then
    echo "FinAlly is running at http://localhost:8000"
    if command -v open > /dev/null; then open http://localhost:8000
    elif command -v xdg-open > /dev/null; then xdg-open http://localhost:8000 > /dev/null 2>&1 || true
    fi
    exit 0
  fi
  sleep 0.5
done

echo "FinAlly did not answer within 30 s. See: docker logs finally"
exit 1
