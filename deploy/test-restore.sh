#!/bin/bash
# Opens the newest backup in a separate, temporary database and counts what is inside.
# The real database is not touched, so it can run on the server or on another computer.
set -euo pipefail
cd "$(dirname "$0")"
docker compose run --rm --no-deps -T --user postgres --entrypoint bash -e PGBACKREST_PG1_PATH=/tmp/restore backup -c '
set -euo pipefail
mkdir -m 700 /tmp/restore
pgbackrest restore --type=default
# Never sends anything to the real backups
pg_ctl -D /tmp/restore -w -t 600 -l /tmp/restore.log -o "-c archive_mode=off -c listen_addresses= -c unix_socket_directories=/tmp" start >/dev/null || { tail -20 /tmp/restore.log; exit 1; }
until [ "$(psql -h /tmp -U postgres -Atc "select pg_is_in_recovery()")" = f ]; do sleep 1; done
psql -h /tmp -U postgres -d cosmo -c "select (select count(*) from wholesalers) as wholesalers, (select count(*) from products) as products, (select count(*) from orders) as orders, (select count(*) from invoices) as invoices, (select max(created_at) from activity_log) as last_activity"
pg_ctl -D /tmp/restore -m fast stop >/dev/null
'
echo "The backup works. Write the date in docs/RELEASE-CHECKLIST.md"
