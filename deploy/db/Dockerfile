# PostgreSQL 16 with pgBackRest, which makes the backups
FROM postgres:16-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends pgbackrest curl ca-certificates && rm -rf /var/lib/apt/lists/* \
 && mkdir -p /cosmo && chown postgres:postgres /cosmo
COPY 01-roles.sh /docker-entrypoint-initdb.d/
COPY --chmod=755 backup-every-night /usr/local/bin/
