#!/bin/bash
# Starts everything in deploy/compose.yml on a test computer and uses it like a new customer.
# Then it loses the database, twice, and brings it back from the backup. GitHub runs this after every push.
# Never run it on a real server: it deletes the data.
set -euo pipefail
cd "$(dirname "$0")/.."
step() { printf '\n== %s\n' "$*"; }
[ ! -e .env ] || { echo "deploy/.env exists, so this may be a real server. Stopped."; exit 1; }

step "Settings"
./new-env.sh localhost
# Photos and backups stay on this computer
sed -i 's/^STORAGE_DRIVER=.*/STORAGE_DRIVER=local/; s/^\(BACKUP_S3_[A-Z_]*\)=.*/\1=unused/' .env
echo "BACKUP_TYPE=posix" >> .env

step "Start, and wait for the first backup"
./release.sh

new_wholesaler() {
  docker compose run --rm -T migrate node dist/scripts/create-wholesaler.js --name "$1" --login-code "$1" --owner-name "Khaled Mansour" --owner-phone "$2"
}
wholesalers() { docker compose exec -T db psql -U postgres -d cosmo -Atc "select string_agg(login_code, ',' order by login_code) from wholesalers"; }
changes_saved() { docker compose exec -T db psql -U postgres -qAtc "select pg_switch_wal()" > /dev/null; sleep 5; }

step "A real order through HTTPS"
password=$(new_wholesaler first 01000000001 | sed -n 's/^Temporary password.*: //p')
# Caddy makes its own certificate for localhost
NODE_TLS_REJECT_UNAUTHORIZED=0 node --no-warnings test/first-order.mjs https://localhost first 01000000001 "$password"
curl -skf https://localhost/health
for port in 3000 4000 5432; do
  if curl -s -m 2 "localhost:$port" > /dev/null || [ $? -ne 7 ]; then echo "Port $port is open to everybody"; exit 1; fi
done

step "The newest backup opens"
changes_saved
./test-restore.sh

step "Back to an earlier moment"
moment=$(date -u +'%Y-%m-%d %H:%M:%S+00')
sleep 2
new_wholesaler mistake 01000000009 > /dev/null
[ "$(wholesalers)" = "first,mistake" ]
changes_saved
echo RESTORE | ./restore.sh "$moment"
[ "$(wholesalers)" = "first" ]

step "The database of the server is lost"
new_wholesaler second 01000000008 > /dev/null
changes_saved
docker compose down
docker volume rm cosmo_db-data
echo RESTORE | ./restore.sh
[ "$(wholesalers)" = "first,second" ]
curl -skf https://localhost/health

step "A second release keeps the data"
./release.sh
[ "$(wholesalers)" = "first,second" ]
printf '\nEverything works\n'
