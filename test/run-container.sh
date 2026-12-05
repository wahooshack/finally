#!/usr/bin/env bash
# Build the image, run it as finally-e2e on 127.0.0.1:8000 with a throwaway volume, then run the
# Playwright specs given as arguments against it. Removes only finally-e2e and finally-e2e-data.
set -euo pipefail
export MSYS_NO_PATHCONV=1

NAME=finally-e2e
VOLUME=finally-e2e-data
cd "$(dirname "$0")/.."

cleanup() {
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  docker volume rm "$VOLUME" >/dev/null 2>&1 || true
}

docker info >/dev/null 2>&1 || { echo "docker daemon is not reachable (start Docker Desktop)" >&2; exit 1; }

trap cleanup EXIT
cleanup
rc=0
curl -s --max-time 2 -o /dev/null http://127.0.0.1:8000/ || rc=$?
if [ "$rc" != 7 ]; then
  echo "port 8000 is in use; stop whatever listens there (for example: docker stop finally)" >&2
  exit 1
fi

docker build -t finally .
docker run -d --name "$NAME" -v "$VOLUME:/app/db" -p 127.0.0.1:8000:8000 \
  --env-file .env.example -e MASSIVE_API_KEY= -e LLM_MOCK=true finally >/dev/null

for _ in $(seq 1 30); do
  curl -fs --max-time 2 http://127.0.0.1:8000/api/health >/dev/null 2>&1 && break
  sleep 1
done
curl -fs --max-time 2 http://127.0.0.1:8000/api/health >/dev/null || {
  docker logs "$NAME" >&2
  echo "health did not answer within 30 seconds" >&2
  exit 1
}

[ -d test/node_modules ] || npm --prefix test ci --ignore-scripts
npm --prefix test test -- "$@"
