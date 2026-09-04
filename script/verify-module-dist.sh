#!/usr/bin/env bash
# Verifikasi hasil npm run server:build — gagal deploy bila handler penting belum ada.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIST="$ROOT/artifact/mod"

REQUIRED=(
  dashboard
  konfigurasi-tampilan
  fw-berita
  fw-inbox-message
)

SHARED_REQUIRED=(
  _shared/fwAccentAppearance.js
  _shared/fwFormAppearance.js
  _shared/fwHtmlSanitize.js
)

if [[ ! -d "$DIST" ]]; then
  echo "ERROR: $DIST tidak ditemukan. Jalankan: npm run server:build" >&2
  exit 1
fi

missing=()
for id in "${REQUIRED[@]}"; do
  if [[ ! -f "$DIST/$id/$id.js" ]]; then
    missing+=("$id")
  fi
done

for rel in "${SHARED_REQUIRED[@]}"; do
  if [[ ! -f "$DIST/$rel" ]]; then
    missing+=("$rel")
  fi
done

if ((${#missing[@]} > 0)); then
  echo "ERROR: artefak modul belum lengkap: ${missing[*]}" >&2
  echo "Jalankan dari $ROOT: npm run server:build" >&2
  exit 1
fi

count="$(find "$DIST" -mindepth 1 -maxdepth 1 -type d ! -name '_shared' | wc -l | tr -d ' ')"
echo "OK: $count modul di artifact/mod (termasuk ${REQUIRED[*]})"

if [[ -f "$ROOT/artifact/api/services/moduleLoader.js" ]]; then
  echo "==> Smoke test import handler (artifact/api context)"
  (
    cd "$ROOT/apps/api"
    node --input-type=module -e "
      import { loadFwNodeModule } from '../../artifact/api/services/moduleLoader.js';
      for (const id of ['dashboard', 'konfigurasi-tampilan']) {
        const h = await loadFwNodeModule(id);
        if (!h) { console.error('ERROR: loadFwNodeModule(' + id + ') gagal'); process.exit(1); }
        console.log('OK: loadFwNodeModule(' + id + ')');
      }
    "
  )
fi

# Smoke import dari konteks mod/ (simulasi production) — butuh symlink node_modules.
MOD_NM="$DIST/node_modules"
NM_CANDIDATES=(
  "$ROOT/apps/api/node_modules"
  "$ROOT/node_modules"
)
NM_SRC=""
for cand in "${NM_CANDIDATES[@]}"; do
  if [[ -d "$cand/sanitize-html" ]]; then
    NM_SRC="$(realpath "$cand")"
    break
  fi
done

if [[ ! -e "$MOD_NM" ]] && [[ -n "$NM_SRC" ]]; then
  ln -sfn "$NM_SRC" "$MOD_NM"
  trap 'rm -f "$MOD_NM"' EXIT
fi

if [[ -e "$MOD_NM" ]]; then
  echo "==> Smoke test import handler (mod/ context — fw-berita + sanitize-html)"
  (
    cd "$DIST"
    node --input-type=module -e "
      const h = await import('./fw-berita/fw-berita.js');
      if (!h?.default?.handle && !h?.handle) {
        console.error('ERROR: import fw-berita dari mod/ gagal');
        process.exit(1);
      }
      console.log('OK: import fw-berita dari mod/');
    "
  )
else
  echo "WARN: lewati smoke mod/ — node_modules tidak tersedia (build.sh akan buat symlink di dist)"
fi
