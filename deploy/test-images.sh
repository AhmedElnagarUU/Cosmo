#!/bin/bash
# Builds both server images and starts them with an empty database, the way the hosting service does.
#   deploy/test-images.sh
# Needs Docker. Leaves nothing running. Extra options for "docker build" go in BUILD_OPTIONS.
set -euo pipefail
cd "$(dirname "$0")/.."

net=cosmo-image-test
origin=http://localhost:3900
finish() {
  code=$?
  if [ $code -ne 0 ]; then docker logs $net-api 2>&1 | tail -40 || true; docker logs $net-web 2>&1 | tail -20 || true; fi
  docker rm -f $net-db $net-api $net-web >/dev/null 2>&1 || true
  docker network rm $net >/dev/null 2>&1 || true
  exit $code
}
trap finish EXIT
fail() { echo "FAILED: $1"; exit 1; }
wait_for() { for _ in $(seq 60); do "$@" >/dev/null 2>&1 && return 0; sleep 1; done; fail "no answer: $*"; }

docker build ${BUILD_OPTIONS:-} -q -f apps/api/Dockerfile -t $net-api . & api=$!
docker build ${BUILD_OPTIONS:-} -q -f apps/web/Dockerfile --build-arg API_URL=http://api:4000 -t $net-web . & web=$!
wait $api; wait $web

docker network create $net >/dev/null
docker run -d --name $net-db --network $net --network-alias db -e POSTGRES_PASSWORD=admin-password postgres:16 >/dev/null
docker run -d --name $net-api --network $net --network-alias api \
  -e ADMIN_DATABASE_URL=postgres://postgres:admin-password@db:5432/postgres \
  -e MIGRATION_DATABASE_URL=postgres://cosmo_owner:owner-password-for-test@db:5432/postgres \
  -e DATABASE_URL=postgres://cosmo_app:app-password-for-test@db:5432/postgres \
  -e WEB_ORIGIN=$origin -e COOKIE_SECURE=true -e CLIENT_IP_HEADER=x-real-ip \
  -e PLATFORM_KEY="$(head -c 32 /dev/urandom | base64)" \
  -e LOCAL_UPLOAD_DIR=/tmp/uploads -e DEMO_PASSWORD=Demo-for-test-1 $net-api >/dev/null
docker run -d --name $net-web --network $net -p 3900:3000 $net-web >/dev/null

wait_for curl -fsS $origin/ar/login/nour-pharma
wait_for docker exec $net-api node -e "fetch('http://localhost:4000/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
echo "ok: both servers started on an empty database"

docker exec $net-api sh -c "tr '\0' '\n' < /proc/1/environ" | grep -qE '^(ADMIN|MIGRATION)_DATABASE_URL=' && fail "the backend can see an administrator account of the database"
echo "ok: the backend sees only its own database account"

docker exec $net-api node dist/scripts/seed-demo.js >/dev/null
docker exec $net-api node dist/scripts/create-platform-admin.js --email test@example.com --name Test >/dev/null
echo "ok: demo data and a platform admin were made on the server"

# try_login <visitor address> <password> <phone>: through the website, like a browser
try_login() {
  curl -sS -o /dev/null -D - -X POST "$origin/api/v1/auth/login" -H "Origin: $origin" -H "X-Real-IP: $1" -H 'Content-Type: application/json' \
    -d "{\"loginCode\":\"nour-pharma\",\"phone\":\"$3\",\"password\":\"$2\"}"
}
answer=$(try_login 203.0.113.1 Demo-for-test-1 01000000002)
grep -q ' 200' <<<"$answer" || fail "login through the website: $answer"
grep -qi 'set-cookie: cosmo_session=.*secure' <<<"$answer" || fail "the login cookie is not marked Secure"
echo "ok: login through the website"

for _ in $(seq 31); do last=$(try_login 203.0.113.2 wrong-password 01999999999); done
grep -q ' 429' <<<"$last" || fail "wrong tries are not limited: $last"
grep -q ' 200' <<<"$(try_login 203.0.113.3 Demo-for-test-1 01100000001)" || fail "one visitor's wrong tries blocked another visitor"
echo "ok: login limits count each visitor alone"

docker restart $net-api >/dev/null
wait_for docker exec $net-api node -e "fetch('http://localhost:4000/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
grep -q ' 200' <<<"$(try_login 203.0.113.4 Demo-for-test-1 01000000002)" || fail "login after a restart"
echo "ok: a restart keeps the data"
docker stats --no-stream --format '{{.Name}} {{.MemUsage}}' $net-db $net-api $net-web
echo "All checks passed"
