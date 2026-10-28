import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Knex } from 'knex';
import { createReadStream } from 'node:fs';
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import type { AppEnv } from '../config/env.js';
import { sendFwSuccess } from '../framework/fwReply.js';
import { resolveRepoRoot } from '../services/moduleLoader.js';
import { sharedModuleCandidates } from '../config/paths.js';

function getReqId(req: FastifyRequest): string | null {
    const body = req.body as { _r?: string } | undefined;
    if (body && typeof body._r === 'string' && body._r.trim() !== '') {
        return body._r.trim();
    }
    const header = req.headers['x-req-id'];
    if (typeof header === 'string' && header.trim() !== '') {
        return header.trim();
    }
    return null;
}

type BrandingSlot = 'app' | 'app-short' | 'login' | 'favicon' | 'login-bg';

type BrandingModule = {
    brandLogoFileExists: (slot: BrandingSlot, relPath?: string) => boolean;
    getLogoAbsolutePath: (slot: BrandingSlot, relPath?: string) => string;
    mimeFromBrandingPath: (relPath: string) => string;
    loadBrandingPaths: (knex: Knex) => Promise<Record<BrandingSlot, string>>;
    buildBrandingBootPayload: (
        values: Record<string, string | null | undefined>,
    ) => Record<string, string>;
    loadAppearanceValuesByKey: (knex: Knex) => Promise<Record<string, string>>;
};

/** Muat helper branding dari modul _shared (build atau sumber TS). */
async function loadBrandingModule(): Promise<BrandingModule> {
    const root = resolveRepoRoot();
    const brandingCandidates = sharedModuleCandidates(root, 'fwBrandingService');
    const appearanceCandidates = sharedModuleCandidates(root, 'fwAppearanceConfig');

    let brandingPart: Partial<BrandingModule> = {};
    let appearancePart: Partial<BrandingModule> = {};

    for (const filePath of brandingCandidates) {
        if (!existsSync(filePath)) {
            continue;
        }
        try {
            brandingPart = { ...brandingPart, ...(await import(pathToFileURL(filePath).href)) };
            break;
        } catch {
            /* coba path berikutnya */
        }
    }

    for (const filePath of appearanceCandidates) {
        if (!existsSync(filePath)) {
            continue;
        }
        try {
            appearancePart = { ...appearancePart, ...(await import(pathToFileURL(filePath).href)) };
            break;
        } catch {
            /* coba path berikutnya */
        }
    }

    const merged = { ...appearancePart, ...brandingPart } as BrandingModule;
    if (
        typeof merged.brandLogoFileExists !== 'function' ||
        typeof merged.getLogoAbsolutePath !== 'function' ||
        typeof merged.buildBrandingBootPayload !== 'function' ||
        typeof merged.loadAppearanceValuesByKey !== 'function' ||
        typeof merged.loadBrandingPaths !== 'function' ||
        typeof merged.mimeFromBrandingPath !== 'function'
    ) {
        throw new Error('Modul branding tidak ditemukan — jalankan npm run build --prefix server');
    }

    return merged;
}

type LoginMediaModule = {
    listLoginMedia: () => Promise<Array<{ name: string; path: string; type: string }>>;
};

/** Muat helper media latar login. */
async function loadLoginMediaModule(): Promise<LoginMediaModule | null> {
    const root = resolveRepoRoot();
    for (const filePath of sharedModuleCandidates(root, 'fwLoginMediaService')) {
        if (!existsSync(filePath)) continue;
        try {
            const mod = (await import(pathToFileURL(filePath).href)) as LoginMediaModule;
            if (typeof mod.listLoginMedia === 'function') {
                return mod;
            }
        } catch {
            /* coba path berikutnya */
        }
    }
    return null;
}

/** Stream aset branding publik bila ada di disk. */
type EnsureDefaultFaviconFn = (
    knex: Knex,
    userId: string,
) => Promise<string | null>;

/** Muat helper seed favicon bawaan (opsional, dari fwBrandingService). */
async function loadEnsureDefaultFavicon(): Promise<EnsureDefaultFaviconFn | null> {
    const root = resolveRepoRoot();
    for (const filePath of sharedModuleCandidates(root, 'fwBrandingService')) {
        if (!existsSync(filePath)) continue;
        try {
            const mod = (await import(pathToFileURL(filePath).href)) as {
                ensureDefaultFavicon?: EnsureDefaultFaviconFn;
                FW_BRANDING_BOOTSTRAP_USER_ID?: string;
            };
            if (typeof mod.ensureDefaultFavicon === 'function') {
                return mod.ensureDefaultFavicon;
            }
        } catch {
            /* coba path berikutnya */
        }
    }
    return null;
}

