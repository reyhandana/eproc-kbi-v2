#!/usr/bin/env bash
# Restore dump Navicat docs/database/db_eproc_itg2.sql ke Postgres lokal.
# Target: DB integra_app · role itgfwnode · schema eproc (selaras apps/api/.env)
#
# Pakai (dari root repo):
#   bash script/restore-db-eproc-itg2.sh
#
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DUMP="${ROOT}/docs/database/db_eproc_itg2.sql"
PGHOST="${PGHOST:-127.0.0.1}"
PGPORT="${PGPORT:-5432}"
DB_NAME="integra_app"
DB_USER="itgfwnode"
DB_PASS="eproc_local"
DB_SCHEMA="eproc"

if [[ ! -f "$DUMP" ]]; then
  echo "Error: dump tidak ditemukan: $DUMP" >&2
  exit 1
fi

echo "==> Role ${DB_USER}"
psql -h "$PGHOST" -p "$PGPORT" -d postgres -v ON_ERROR_STOP=1 <<SQL
DO \$do\$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${DB_USER}') THEN
    CREATE ROLE ${DB_USER} LOGIN PASSWORD '${DB_PASS}';
  ELSE
    ALTER ROLE ${DB_USER} WITH LOGIN PASSWORD '${DB_PASS}';
  END IF;
END
\$do\$;
SQL

echo "==> Database ${DB_NAME}"
psql -h "$PGHOST" -p "$PGPORT" -d postgres -v ON_ERROR_STOP=1 -tAc \
  "SELECT 1 FROM pg_database WHERE datname='${DB_NAME}'" | grep -q 1 \
  || psql -h "$PGHOST" -p "$PGPORT" -d postgres -v ON_ERROR_STOP=1 \
       -c "CREATE DATABASE ${DB_NAME} OWNER ${DB_USER} ENCODING 'UTF8'"

echo "==> Schema ${DB_SCHEMA}"
psql -h "$PGHOST" -p "$PGPORT" -d "$DB_NAME" -v ON_ERROR_STOP=1 <<SQL
CREATE SCHEMA IF NOT EXISTS ${DB_SCHEMA} AUTHORIZATION ${DB_USER};
GRANT ALL ON SCHEMA ${DB_SCHEMA} TO ${DB_USER};
GRANT CONNECT ON DATABASE ${DB_NAME} TO ${DB_USER};
ALTER ROLE ${DB_USER} SET search_path TO ${DB_SCHEMA}, public;
SQL

echo "==> Restore dump ($(du -h "$DUMP" | awk '{print $1}'))"
psql -h "$PGHOST" -p "$PGPORT" -d "$DB_NAME" -v ON_ERROR_STOP=1 -f "$DUMP"

echo "==> Cek singkat"
psql -h "$PGHOST" -p "$PGPORT" -d "$DB_NAME" -c \
  "SELECT count(*) AS tabel FROM information_schema.tables WHERE table_schema='${DB_SCHEMA}'"
psql -h "$PGHOST" -p "$PGPORT" -d "$DB_NAME" -c \
  "SELECT count(*) AS fw_users FROM ${DB_SCHEMA}.fw_users"

echo "Selesai. Pastikan apps/api/.env: DB_DATABASE=${DB_NAME} DB_USER=${DB_USER} DB_PG_SCHEMA=${DB_SCHEMA}"
