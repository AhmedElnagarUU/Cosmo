#!/bin/sh
# Prepares the database, then starts the backend.
# The backend itself never sees the two database accounts that can skip row level security.
set -e
node dist/scripts/prepare-database.js
exec env -u ADMIN_DATABASE_URL -u MIGRATION_DATABASE_URL node dist/server.js
