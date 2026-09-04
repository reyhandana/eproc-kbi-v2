#!/usr/bin/env bash
# Susun artefak production ke dist/ (layout deploy aman — tanpa source).
# Dokumentasi: docs/deployment-release.md
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

DIST_DIR="${FW_DIST_DIR:-$ROOT/dist}"
SKIP_BUILD=0
INSTALL_PROD=1

usage() {
  cat <<'EOF'
Usage: script/build.sh [options]

Kumpulkan artefak deploy ke dist/ (default) — hanya output build, tanpa source:

  dist/server/              — API Fastify ter-compile (entry: node index.js)
  dist/server/package.json + node_modules/
  dist/public/              — bundle Vite (index.html + assets/)
  dist/mod/                 — handler modul Node
  dist/app/                 — disk aplikasi writable (public, backup)
  dist/log/                 — log aplikasi (writable)
  dist/database/script/     — migrasi SQL portable (012 bundle, idempoten)
  dist/script/run-pg-sql.sh — helper eksekusi migrasi (baca server/.env saat deploy)
  dist/config-examples/     — salinan .env.example

Options:
  --skip-build   Lewati npm install + build (pakai artifact/web, artifact/api, artifact/mod yang sudah ada)
  --no-npm-ci    Salin artefak saja; jangan salin/prune node_modules ke dist/server/
  -h, --help     Tampilkan bantuan ini

Env:
  FW_DIST_DIR   Target folder (default: ./dist)

Jalankan API di server:  cd dist/server && NODE_ENV=production node index.js
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --skip-build) SKIP_BUILD=1 ;;
    --no-npm-ci) INSTALL_PROD=0 ;;
    -h | --help)
      usage
      exit 0
      ;;
    *)
      echo "Argumen tidak dikenal: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
  shift
done

if ! command -v npm >/dev/null 2>&1; then
  echo "Error: npm tidak ditemukan di PATH." >&2
  exit 1
fi

install_prod_deps_to_dist() {
  echo "==> node_modules production → dist/server"
  rm -rf "$DIST_DIR/server/node_modules"

  local src_modules=""
  if [[ -d "$ROOT/apps/api/node_modules" ]] && [[ -n "$(ls -A "$ROOT/apps/api/node_modules" 2>/dev/null)" ]]; then
    src_modules="$ROOT/apps/api/node_modules"
  elif [[ -d "$ROOT/node_modules" ]] && [[ -n "$(ls -A "$ROOT/node_modules" 2>/dev/null)" ]]; then
    # npm workspaces: dependensi API di-hoist ke root — salin + prune (~30s lebih cepat vs npm install ulang)
    src_modules="$ROOT/node_modules"
  fi

  if [[ -n "$src_modules" ]]; then
    echo "    salin ${src_modules#$ROOT/} + npm prune --omit=dev"
    cp -a "$src_modules" "$DIST_DIR/server/node_modules"
    (cd "$DIST_DIR/server" && npm prune --omit=dev --no-audit --no-fund 2>/dev/null || true)
    return
  fi

  echo "    npm install --omit=dev (package.json API saja)"
  rm -f "$DIST_DIR/server/package-lock.json"
  (cd "$DIST_DIR/server" && npm install --omit=dev --no-audit --no-fund)
}

# Hapus semua source map dari artefak deploy (public/server/mod).
strip_source_maps_from_dist() {
  local removed=0
  while IFS= read -r -d '' f; do
    rm -f "$f"
    removed=$((removed + 1))
  done < <(find "$DIST_DIR/public" "$DIST_DIR/server" "$DIST_DIR/mod" -type f -name '*.map' -print0 2>/dev/null)
  echo "==> Hapus source map (*.map): ${removed} file"
  if find "$DIST_DIR/public" -type f -name '*.map' 2>/dev/null | grep -q .; then
    echo "Error: masih ada *.map di dist/public — build production tidak aman." >&2
    exit 1
  fi
}

# Pastikan bundle JS tidak memuat path source modul Vue (scanner / Katana).
verify_no_mod_vue_paths_in_public() {
  local public_root="${1:-$DIST_DIR/public}"
  if [[ ! -d "$public_root" ]]; then
    echo "Error: folder public tidak ada: $public_root" >&2
    exit 1
  fi
  if grep -R --include='*.js' -E '(\\.\\./)+mod/[^\"'\'' ]+\\.vue' "$public_root" 2>/dev/null | grep -q .; then
    echo "Error: masih ada path ../mod/*.vue di $public_root — cek plugin obfuscate module paths." >&2
    grep -R --include='*.js' -E '(\\.\\./)+mod/[^\"'\'' ]+\\.vue' "$public_root" 2>/dev/null | head -10
    exit 1
  fi
  echo "==> Verifikasi bundle: tanpa path ../mod/*.vue di ${public_root}"
}

