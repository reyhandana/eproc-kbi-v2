#!/usr/bin/env bash
# Bootstrap PostgreSQL untuk FW-Integra boilerplate (multi-app di satu host).
# Menjalankan: role + database + schema (000), restore snapshot dengan remap schema,
# skrip bawaan FW 001–027, dan menulis apps/api/.env (DB_*).
#
# Prasyarat: psql, akses superuser PostgreSQL (biasanya postgres).
#
# Contoh interaktif:
#   ./script/init-pg-boilerplate.sh
#
# Contoh non-interaktif:
#   ./script/init-pg-boilerplate.sh \
#     --pg-host 127.0.0.1 --pg-port 5432 \
#     --db-name acme_app --db-user acme_node --db-password 'Secret1!' --db-schema acme_core \
#     --yes
#
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SQL_000="${ROOT}/docs/database/script/000_init_pg_schema.sql"
SNAPSHOT_STRUCTURE="${ROOT}/docs/database/fw26-postgres-structure.sql"
SNAPSHOT_DATA="${ROOT}/docs/database/fw26-postgres-data.sql"
ENV_FILE="${ROOT}/apps/api/.env"
ENV_EXAMPLE="${ROOT}/apps/api/.env.example"
ROOT_ENV_FILE="${ROOT}/.env"
ROOT_ENV_EXAMPLE="${ROOT}/.env.example"

# Schema hardcoded di snapshot boilerplate (lihat docs/database/fw26-postgres-structure.sql).
SNAPSHOT_SCHEMA="itgfw_nodejs"

PG_HOST="${PG_HOST:-}"
PG_PORT="${PG_PORT:-}"
PG_SUPERUSER="${PG_SUPERUSER:-postgres}"
DB_NAME=""
DB_USER=""
DB_PASSWORD=""
DB_SCHEMA=""
SKIP_ENV=0
ADD_SCHEMA_ONLY=0
ASSUME_YES=0
DRY_RUN=0

usage() {
  cat <<'EOF'
Usage: init-pg-boilerplate.sh [options]

Opsi:
  --db-name NAME       DB_DATABASE (wajib)
  --db-user USER       DB_USER / role login (wajib)
  --db-password PASS   DB_PASSWORD (wajib)
  --db-schema SCHEMA   DB_PG_SCHEMA (wajib)
  --pg-host HOST       Host PostgreSQL (default: 127.0.0.1)
  --pg-port PORT       Port (default: 5432)
  --pg-superuser USER  Superuser bootstrap (default: postgres)
  --skip-env           Jangan ubah apps/api/.env dan .env root
  --add-schema-only    Tambah schema+role baru di database yang sudah ada (DB_NAME harus sudah ada)
  --yes                Lewati konfirmasi
  --dry-run            Tampilkan rencana tanpa eksekusi
  -h, --help           Bantuan

Variabel lingkungan:
  PG_HOST              Host PostgreSQL (default: 127.0.0.1)
  PG_PORT              Port (default: 5432)
  PG_SUPERUSER         Superuser bootstrap (default: postgres)
  PG_SUPERPASSWORD     Password superuser (jika tidak, prompt)

Setiap app di host yang sama: gunakan kombinasi database + user + schema unik.
Multi-tenant (satu DB, banyak schema): ulangi skrip dengan --db-name sama,
--db-user + --db-schema berbeda; run ke-2+ pakai --skip-env bila satu codebase.
Snapshot diremap otomatis dari itgfw_nodejs → --db-schema (tanpa DROP schema).
Jika schema target sudah ada, skrip berhenti — tidak menghapus data.
EOF
}

