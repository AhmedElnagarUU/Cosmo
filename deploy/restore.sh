#!/bin/bash
# REPLACES the real database with a backup. Everything after that time is lost.
# Usage: ./restore.sh                         the newest possible moment
#        ./restore.sh "2027-01-15 13:45:00+02"  that moment
set -euo pipefail
cd "$(dirname "$0")"
echo "This replaces the database with the backup of: ${1:-the newest possible moment}"
read -r -p "Type RESTORE to continue: " answer
[ "$answer" = RESTORE ] || { echo "Nothing was changed."; exit 1; }
target=()
[ $# -eq 0 ] || target=(--type=time "--target=$1" --target-action=promote)
docker compose stop caddy web api backup
docker compose stop db
docker compose run --rm --no-deps -T --user postgres --entrypoint pgbackrest backup restore --delta "${target[@]}"
docker compose up -d --wait --wait-timeout 600
echo "Restored. Check the newest orders before people continue."
