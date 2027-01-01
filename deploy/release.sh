#!/bin/bash
# Puts the version in this folder online: build, backup, migrations, API, website.
set -euo pipefail
cd "$(dirname "$0")"
docker compose build
if [ -n "$(docker compose ps -q --status running db)" ]; then
  echo "Backup before the release"
  docker compose exec -T -u postgres db pgbackrest backup --type=incr
fi
docker compose up -d --wait --wait-timeout 600
docker compose ps
echo "Online. Now do the steps under 'After' in docs/RELEASE-CHECKLIST.md"
