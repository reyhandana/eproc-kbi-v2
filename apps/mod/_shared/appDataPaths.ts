import { existsSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { getRepoRootFromHere } from './repoRoot.js';

/** Apakah path bersifat absolut (POSIX `/` atau drive Windows). */
function isAbsoluteFsPath(p: string): boolean {
    if (p.startsWith('/')) return true;
    return /^[A-Za-z]:[\\/]/.test(p);
}

/** Layout deploy bundle: akar `dist/` memuat `server/index.js` + `app/`. */
export function isDeployBundleRoot(repoRoot: string): boolean {
    return existsSync(join(repoRoot, 'server', 'index.js'));
}

/** Join path data aplikasi (`data/app/…` monorepo · `app/…` deploy). */
export function appDataPath(repoRoot: string, ...segments: string[]): string {
    if (isDeployBundleRoot(repoRoot)) {
        return join(repoRoot, 'app', ...segments);
    }

    return join(repoRoot, 'data', 'app', ...segments);
}

/** Join path log (`data/log` monorepo · `log` deploy). */
export function appLogPath(repoRoot: string, ...segments: string[]): string {
    if (isDeployBundleRoot(repoRoot)) {
        return join(repoRoot, 'log', ...segments);
    }

    return join(repoRoot, 'data', 'log', ...segments);
}

/** Root disk publik writable (override `FW_PUBLIC_DISK_ROOT`). */
export function resolvePublicDiskRoot(): string {
    const raw = (process.env.FW_PUBLIC_DISK_ROOT ?? '').trim();
    const repoRoot = getRepoRootFromHere();
    let diskPath = raw !== '' ? raw : appDataPath(repoRoot, 'public');
    if (!isAbsoluteFsPath(diskPath)) {
        diskPath = join(repoRoot, diskPath);
    }
    try {
        return realpathSync(diskPath);
    } catch {
        return diskPath;
    }
}

/** Path relatif default folder backup DB (label UI bila env kosong). */
export function defaultBackupStorageRel(): string {
    const repoRoot = getRepoRootFromHere();
    return isDeployBundleRoot(repoRoot) ? 'app/backup' : 'data/app/backup';
}

/** Path absolut folder backup DB. */
export function resolveBackupStoragePath(): string {
    const raw = (process.env.FW_BACKUP_STORAGE_PATH ?? '').trim();
    const repoRoot = getRepoRootFromHere();
    if (raw !== '') {
        return isAbsoluteFsPath(raw) || /^[A-Za-z]:/.test(raw) ? raw : join(repoRoot, raw);
    }

    return appDataPath(repoRoot, 'backup');
}