# Symlink server/node_modules → mod/node_modules agar ESM resolve npm dari handler mod/.
link_mod_node_modules() {
  if [[ ! -d "$DIST_DIR/server/node_modules" ]]; then
    echo "Error: dist/server/node_modules belum ada — jalankan install_prod_deps_to_dist dulu." >&2
    exit 1
  fi
  rm -f "$DIST_DIR/mod/node_modules"
  ln -sfn ../server/node_modules "$DIST_DIR/mod/node_modules"
  echo "==> Symlink mod/node_modules → ../server/node_modules"
}

if [[ "$SKIP_BUILD" -eq 0 ]]; then
  echo "==> Build production (web + API + modul)"
  npm install
  npm run build
  verify_no_mod_vue_paths_in_public "$ROOT/artifact/web"
  npm run server:build
  npm run verify:modules
else
  echo "==> --skip-build: lewati npm install / build"
  if [[ ! -d "$ROOT/artifact/web" ]] || [[ ! -d "$ROOT/artifact/api" ]] || [[ ! -d "$ROOT/artifact/mod" ]]; then
    echo "Error: artefak build belum ada. Jalankan tanpa --skip-build atau npm run build:prod dulu." >&2
    exit 1
  fi
  npm run verify:modules
fi

echo "==> Susun folder deploy: ${DIST_DIR}"
rm -rf "$DIST_DIR"
mkdir -p "$DIST_DIR/server" "$DIST_DIR/public" "$DIST_DIR/mod" \
  "$DIST_DIR/app/public/photo" "$DIST_DIR/app/public/avatars" \
  "$DIST_DIR/app/backup" "$DIST_DIR/log" "$DIST_DIR/config-examples" \
  "$DIST_DIR/database/script" "$DIST_DIR/script"

cp -a "$ROOT/artifact/web/." "$DIST_DIR/public/"
cp -a "$ROOT/artifact/api/." "$DIST_DIR/server/"
cp -a "$ROOT/apps/api/package.json" "$DIST_DIR/server/"
if [[ -f "$ROOT/package-lock.json" ]] && [[ -d "$ROOT/apps/api/node_modules" ]]; then
  cp -a "$ROOT/package-lock.json" "$DIST_DIR/server/"
fi
cp -a "$ROOT/artifact/mod/." "$DIST_DIR/mod/"

cp "$ROOT/apps/api/.env.example" "$DIST_DIR/config-examples/server.env.example"
cp "$ROOT/.env.example" "$DIST_DIR/config-examples/root.env.example"

# Skrip SQL manual untuk patch pasca-deploy (idempoten; baca DB_* dari server/.env)
mkdir -p "$DIST_DIR/database/script"
cp "$ROOT"/docs/database/script/00{1,2,3,4,5,6,7}_*.sql "$DIST_DIR/database/script/"
cp "$ROOT/docs/database/script/README.md" "$DIST_DIR/database/script/"
cp "$ROOT/script/run-pg-sql.sh" "$DIST_DIR/script/"
chmod +x "$DIST_DIR/script/run-pg-sql.sh"

cat >"$DIST_DIR/README-deploy.txt" <<'EOF'
FW-Integra — folder dist/ (artefak deploy, tanpa source)

1. Salin server/.env (production) — contoh: config-examples/server.env.example
2. Pastikan app/ dan log/ writable (upload avatar, logo, backup)
3. FW_APP_ROOT=..  FW_SPA_ROOT=../public  (relatif cwd server/) — default env sudah mendeteksi layout ini
4. Jalankan: cd server && NODE_ENV=production node index.js
   (atau PM2/systemd — lihat docs/deployment-release.md)
5. Nginx: Option A (proxy all) atau Option B (static public/ + API) — docs/config/nginx.conf di repo sumber
EOF

if [[ "$INSTALL_PROD" -eq 1 ]]; then
  install_prod_deps_to_dist
  link_mod_node_modules
else
  echo "==> --no-npm-ci: lewati salin node_modules production"
fi

strip_source_maps_from_dist
verify_no_mod_vue_paths_in_public "$DIST_DIR/public"

echo ""
echo "Selesai. Artefak deploy siap di: ${DIST_DIR}"
echo "Ukuran:"
du -sh "$DIST_DIR" 2>/dev/null || true
echo ""
echo "Deploy ke server (contoh): rsync -a --delete dist/ user@host:/var/www/fw-app/"
echo "Dokumentasi lengkap: docs/deployment-release.md"
