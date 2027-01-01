#!/bin/bash
# Runs once, when the database is new. cosmo_owner owns the tables and runs migrations.
# cosmo_app is the user of the running app. Neither is an administrator, so row level security
# always applies (docs/technical/04-security.md).
set -euo pipefail
psql -v ON_ERROR_STOP=1 -U postgres -v owner="$DB_OWNER_PASSWORD" -v app="$DB_APP_PASSWORD" <<'SQL'
CREATE ROLE cosmo_owner LOGIN PASSWORD :'owner';
CREATE ROLE cosmo_app LOGIN PASSWORD :'app';
CREATE DATABASE cosmo OWNER cosmo_owner;
REVOKE CONNECT ON DATABASE cosmo FROM PUBLIC;
GRANT CONNECT ON DATABASE cosmo TO cosmo_app;
SQL
