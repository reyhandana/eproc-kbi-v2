import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Marker path handler modul ter-compile (`artifact/mod/…`). */
const MOD_DIST_MARKER = '/artifact/mod';

/** Resolve `FW_APP_ROOT` — absolut atau relatif ke `process.cwd()`. */
function resolveAppRootFromEnv(): string | null {
    const raw = process.env.FW_APP_ROOT?.trim();
    if (raw === undefined || raw === '') {
        return null;
    }
    if (raw.startsWith('/') || /^[A-Za-z]:/.test(raw)) {
        return resolve(raw);
    }

    return resolve(process.cwd(), raw);
}

/**
 * Dari `apps/mod/_shared` atau `artifact/mod/_shared` → akar aplikasi.
 * Override: `FW_APP_ROOT` (deploy: `..` relatif cwd `dist/server/`).
 */
export function getRepoRootFromHere(): string {
    const fromEnv = resolveAppRootFromEnv();
    if (fromEnv !== null) {
        return fromEnv;
    }

    const here = dirname(fileURLToPath(import.meta.url));
    const norm = here.replace(/\\/g, '/');
    const idx = norm.indexOf(MOD_DIST_MARKER);
    if (idx >= 0) {
        return resolve(norm.slice(0, idx));
    }

    // Bundel deploy: handler modul di `dist/mod/_shared` → akar = `dist/` (ada `server/index.js`), sama dengan akar yang dipakai API.
    const bundleRoot = resolve(here, '..', '..');
    if (existsSync(join(bundleRoot, 'server', 'index.js'))) {
        return bundleRoot;
    }

    return join(here, '..', '..', '..');
}