async function sendBrandingAsset(
    reply: import('fastify').FastifyReply,
    branding: BrandingModule,
    knex: Knex,
    slot: BrandingSlot,
): Promise<void> {
    if (slot === 'favicon') {
        const ensure = await loadEnsureDefaultFavicon();
        if (ensure) {
            await ensure(knex, 'bootstrap'); // FW_BRANDING_BOOTSTRAP_USER_ID
        }
    }
    const paths = await branding.loadBrandingPaths(knex);
    const rel = String(paths[slot] ?? '').trim();
    if (!rel || !branding.brandLogoFileExists(slot, rel)) {
        await reply.code(404).send('Not Found');
        return;
    }
    const abs = branding.getLogoAbsolutePath(slot, rel);
    reply.header('Cache-Control', 'public, max-age=300');
    reply.type(branding.mimeFromBrandingPath(rel));
    return reply.send(createReadStream(abs));
}

/** Route publik branding (tanpa JWT) — untuk halaman login & img src. */
export async function registerFwBrandingRoutes(
    app: FastifyInstance,
    knex: Knex,
    env: AppEnv,
): Promise<void> {
    app.get('/auth/branding', async (req, reply) => {
        const reqId = getReqId(req);
        try {
            const branding = await loadBrandingModule();
            const ensure = await loadEnsureDefaultFavicon();
            if (ensure) {
                await ensure(knex, 'bootstrap');
            }
            const values = await branding.loadAppearanceValuesByKey(knex);
            sendFwSuccess(reply, env.fw, branding.buildBrandingBootPayload(values), reqId);
        } catch {
            sendFwSuccess(
                reply,
                env.fw,
                {
                    logo_app: '',
                    logo_app_short: '',
                    logo_login: '',
                    logo_app_width: '40px',
                    logo_app_height: '40px',
                    logo_app_short_width: '36px',
                    logo_app_short_height: '36px',
                    logo_login_width: '40px',
                    logo_login_height: '40px',
                    logo_app_display: 'logo-text',
                    logo_login_display: 'logo-text',
                    app_display_name: '',
                    favicon: '',
                    login_bg: '',
                    login_accent: '#8a7ef0',
                    login_panel_bg: '#ffffff',
                    login_tagline: '',
                    login_support_title: 'Tim Dukungan',
                    login_support_text: 'Ada kendala akses? Hubungi administrator sistem.',
                    login_footer_url: 'https://www.integra.id',
                    login_footer_label: 'integra.id',
                    font_family: "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif",
                },
                reqId,
            );
        }
    });

    /** Daftar media latar login (publik) untuk slideshow halaman masuk. */
    app.get('/auth/login-media', async (req, reply) => {
        const reqId = getReqId(req);
        try {
            const mediaMod = await loadLoginMediaModule();
            const items = mediaMod ? await mediaMod.listLoginMedia() : [];
            sendFwSuccess(reply, env.fw, { items }, reqId);
        } catch {
            sendFwSuccess(reply, env.fw, { items: [] }, reqId);
        }
    });

    app.get('/branding/logo/:slot', async (req, reply) => {
        const slot = String((req.params as { slot?: string }).slot ?? '').toLowerCase();
        if (slot !== 'app' && slot !== 'app-short' && slot !== 'login') {
            await reply.code(404).send('Not Found');
            return;
        }
        try {
            const branding = await loadBrandingModule();
            await sendBrandingAsset(reply, branding, knex, slot);
        } catch {
            await reply.code(404).send('Not Found');
        }
    });

    app.get('/branding/favicon', async (_req, reply) => {
        try {
            const branding = await loadBrandingModule();
            await sendBrandingAsset(reply, branding, knex, 'favicon');
        } catch {
            await reply.code(404).send('Not Found');
        }
    });

    app.get('/branding/login-bg', async (_req, reply) => {
        try {
            const branding = await loadBrandingModule();
            await sendBrandingAsset(reply, branding, knex, 'login-bg');
        } catch {
            await reply.code(404).send('Not Found');
        }
    });
}
