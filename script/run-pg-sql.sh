#!/usr/bin/env bash
# Jalankan skrip SQL Postgres dengan app.schema dari apps/api/.env (DB_PG_SCHEMA).
# Cocok untuk fork framework — tidak perlu edit schema di setiap file SQL.
#
# Usage:
#   script/run-pg-sql.sh docs/database/script/001_insert_dev-ref-customer_module.sql
#   script/run-pg-sql.sh docs/database/script/004_alter_fw_groups_add_color.sql
#
# Override env:
#   DB_HOST=127.0.0.1 DB_DATABASE=integra_app script/run-pg-sql.sh path/to/file.sql
#   ENV_FILE=/path/server/.env script/run-pg-sql.sh path/to/file.sql

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${ENV_FILE:-$ROOT/apps/api/.env}"
SQL_FILE="${1:-}"

if [[ -z "$SQL_FILE" ]]; then
  echo "Usage: $0 <path-to.sql>" >&2
  exit 1
fi

if [[ ! -f "$SQL_FILE" ]]; then
  echo "File tidak ditemukan: $SQL_FILE" >&2
  exit 1
fi

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Env tidak ditemukan: $ENV_FILE (set ENV_FILE=… bila perlu)" >&2
  exit 1
fi

# Ambil nilai KEY=… dari .env; hanya kunci DB_*; tidak mengeksekusi baris lain (mis. nilai tanpa quote).
load_db_env_from_file() {
  local file="$1"
  local line key value
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line//$'\r'/}"
    line="${line#"${line%%[![:space:]]*}"}"
    [[ -z "$line" || "$line" == \#* ]] && continue
    [[ "$line" != *=* ]] && continue
    key="${line%%=*}"
    key="${key%"${key##*[![:space:]]}"}"
    value="${line#*=}"
    value="${value#"${value%%[![:space:]]*}"}"
    case "$key" in
      DB_HOST|DB_PORT|DB_USER|DB_PASSWORD|DB_DATABASE|DB_PG_SCHEMA) ;;
      *) continue ;;
    esac
    if [[ "$value" == \"*\" && "$value" == *\" ]]; then
      value="${value:1:${#value}-2}"
    elif [[ "$value" == \'*\' && "$value" == *\' ]]; then
      value="${value:1:${#value}-2}"
    fi
    printf -v "$key" '%s' "$value"
    export "$key"
  done < "$file"
}

load_db_env_from_file "$ENV_FILE"

DB_HOST="${DB_HOST:-127.0.0.1}"
DB_PORT="${DB_PORT:-5432}"
DB_USER="${DB_USER:-postgres}"
DB_PASSWORD="${DB_PASSWORD:-}"
DB_DATABASE="${DB_DATABASE:-integra_app}"
DB_PG_SCHEMA="${DB_PG_SCHEMA:-itgfw_nodejs}"

if [[ -z "$DB_PG_SCHEMA" ]]; then
  echo "DB_PG_SCHEMA kosong di $ENV_FILE" >&2
  exit 1
fi

export PGPASSWORD="$DB_PASSWORD"

echo "▶ Target: $DB_USER@$DB_HOST:$DB_PORT/$DB_DATABASE schema=$DB_PG_SCHEMA"
echo "▶ Skrip  : $SQL_FILE"

psql -v ON_ERROR_STOP=1 \
  -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_DATABASE" \
  -c "SELECT set_config('app.schema', '$DB_PG_SCHEMA', false);" \
  -f "$SQL_FILE"

echo "✅ Selesai."
