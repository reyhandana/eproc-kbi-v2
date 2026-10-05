import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { Knex } from 'knex';
import { resolveModulesSourceRoot, resolveModulesDistRoot, resolveRepoRoot } from '../config/paths.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

/** Kontrak registrasi vendor mandiri dari mod/_shared (dimuat dinamis). */
type VendorRegistrationModule = {
    vendorSelfRegister: (
        knex: Knex,
        params: { tenantId: string; hashPassword: (plain: string) => Promise<string>; payload: Record<string, unknown>; allowResend?: boolean },
    ) => Promise<{ email: string; password: string; vendor_id: string; vendor_nama: string; resent: boolean }>;
};

let cachedModule: VendorRegistrationModule | null = null;

/** Muat eprocVendorService dari artifact atau sumber mod — selaras eprocPublicApprovalBridge. */
async function loadModule(): Promise<VendorRegistrationModule> {
    if (cachedModule !== null) {
        return cachedModule;
    }
    const repoRoot = resolveRepoRoot(__dirname);
    const modulesSource = resolveModulesSourceRoot(repoRoot);
    const modulesDist = resolveModulesDistRoot(repoRoot);
    const distJs = join(modulesDist, '_shared', 'eprocVendorService.js');
    const srcTs = join(modulesSource, '_shared', 'eprocVendorService.ts');
    const norm = __dirname.replace(/\\/g, '/');
    const runningCompiledServer = norm.includes('/artifact/api/') || norm.includes('/dist/server/');
    const preferSource = !runningCompiledServer && process.env.NODE_ENV !== 'production' && process.env.NODE_ENV !== 'prod';

    const candidates: string[] = [];
    if (preferSource && existsSync(srcTs)) candidates.push(srcTs);
    if (existsSync(distJs)) candidates.push(distJs);
    if (!preferSource && existsSync(srcTs)) candidates.push(srcTs);

    let lastError: unknown;
    for (const filePath of candidates) {
        try {
            const mod = (await import(pathToFileURL(filePath).href)) as VendorRegistrationModule;
            if (typeof mod.vendorSelfRegister === 'function') {
                cachedModule = mod;
                return mod;
            }
        } catch (err) {
            lastError = err;
        }
    }
    const msg = lastError instanceof Error ? lastError.message : String(lastError ?? 'modul tidak ditemukan');
    throw new Error(`ERR_RUNTIME_500: gagal memuat eprocVendorService — ${msg}`);
}

/** Bridge registrasi vendor mandiri ke layanan domain. */
export async function bridgeVendorSelfRegister(
    knex: Knex,
    params: Parameters<VendorRegistrationModule['vendorSelfRegister']>[1],
): Promise<Awaited<ReturnType<VendorRegistrationModule['vendorSelfRegister']>>> {
    return (await loadModule()).vendorSelfRegister(knex, params);
}