validate_identifier() {
  local label="$1" value="$2"
  if [[ ! "$value" =~ ^[a-zA-Z_][a-zA-Z0-9_]*$ ]]; then
    echo "Error: ${label} tidak valid (${value}). Gunakan identifier PostgreSQL (huruf, angka, underscore)." >&2
    exit 1
  fi
  if ((${#value} > 63)); then
    echo "Error: ${label} terlalu panjang (max 63)." >&2
    exit 1
  fi
}

prompt_if_empty() {
  local var_name="$1" prompt_text="$2" default_val="${3:-}"
  local current="${!var_name}"
  if [[ -n "$current" ]]; then
    return
  fi
  if [[ -n "$default_val" ]]; then
    read -r -p "${prompt_text} [${default_val}]: " input
    input="${input:-$default_val}"
  else
    read -r -p "${prompt_text}: " input
  fi
  printf -v "$var_name" '%s' "$input"
}

prompt_password() {
  if [[ -n "$DB_PASSWORD" ]]; then
    return
  fi
  read -r -s -p "DB_PASSWORD (role aplikasi): " DB_PASSWORD
  echo ""
  if [[ -z "$DB_PASSWORD" ]]; then
    echo "Error: password role aplikasi wajib." >&2
    exit 1
  fi
}

validate_pg_port() {
  if ! [[ "$PG_PORT" =~ ^[0-9]+$ ]] || (( PG_PORT < 1 || PG_PORT > 65535 )); then
    echo "Error: PostgreSQL port tidak valid (${PG_PORT}). Gunakan 1–65535." >&2
    exit 1
  fi
}

escape_psql_single_quoted() {
  local s="$1"
  s="${s//\'/\'\'}"
  printf "'%s'" "$s"
}

update_env_var() {
  local key="$1" val="$2" file="$3"
  local quoted
  quoted="$(escape_psql_single_quoted "$val")"
  if grep -q "^${key}=" "$file" 2>/dev/null; then
    sed -i "s|^${key}=.*|${key}=${quoted}|" "$file"
  else
    echo "${key}=${quoted}" >>"$file"
  fi
}

run_psql_super() {
  local db="${1:-postgres}"
  shift
  PGPASSWORD="${PG_SUPERPASSWORD:-}" psql -h "$PG_HOST" -p "$PG_PORT" -U "$PG_SUPERUSER" -d "$db" -v ON_ERROR_STOP=1 "$@"
}

run_psql_app() {
  PGPASSWORD="$DB_PASSWORD" psql -h "$PG_HOST" -p "$PG_PORT" -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 "$@"
}

# Terapkan skrip bawaan FW 001–027 (wajib setelah restore; idempoten).
# Kegagalan per-file dicatat sebagai peringatan (mis. PostGIS / modul target hilang).
apply_fw_builtin_scripts() {
  local script_dir="${ROOT}/docs/database/script"
  local ok=0 fail=0
  local f base num

  echo "==> Memastikan ekstensi PostGIS (untuk skrip 008/009)..."
  if ! run_psql_super "$DB_NAME" -c "CREATE EXTENSION IF NOT EXISTS postgis;" >/dev/null 2>&1; then
    echo "    (peringatan) CREATE EXTENSION postgis gagal — 008/009 mungkin dilewati"
  fi

  echo "==> Menerapkan skrip bawaan FW (001–027)..."
  shopt -s nullglob
  for f in "${script_dir}"/0[0-2][0-9]_*.sql; do
    base="$(basename "$f")"
    num="${base%%_*}"
    # Hanya 001–027 (bukan 000 bootstrap, bukan 028+ domain)
    if ! [[ "$num" =~ ^[0-9]+$ ]]; then
      continue
    fi
    if (( 10#$num < 1 || 10#$num > 27 )); then
      continue
    fi
    if PGPASSWORD="$DB_PASSWORD" psql -h "$PG_HOST" -p "$PG_PORT" -U "$DB_USER" -d "$DB_NAME" \
      -v ON_ERROR_STOP=1 \
      -c "SELECT set_config('app.schema', '${DB_SCHEMA}', false);" \
      -f "$f" >/dev/null; then
      echo "    OK  ${base}"
      ok=$((ok + 1))
    else
      echo "    WARN gagal ${base}"
      fail=$((fail + 1))
    fi
  done
  shopt -u nullglob
  echo "    Ringkas skrip FW: ${ok} ok, ${fail} peringatan"
}

# Cek apakah database target sudah ada di cluster.
database_exists() {
  local result
  result="$(run_psql_super postgres -tAc "SELECT 1 FROM pg_database WHERE datname = $(escape_psql_single_quoted "$DB_NAME")")"
  [[ "$result" == "1" ]]
}

# Cek apakah schema target sudah ada (hanya meaningful bila database ada).
schema_exists() {
  local result
  result="$(run_psql_super "$DB_NAME" -tAc "SELECT 1 FROM pg_namespace WHERE nspname = $(escape_psql_single_quoted "$DB_SCHEMA")")"
  [[ "$result" == "1" ]]
}

# Keluar bila schema sudah ada — snapshot asli memuat DROP SCHEMA; kita tidak menjalankannya.
abort_if_schema_exists() {
  if ! database_exists; then
    if [[ $ADD_SCHEMA_ONLY -eq 1 ]]; then
      echo "Error: --add-schema-only membutuhkan database '${DB_NAME}' yang sudah ada." >&2
      exit 1
    fi
    return
  fi
  if schema_exists; then
    cat >&2 <<EOF

⚠️  Schema '${DB_SCHEMA}' sudah ada di database '${DB_NAME}'.

Skrip ini TIDAK akan menghapus (DROP) schema yang sudah ada — untuk mencegah kehilangan data.

Pilihan:
  • Gunakan nama schema lain (--db-schema NAMA_LAIN)
  • Hapus schema manual hanya jika ingin mengganti dari awal (PERINGATAN: semua data di schema hilang):
      psql -U ${PG_SUPERUSER} -d ${DB_NAME} -c 'DROP SCHEMA ${DB_SCHEMA} CASCADE;'
  • Backup terlebih dahulu sebelum DROP manual

Keluar tanpa perubahan.
EOF
    exit 2
  fi
}

# Remap schema snapshot; struktur: buang DROP/CREATE SCHEMA (schema sudah dibuat di langkah 000).
filter_snapshot_for_restore() {
  local file="$1"
  sed \
    -e "s/${SNAPSHOT_SCHEMA}/${DB_SCHEMA}/g" \
    -e "/^DROP SCHEMA IF EXISTS ${DB_SCHEMA};/d" \
    -e "/^CREATE SCHEMA ${DB_SCHEMA};/d" \
    "$file"
}

write_env_files() {
  if [[ ! -f "$ENV_FILE" ]]; then
    cp "$ENV_EXAMPLE" "$ENV_FILE"
  fi
  update_env_var DB_CLIENT "pg" "$ENV_FILE"
  update_env_var DB_HOST "$PG_HOST" "$ENV_FILE"
  update_env_var DB_PORT "$PG_PORT" "$ENV_FILE"
  update_env_var DB_USER "$DB_USER" "$ENV_FILE"
  update_env_var DB_PASSWORD "$DB_PASSWORD" "$ENV_FILE"
  update_env_var DB_DATABASE "$DB_NAME" "$ENV_FILE"
  update_env_var DB_PG_SCHEMA "$DB_SCHEMA" "$ENV_FILE"

  if [[ ! -f "$ROOT_ENV_FILE" ]]; then
    cp "$ROOT_ENV_EXAMPLE" "$ROOT_ENV_FILE"
  fi
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --db-name) DB_NAME="$2"; shift 2 ;;
    --db-user) DB_USER="$2"; shift 2 ;;
    --db-password) DB_PASSWORD="$2"; shift 2 ;;
    --db-schema) DB_SCHEMA="$2"; shift 2 ;;
    --pg-host) PG_HOST="$2"; shift 2 ;;
    --pg-port) PG_PORT="$2"; shift 2 ;;
    --pg-superuser) PG_SUPERUSER="$2"; shift 2 ;;
    --skip-env) SKIP_ENV=1; shift ;;
    --add-schema-only) ADD_SCHEMA_ONLY=1; shift ;;
    --yes) ASSUME_YES=1; shift ;;
    --dry-run) DRY_RUN=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Opsi tidak dikenal: $1" >&2; usage; exit 1 ;;
  esac
