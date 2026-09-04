import { existsSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';

/** Marker path handler modul ter-compile (`artifact/mod/…`). */
const MOD_DIST_MARKER = '/artifact/mod';

/** Resolve `FW_APP_ROOT` — absolut atau relatif ke `process.cwd()`. */
export function resolveAppRootFromEnv(): string | null {
    const raw = process.env.FW_APP_ROOT?.trim();
    if (raw === undefined || raw === '') {
        return null;
    }
    if (isAbsolute(raw) || /^[A-Za-z]:/.test(raw)) {
        return resolve(raw);
    }

    return resolve(process.cwd(), raw);
}

/**
 * Akar monorepo / deploy bundle (`dist/`).
 * `anchorDir` = folder pemanggil (mis. `…/artifact/api/services` atau `…/artifact/mod/_shared`).
 */
export function resolveRepoRoot(anchorDir: string): string {
    const fromEnv = resolveAppRootFromEnv();
    if (fromEnv !== null) {
        return fromEnv;
    }

    const norm = anchorDir.replace(/\\/g, '/');
    const markerIdx = norm.indexOf(MOD_DIST_MARKER);
    if (markerIdx >= 0) {
        return resolve(norm.slice(0, markerIdx));
    }

    if (norm.includes('/apps/mod/')) {
        return join(anchorDir, '..', '..', '..');
    }

    if (norm.includes('/artifact/api/')) {
        return join(anchorDir, '..', '..', '..');
    }

    if (norm.includes('/apps/api/')) {
        return join(anchorDir, '..', '..', '..', '..');
    }

    /** Deploy bundle: `dist/server/*.js` — akar = folder `dist/` (dua level di atas `dist/server/services`). */
    if (norm.includes('/dist/server/')) {
        return join(anchorDir, '..', '..');
    }

    /** Deploy bundle: `server/services` (FW_APP_ROOT=..) — akar = parent folder `server/`. */
    if (norm.includes('/server/services')) {
        return join(anchorDir, '..', '..');
    }

    return join(anchorDir, '..', '..', '..', '..');
}

/** Folder sumber modul (`apps/mod/{module_id}/`). */
export function resolveModulesSourceRoot(repoRoot: string): string {
    const raw = process.env.FW_MODULES_ROOT?.trim();
    if (raw !== undefined && raw !== '') {
        return isAbsolute(raw) ? resolve(raw) : resolve(repoRoot, raw);
    }

    return join(repoRoot, 'apps', 'mod');
}

/** Output compile handler modul (`artifact/mod/` monorepo, `mod/` di deploy `dist/`). */
export function resolveModulesDistRoot(repoRoot: string): string {
    const raw = process.env.FW_MODULES_DIST?.trim();
    if (raw !== undefined && raw !== '') {
        return isAbsolute(raw) ? resolve(raw) : resolve(repoRoot, raw);
    }

    const deployMod = join(repoRoot, 'mod');
    if (existsSync(join(deployMod, 'dashboard', 'dashboard.js'))) {
        return deployMod;
    }

    /** Legacy layout deploy (`dist/modules/`). */
    const legacyDeployMod = join(repoRoot, 'modules');
    if (existsSync(join(legacyDeployMod, 'dashboard', 'dashboard.js'))) {
        return legacyDeployMod;
    }

    return join(repoRoot, 'artifact', 'mod');
}

/** Folder SPA production (`artifact/web/` monorepo, `public/` deploy). */
export function defaultSpaPublicRoot(cwd: string): string {
    const deployPublic = resolve(cwd, '..', 'public');
    if (existsSync(join(deployPublic, 'index.html'))) {
        return deployPublic;
    }

    return resolve(cwd, '..', '..', 'artifact', 'web');
}

/** Disk publik writable (`data/app/public` monorepo, `app/public` deploy). */
export function defaultPublicDiskRoot(cwd: string): string {
    const deployDisk = resolve(cwd, '..', 'app', 'public');
    if (existsSync(deployDisk)) {
        return deployDisk;
    }

    return resolve(cwd, '..', '..', 'data', 'app', 'public');
}

/**
 * Kandidat path modul shared (`_shared/{name}.js|.ts`).
 * Dev: utamakan sumber `apps/mod` agar boot tidak tertinggal dari `artifact/` lama
 * (sama seperti preferensi source di moduleLoader). Prod: utamakan `artifact/`.
 */
export function sharedModuleCandidates(repoRoot: string, fileBase: string): string[] {
    const source = resolveModulesSourceRoot(repoRoot);
    const dist = resolveModulesDistRoot(repoRoot);
    const distPath = join(dist, '_shared', `${fileBase}.js`);
    const srcPath = join(source, '_shared', `${fileBase}.ts`);
    const preferSource =
        process.env.NODE_ENV !== 'production' && process.env.NODE_ENV !== 'prod';

    return preferSource ? [srcPath, distPath] : [distPath, srcPath];
}
