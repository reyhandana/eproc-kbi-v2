import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { Knex } from 'knex';
import { resolveModulesSourceRoot, resolveModulesDistRoot, resolveRepoRoot } from '../config/paths.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

/** Kontrak fungsi approval publik dari mod/_shared (dimuat dinamis). */
type EprocPublicApprovalModule = {
    getPublicApprovalInfo: (knex: Knex, token: string) => Promise<Record<string, unknown>>;
    verifyPublicOtpAndDecide: (
        knex: Knex,
        params: {
            token: string;
            otp: string;
            decision: 'approve' | 'reject' | 'kembali';
            catatan?: string | null;
            actorLabel?: string | null;
        },
    ) => Promise<void>;
};

let cachedModule: EprocPublicApprovalModule | null = null;

/** Muat eprocApproval.js/ts dari artifact atau sumber mod — selaras moduleLoader. */
async function loadEprocPublicApprovalModule(): Promise<EprocPublicApprovalModule> {
    if (cachedModule !== null) {
        return cachedModule;
    }

    const repoRoot = resolveRepoRoot(__dirname);
    const modulesSource = resolveModulesSourceRoot(repoRoot);
    const modulesDist = resolveModulesDistRoot(repoRoot);
    const fileBase = 'eprocApproval';
    const distJs = join(modulesDist, '_shared', `${fileBase}.js`);
    const srcTs = join(modulesSource, '_shared', `${fileBase}.ts`);

    const runningCompiledServer =
        __dirname.replace(/\\/g, '/').includes('/artifact/api/') ||
        __dirname.replace(/\\/g, '/').includes('/dist/server/');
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
            const mod = (await import(pathToFileURL(filePath).href)) as EprocPublicApprovalModule;
            if (
                typeof mod.getPublicApprovalInfo === 'function' &&
                typeof mod.verifyPublicOtpAndDecide === 'function'
            ) {
                cachedModule = mod;
                return mod;
            }
        } catch (err) {
            lastError = err;
        }
    }

    const msg = lastError instanceof Error ? lastError.message : String(lastError ?? 'modul tidak ditemukan');
    throw new Error(`ERR_RUNTIME_500: gagal memuat eprocApproval — ${msg}`);
}

/** Bridge GET info tautan publik. */
export async function bridgeGetPublicApprovalInfo(
    knex: Knex,
    token: string,
): Promise<Record<string, unknown>> {
    const mod = await loadEprocPublicApprovalModule();
    return mod.getPublicApprovalInfo(knex, token);
}

/** Bridge POST decide via OTP publik. */
export async function bridgeVerifyPublicOtpAndDecide(
    knex: Knex,
    params: {
        token: string;
        otp: string;
        decision: 'approve' | 'reject' | 'kembali';
        catatan?: string | null;
        actorLabel?: string | null;
    },
): Promise<void> {
    const mod = await loadEprocPublicApprovalModule();
    await mod.verifyPublicOtpAndDecide(knex, params);
}
