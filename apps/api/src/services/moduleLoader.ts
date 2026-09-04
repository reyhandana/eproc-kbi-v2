import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
    resolveModulesDistRoot,
    resolveModulesSourceRoot,
    resolveRepoRoot as resolveRepoRootFrom,
} from '../config/paths.js';
import type { FwNodeModule } from '../types/fwNodeModule.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

/** Re-export untuk modul lain yang butuh akar repo. */
export function resolveRepoRoot(): string {
    return resolveRepoRootFrom(__dirname);
}

/**
 * `module_id` aman untuk path (kebab-case, selaras folder `apps/mod/{module_id}/`).
 */
export function isSafeFwModuleId(moduleId: string): boolean {
    return /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(moduleId);
}

/**
 * Muat handler modul Node dari `apps/mod/` (compile → `artifact/mod/`).
 */
export async function loadFwNodeModule(moduleId: string): Promise<FwNodeModule | null> {
    if (!isSafeFwModuleId(moduleId)) {
        return null;
    }

    const repoRoot = resolveRepoRootFrom(__dirname);
    const fileBase = moduleId;
    const modulesSource = resolveModulesSourceRoot(repoRoot);
    const modulesDist = resolveModulesDistRoot(repoRoot);
    const distJs = join(modulesDist, moduleId, `${fileBase}.js`);
    const srcTs = join(modulesSource, moduleId, `${fileBase}.ts`);

    const runningCompiledServer =
        __dirname.replace(/\\/g, '/').includes('/artifact/api/') ||
        __dirname.replace(/\\/g, '/').includes('/dist/server/') ||
        __dirname.replace(/\\/g, '/').includes('/server/services');
    const preferSource =
        !runningCompiledServer && process.env.NODE_ENV !== 'production' && process.env.NODE_ENV !== 'prod';

    const candidates: string[] = [];
    if (preferSource && existsSync(srcTs)) {
        candidates.push(srcTs);
    }
    if (existsSync(distJs)) {
        candidates.push(distJs);
    }
    if (!preferSource && existsSync(srcTs)) {
        candidates.push(srcTs);
    }

    let lastError: unknown;
    for (const filePath of candidates) {
        try {
            const mod = await import(pathToFileURL(filePath).href);
            const def = mod.default as unknown;
            if (def !== null && typeof def === 'object' && typeof (def as FwNodeModule).handle === 'function') {
                return def as FwNodeModule;
            }
        } catch (err) {
            lastError = err;
        }
    }

    if (lastError !== undefined) {
        const msg = lastError instanceof Error ? lastError.message : String(lastError);
        console.error(`[fw-integra-server] gagal muat handler ${moduleId}: ${msg}`);
    }

    return null;
}
