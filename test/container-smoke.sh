#!/usr/bin/env bash
# Build the image and check the container facts. Uses only its own container, volume and port.
set -euo pipefail
export MSYS_NO_PATHCONV=1

NAME=finally-smoke
VOLUME=finally-smoke-data
PORT=8001
BASE="http://127.0.0.1:${PORT}"
cd "$(dirname "$0")/.."

fail() { echo "SMOKE FAIL: $1" >&2; exit 1; }
ok() { echo "ok: $1"; }
cleanup() {
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  docker volume rm "$VOLUME" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker info >/dev/null 2>&1 || fail "docker daemon is not reachable (start Docker Desktop)"
docker container inspect "$NAME" >/dev/null 2>&1 && fail "container $NAME already exists; remove it first"
docker volume inspect "$VOLUME" >/dev/null 2>&1 && fail "volume $VOLUME already exists; remove it first"

docker build -t finally . || fail "docker build"
docker run -d --name "$NAME" -v "$VOLUME:/app/db" -p "127.0.0.1:${PORT}:8000" \
  --env-file .env.example -e MASSIVE_API_KEY= -e LLM_MOCK=true finally >/dev/null || fail "docker run"

healthy=""
for _ in $(seq 1 30); do
  if curl -fs --max-time 2 "$BASE/api/health" >/dev/null 2>&1; then healthy=1; break; fi
  sleep 1
done
[ -n "$healthy" ] || { docker logs "$NAME" >&2; fail "health did not answer within 30 seconds"; }
ok "health answers"

published=$(docker port "$NAME")
[ "$(echo "$published" | grep -vc "^8000/tcp -> 127.0.0.1:${PORT}$")" = 0 ] || fail "published address: $published"
ok "published only on 127.0.0.1:${PORT} ($published)"

docker exec "$NAME" test -f /app/db/finally.db || fail "database file missing"
mount_name=$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/app/db"}}{{.Name}}{{end}}{{end}}' "$NAME")
[ "$mount_name" = "$VOLUME" ] || fail "/app/db is not the named volume (got '$mount_name')"
ok "database lives in volume $VOLUME"

uid=$(docker exec "$NAME" id -u)
[ "$uid" = 10001 ] || fail "uid is $uid"
ok "runs as uid $uid"

[ -z "$(docker exec "$NAME" find /app -name '.env*' -not -path '/app/.venv/*')" ] || fail "env file inside /app"
docker history --no-trunc finally | grep -q OPENROUTER_API_KEY && fail "OPENROUTER_API_KEY appears in image history"
ok "no env file and no key name in the image"

workers=$(docker top "$NAME" | grep -c 'uvicorn app.main:app' || true)
[ "$workers" = 1 ] || fail "uvicorn process count is $workers"
ok "one uvicorn process"

curl -fs --max-time 5 "$BASE/" | grep -qi '<html' || fail "/ is not HTML"
asset=$(curl -fs --max-time 5 "$BASE/" | grep -o '/_next/static/[^"]*\.js' | head -1)
[ -n "$asset" ] || fail "no /_next/static asset referenced"
[ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "$BASE$asset")" = 200 ] || fail "asset $asset"
watchlist=$(curl -fs --max-time 5 "$BASE/api/watchlist")
[ "$(echo "$watchlist" | grep -o '"ticker"' | wc -l)" = 10 ] || fail "watchlist does not hold ten tickers"
ok "page, asset $asset and ten-item watchlist served"

before=$(curl -fs --max-time 5 "$BASE/api/watchlist" | grep -o '"ticker":"[A-Z]*"\|"added_at":"[^"]*"')
docker restart "$NAME" >/dev/null
healthy=""
for _ in $(seq 1 30); do
  if curl -fs --max-time 2 "$BASE/api/health" >/dev/null 2>&1; then healthy=1; break; fi
  sleep 1
done
[ -n "$healthy" ] || fail "health did not answer after restart"
after=$(curl -fs --max-time 5 "$BASE/api/watchlist" | grep -o '"ticker":"[A-Z]*"\|"added_at":"[^"]*"')
[ "$before" = "$after" ] || fail "watchlist changed after restart"
ok "ticker and added_at list unchanged after restart"

curl -sN --max-time 30 "$BASE/api/stream/prices" >/dev/null 2>&1 &
stream_pid=$!
sleep 2
start=$(date +%s%N)
docker stop "$NAME" >/dev/null
elapsed_ms=$(( ($(date +%s%N) - start) / 1000000 ))
kill "$stream_pid" 2>/dev/null || true
[ "$elapsed_ms" -lt 5000 ] || fail "docker stop took ${elapsed_ms} ms"
ok "docker stop with an open stream took ${elapsed_ms} ms"

echo "SMOKE OK"