done

if ! command -v psql >/dev/null 2>&1; then
  echo "Error: psql tidak ditemukan di PATH." >&2
  exit 1
fi

if [[ ! -f "$SQL_000" || ! -f "$SNAPSHOT_STRUCTURE" || ! -f "$SNAPSHOT_DATA" ]]; then
  echo "Error: file SQL tidak ditemukan. Jalankan dari root repo FW-Integra." >&2
  exit 1
fi

prompt_if_empty DB_NAME "DB_DATABASE" "integra_app"
prompt_if_empty DB_USER "DB_USER (role login)" "itgfwnode"
prompt_if_empty DB_SCHEMA "DB_PG_SCHEMA" "itgfw_nodejs"
prompt_if_empty PG_HOST "PostgreSQL host (DB_HOST)" "127.0.0.1"
prompt_if_empty PG_PORT "PostgreSQL port (DB_PORT)" "5432"
validate_pg_port
prompt_password

validate_identifier "DB_DATABASE" "$DB_NAME"
validate_identifier "DB_USER" "$DB_USER"
validate_identifier "DB_PG_SCHEMA" "$DB_SCHEMA"

if [[ -z "${PG_SUPERPASSWORD:-}" ]]; then
  read -r -s -p "Password PostgreSQL superuser (${PG_SUPERUSER}): " PG_SUPERPASSWORD
  echo ""
