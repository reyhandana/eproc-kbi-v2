#!/usr/bin/env bash
# Uji deploy dev (monorepo artifact) dan prod (folder dist/) — tanpa Vite dev server.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

HOST="${FW_TEST_HOST:-127.0.0.1}"
PORT="${FW_TEST_PORT:-3002}"
BASE="http://${HOST}:${PORT}"
API_ENV="${ROOT}/apps/api/.env"
DIST_ENV="${ROOT}/dist/server/.env"
LOG_DIR="${ROOT}/.deploy-test-logs"
mkdir -p "$LOG_DIR"

pass=0
fail=0
health_ok=0

log() { printf '%s\n' "$*"; }

assert_http() {
  local label="$1" url="$2" expect_code="${3:-200}" pattern="${4:-}"
  local body code
  body="$(curl -sS -w $'\n%{http_code}' "$url" || true)"
  code="${body##*$'\n'}"
  body="${body%$'\n'*}"
  if [[ "$code" != "$expect_code" ]]; then
    log "FAIL [$label] HTTP $code (expected $expect_code) — $url"
    fail=$((fail + 1))
    return 1
  fi
  if [[ -n "$pattern" ]] && ! grep -q "$pattern" <<<"$body"; then
    log "FAIL [$label] body tidak cocok /$pattern/ — $url"
    fail=$((fail + 1))
    return 1
  fi
  log "OK   [$label] $url"
  pass=$((pass + 1))
}

wait_health() {
  local pid="$1" tries=30
  while ((tries > 0)); do
    if curl -sf "${BASE}/health" >/dev/null 2>&1; then
      health_ok=1
      return 0
    fi
    if ! kill -0 "$pid" 2>/dev/null; then
      log "FAIL server (pid $pid) exit sebelum health OK — lihat log"
      fail=$((fail + 1))
      return 1
    fi
    sleep 1
    tries=$((tries - 1))
  done
  log "FAIL timeout menunggu ${BASE}/health"
  fail=$((fail + 1))
  return 1
}

stop_pid() {
  local pid="$1"
  if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
    kill "$pid" 2>/dev/null || true
    wait "$pid" 2>/dev/null || true
  fi
}

free_port() {
  if command -v fuser >/dev/null 2>&1; then
    fuser -k "${PORT}/tcp" 2>/dev/null || true
  fi
  sleep 1
}

run_common_checks() {
  local mode="$1"
  assert_http "${mode}: health" "${BASE}/health" 200 '"success":true'
  assert_http "${mode}: health version" "${BASE}/health" 200 '"version"'
  assert_http "${mode}: SPA index" "${BASE}/" 200 '<!DOCTYPE html'
  local headers
  headers="$(curl -sSI "${BASE}/health")"
  if grep -qi 'x-content-type-options' <<<"$headers"; then
    log "OK   [${mode}: x-content-type-options]"
    pass=$((pass + 1))
  else
    log "FAIL [${mode}: x-content-type-options missing]"
    fail=$((fail + 1))
  fi
}

# ── Prasyarat build ──
if [[ ! -d "$ROOT/artifact/web" ]] || [[ ! -d "$ROOT/artifact/api" ]] || [[ ! -d "$ROOT/artifact/mod" ]]; then
  log "==> build:prod (artefak belum ada)"
  npm run build:prod
fi
npm run verify:modules

# ── DEV deploy: monorepo + artifact/web via server:start ──
log ""
log "========== UJI DEPLOY DEV (monorepo / artifact) =========="
free_port
health_ok=0

if [[ ! -f "$API_ENV" ]]; then
  cp "$ROOT/apps/api/.env.example" "$API_ENV"
fi
API_ENV_BAK="$(mktemp)"
cp "$API_ENV" "$API_ENV_BAK"
trap 'cp "$API_ENV_BAK" "$API_ENV" 2>/dev/null || true; rm -f "$API_ENV_BAK"' EXIT

grep -q '^FW_SPA_ENABLED=' "$API_ENV" && sed -i 's/^FW_SPA_ENABLED=.*/FW_SPA_ENABLED=true/' "$API_ENV" || echo 'FW_SPA_ENABLED=true' >>"$API_ENV"
grep -q '^FW_SERVER_PORT=' "$API_ENV" && sed -i "s/^FW_SERVER_PORT=.*/FW_SERVER_PORT=${PORT}/" "$API_ENV" || echo "FW_SERVER_PORT=${PORT}" >>"$API_ENV"

(
  cd "$ROOT/apps/api"
  export NODE_ENV=development
  node ../../artifact/api/index.js
) >"$LOG_DIR/dev-server.log" 2>&1 &
DEV_PID=$!

if wait_health "$DEV_PID"; then
  run_common_checks "dev"
  if curl -sf "${BASE}/api/docs" >/dev/null 2>&1; then
    log "OK   [dev: swagger /api/docs]"
    pass=$((pass + 1))
  else
    log "WARN [dev: swagger /api/docs tidak tersedia — skip]"
  fi
fi
stop_pid "$DEV_PID"

# ── PROD deploy: dist/ bundle ──
log ""
log "========== UJI DEPLOY PROD (dist/) =========="
free_port
health_ok=0

log "==> Susun dist/ (--skip-build; salin node_modules production)"
bash "$ROOT/script/build.sh" --skip-build

if [[ -f "$API_ENV" ]]; then
  cp "$API_ENV" "$DIST_ENV"
else
  cp "$ROOT/apps/api/.env.example" "$DIST_ENV"
fi

for kv in \
  "NODE_ENV=production" \
  "FW_SPA_ENABLED=true" \
  "FW_SPA_ROOT=../public" \
  "FW_APP_ROOT=.." \
  "FW_SERVER_PORT=${PORT}"; do
  key="${kv%%=*}"
  if grep -q "^${key}=" "$DIST_ENV"; then
    sed -i "s|^${key}=.*|${kv}|" "$DIST_ENV"
  else
    echo "$kv" >>"$DIST_ENV"
  fi
done

(
  cd "$ROOT/dist/server"
  node index.js
) >"$LOG_DIR/prod-server.log" 2>&1 &
PROD_PID=$!

if wait_health "$PROD_PID"; then
  run_common_checks "prod"
  prod_docs_code="$(curl -s -o /dev/null -w '%{http_code}' "${BASE}/api/docs" || echo 000)"
  if [[ "$prod_docs_code" == "404" ]] || [[ "$prod_docs_code" == "403" ]]; then
    log "OK   [prod: swagger disabled (HTTP $prod_docs_code)]"
    pass=$((pass + 1))
  else
    log "WARN [prod: swagger HTTP $prod_docs_code — expected disabled unless FW_OPENAPI_ENABLED=true]"
  fi
fi
stop_pid "$PROD_PID"

log ""
log "========== RINGKASAN =========="
log "Lulus : $pass"
log "Gagal : $fail"
log "Log dev : $LOG_DIR/dev-server.log"
log "Log prod: $LOG_DIR/prod-server.log"

if ((fail > 0)); then
  log "Uji deploy GAGAL."
  exit 1
fi

log "Semua uji deploy dev + prod lulus."
