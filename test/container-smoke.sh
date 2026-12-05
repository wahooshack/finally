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

health_fields() { curl -fs --max-time 5 "$BASE/api/health" | grep -o '"[a-z_]*":' | sort | tr -d '\n'; }
health_value() { curl -fs --max-time 5 "$BASE/api/health" | grep -o "\"$1\":\"[^\"]*\"" | cut -d'"' -f4; }

docker info >/dev/null 2>&1 || fail "docker daemon is not reachable (start Docker Desktop)"
docker container inspect "$NAME" >/dev/null 2>&1 && fail "container $NAME already exists; remove it first"
docker volume inspect "$VOLUME" >/dev/null 2>&1 && fail "volume $VOLUME already exists; remove it first"
trap cleanup EXIT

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

[ "$(health_fields)" = '"feed_status":"market_mode":"session_id":"status":' ] || fail "health fields: $(health_fields)"
[ "$(health_value status)" = ok ] || fail "health status is not ok"
[ "$(health_value market_mode)" = simulator ] || fail "health market_mode is not simulator"
session_before=$(health_value session_id)
echo "$session_before" | grep -Eq '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' \
  || fail "session_id is not a uuid: $session_before"
ok "health has status ok, market_mode simulator, feed_status and uuid session_id $session_before"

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
history=$(docker history --no-trunc finally)
! grep -q OPENROUTER_API_KEY <<<"$history" || fail "OPENROUTER_API_KEY appears in image history"
ok "no env file and no key name in the image"

workers=$(docker top "$NAME" | grep -c 'uvicorn app.main:app' || true)
[ "$workers" = 1 ] || fail "uvicorn process count is $workers"
ok "one uvicorn process"

page=$(curl -fs --max-time 5 "$BASE/")
grep -qi '<html' <<<"$page" || fail "/ is not HTML"
asset=$(grep -o '/_next/static/[^"]*\.js' <<<"$page" | head -1)
[ -n "$asset" ] || fail "no /_next/static asset referenced"
[ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "$BASE$asset")" = 200 ] || fail "asset $asset"
watchlist=$(curl -fs --max-time 5 "$BASE/api/watchlist")
[ "$(echo "$watchlist" | grep -o '"ticker"' | wc -l)" = 10 ] || fail "watchlist does not hold ten tickers"
ok "page, asset $asset and ten-item watchlist served"

chat=$(curl -fs --max-time 5 "$BASE/api/chat")
grep -q '"messages":\[' <<<"$chat" || fail "/api/chat has no messages list: $chat"
points=$(curl -fs --max-time 5 "$BASE/api/portfolio/history")
grep -q '"points":\[' <<<"$points" || fail "/api/portfolio/history has no points list: $points"
ok "chat and portfolio history answer"

[ "$(curl -s -o /dev/null -w '%{http_code} %{content_type}' --max-time 5 "$BASE/api/nope")" = "404 application/json" ] \
  || fail "/api/nope is not a JSON 404"
[[ "$(curl -s -o /dev/null -w '%{content_type}' --max-time 5 "$BASE/")" == text/html* ]] || fail "/ is not text/html"
ok "unknown API path answers a JSON 404 and / stays HTML"

first_line=$(curl -sN --max-time 3 "$BASE/api/stream/prices" | head -n 1 | tr -d '\r' || true)
[ "$first_line" = "event: feed_status" ] || fail "stream starts with '$first_line'"
ok "stream starts with event: feed_status"

list_watchlist() { curl -fs --max-time 5 "$BASE/api/watchlist" | grep -o '"ticker":"[A-Z]*"\|"added_at":"[^"]*"'; }
status_of() { curl -s -o /dev/null -w '%{http_code}' --max-time 5 "$@" || true; }  # curl exits 23 on an early 403 reply
new_id() { node -e 'console.log(crypto.randomUUID())'; }

listed_before=$(list_watchlist)
[ "$(status_of -H 'Host: evil.test' "$BASE/api/health")" = 400 ] || fail "foreign Host on /api/health is not 400"
[ "$(status_of -H 'Host: evil.test' "$BASE/")" = 400 ] || fail "foreign Host on / is not 400"
ok "foreign Host (evil.test) answers 400 on the API and the page"

foreign=$(status_of -X POST -H 'Origin: http://evil.test' -H 'Content-Type: application/json' \
  -d "{\"request_id\":\"$(new_id)\",\"ticker\":\"ZZFOREIGN\"}" "$BASE/api/watchlist")
[ "$foreign" = 403 ] || fail "foreign Origin POST answered $foreign"
[ "$(list_watchlist)" = "$listed_before" ] || fail "foreign Origin POST changed the watchlist"
ok "foreign Origin (evil.test) POST answers 403 and changes nothing"

[ "$(curl -s -o /dev/null -w '%{http_code} %{content_type}' --max-time 5 -X POST "$BASE/api/__test__/reset" || true)" = "404 application/json" ] \
  || fail "/api/__test__/reset is not a JSON 404"
ok "test control path answers a JSON 404"

[ -z "$(docker exec "$NAME" find /app \( -name tests -o -name e2e_support \) -not -path '/app/.venv/*')" ] \
  || fail "test code inside /app"
ok "no tests directory and no fixture app in the image"

add_id=$(new_id)
add_body="{\"request_id\":\"$add_id\",\"ticker\":\"ZZTEST\"}"
first=$(curl -s --max-time 5 -w '\n%{http_code}' -X POST -H 'Content-Type: application/json' -d "$add_body" "$BASE/api/watchlist")
second=$(curl -s --max-time 5 -w '\n%{http_code}' -X POST -H 'Content-Type: application/json' -d "$add_body" "$BASE/api/watchlist")
[ "$(echo "$first" | tail -n 1)" = 200 ] || fail "add answered: $first"
[ "$first" = "$second" ] || fail "replayed add differs: $first / $second"
ok "add with a fresh id answers 200 and the same request replays the identical body"

before=$(list_watchlist)
[ "$(echo "$before" | grep -c '"ticker":"ZZTEST"')" = 1 ] || fail "ZZTEST is not listed exactly once"
docker restart "$NAME" >/dev/null
healthy=""
for _ in $(seq 1 30); do
  if curl -fs --max-time 2 "$BASE/api/health" >/dev/null 2>&1; then healthy=1; break; fi
  sleep 1
done
[ -n "$healthy" ] || fail "health did not answer after restart"
after=$(list_watchlist)
[ "$before" = "$after" ] || fail "watchlist changed after restart"
[ "$(echo "$after" | grep -c '"ticker":"ZZTEST"')" = 1 ] || fail "added ticker is gone after restart"
ok "ticker and added_at list, including the added ZZTEST, unchanged after restart"

session_after=$(health_value session_id)
[ -n "$session_after" ] && [ "$session_after" != "$session_before" ] || fail "session_id did not change ($session_after)"
ok "session_id changed after restart ($session_after)"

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