fi

abort_if_schema_exists

echo ""
echo "=== Rencana inisialisasi PostgreSQL ==="
echo "  Host          : ${PG_HOST}:${PG_PORT}"
echo "  Superuser     : ${PG_SUPERUSER}"
echo "  Database      : ${DB_NAME}"
echo "  Role aplikasi : ${DB_USER}"
echo "  Schema        : ${DB_SCHEMA}"
echo "  Mode          : $([[ $ADD_SCHEMA_ONLY -eq 1 ]] && echo 'tambah schema di DB existing' || echo 'database + schema baru')"
echo "  Snapshot      : ${SNAPSHOT_SCHEMA} → ${DB_SCHEMA} (struktur + data, tanpa DROP SCHEMA)"
echo "  Skrip FW      : docs/database/script/001–027 (wajib setelah restore)"
echo "  apps/api/.env  : $([[ $SKIP_ENV -eq 1 ]] && echo 'lewati' || echo 'buat/update DB_*')"
echo "  .env (root)   : $([[ $SKIP_ENV -eq 1 ]] && echo 'lewati' || echo 'buat dari .env.example bila belum ada')"
echo ""

if [[ $ASSUME_YES -ne 1 ]]; then
  read -r -p "Lanjutkan? [y/N] " confirm
  if [[ ! "$confirm" =~ ^[yY]$ ]]; then
    echo "Dibatalkan."
    exit 0
  fi
fi

if [[ $DRY_RUN -eq 1 ]]; then
  echo "(dry-run — tidak ada perubahan)"
  exit 0
fi

TMP_000="$(mktemp)"
trap 'rm -f "$TMP_000"' EXIT

PASS_PSQL="$(escape_psql_single_quoted "$DB_PASSWORD")"
sed \
  -e "s/^\\\\set app_role         .*/\\\\set app_role         ${DB_USER}/" \
  -e "s/^\\\\set app_password     .*/\\\\set app_password     ${PASS_PSQL}/" \
  -e "s/^\\\\set app_database     .*/\\\\set app_database     ${DB_NAME}/" \
  -e "s/^\\\\set app_schema       .*/\\\\set app_schema       ${DB_SCHEMA}/" \
  "$SQL_000" >"$TMP_000"

echo "==> [1/5] Bootstrap role, database, schema..."
run_psql_super postgres -f "$TMP_000"

echo "==> [2/5] Restore struktur snapshot (sebagai ${DB_USER}, tanpa DROP SCHEMA)..."
filter_snapshot_for_restore "$SNAPSHOT_STRUCTURE" | run_psql_app -f -

echo "==> [3/5] Restore data inisialisasi..."
filter_snapshot_for_restore "$SNAPSHOT_DATA" | run_psql_app -f -

echo "==> [4/5] Skrip bawaan FW (docs/database/script/001–027)..."
apply_fw_builtin_scripts

if [[ $SKIP_ENV -eq 0 ]]; then
  echo "==> [5/5] Menulis apps/api/.env dan .env root ..."
  write_env_files
else
  echo "==> [5/5] Lewati .env (--skip-env)"
fi

echo ""
echo "Selesai."
echo "  Database : ${DB_NAME}"
echo "  Schema   : ${DB_SCHEMA}"
echo "  User     : ${DB_USER}"
echo ""
echo "Langkah berikut:"
echo "  npm run server:dev   # API"
echo "  npm run dev          # Vite"
echo ""
echo "File env:"
echo "  apps/api/.env  — DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_DATABASE, DB_PG_SCHEMA"
echo "  .env (root)   — salin dari .env.example (proxy Vite; DB di apps/api/.env)"
echo ""
echo "Sesuaikan koneksi DB client / DATABASE_URI dengan kredensial yang sama (DB_HOST, DB_USER, DB_PG_SCHEMA di apps/api/.env)."
echo "Skrip domain produk (028+): jalankan terpisah setelah bawaan FW — lihat docs/fw/01-FW-INTEGRA-DB-RBAC.md §2.1."
