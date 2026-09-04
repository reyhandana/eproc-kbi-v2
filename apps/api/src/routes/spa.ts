import fastifyStatic from '@fastify/static';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import path from 'node:path';
import { createReadStream } from 'node:fs';
import { access } from 'node:fs/promises';
import type { AppEnv } from '../config/env.js';
import { sendError } from '../framework/apiResponse.js';
import { buildSpaIndexHtml, readManifest } from '../spa/spaIndexHtml.js';

async function fileExists(p: string): Promise<boolean> {
    try {
        await access(p);

        return true;
    } catch {
        return false;
    }
}

/** Path URL aset SPA (setelah strip prefix Nginx) — selaras `VITE_BASE_URL` + folder `assets/` di output Vite. */
function spaAssetsUrlPrefix(spaBase: string): string {
    const base = spaBase.replace(/\/+$/, '');
    return base === '' ? '/assets/' : `${base}/assets/`;
}

/**
 * Tolak akses HTTP ke manifest / folder `.vite` — hanya dibaca server-side saat startup.
 */
export function isSpaBlockedPublicPath(urlPath: string, spaBase: string): boolean {
    const base = spaBase.replace(/\/+$/, '');

    if (urlPath.endsWith('.map')) {
        return true;
    }

    /** Production SPA tidak menyajikan source `.vue` — cegah scanner mendapat 200 + index.html. */
    if (urlPath.endsWith('.vue')) {
        return true;
    }

    if (urlPath === '/manifest.json' || (base !== '' && urlPath === `${base}/manifest.json`)) {
        return true;
    }

    if (urlPath === '/.vite' || urlPath.startsWith('/.vite/')) {
        return true;
    }

    if (base !== '' && (urlPath === `${base}/.vite` || urlPath.startsWith(`${base}/.vite/`))) {
        return true;
    }

    return false;
}

/**
 * Penyajian bundle Vite (`build/`) + fallback HTML untuk Vue Router (mis. `/login`).
 */
export async function registerSpaRoutes(app: FastifyInstance, env: AppEnv): Promise<void> {
    if (!env.spaEnabled) {
        return;
    }

    const spaBuildRoot = env.spaPublicRoot;
    const manifestVite7 = path.join(spaBuildRoot, '.vite', 'manifest.json');
    const manifestLegacy = path.join(spaBuildRoot, 'manifest.json');
    const manifestPresent = (await fileExists(manifestVite7)) || (await fileExists(manifestLegacy));

    if (!manifestPresent) {
        app.log.warn(
            { manifestVite7, manifestLegacy },
            '[spa] FW_SPA_ENABLED=true tetapi manifest Vite tidak ada — jalankan `npm run build` di root proyek. Route SPA tidak didaftarkan.',
        );

        return;
    }

    let indexHtml: string;
    try {
        const manifest = readManifest(spaBuildRoot);
        indexHtml = buildSpaIndexHtml(manifest, env.fw.appName, env.spaBase);
    } catch (e) {
        app.log.error(e, '[spa] gagal membaca manifest / membangun HTML');

        return;
    }

    const assetsDir = path.join(spaBuildRoot, 'assets');
    const assetsPrefix = spaAssetsUrlPrefix(env.spaBase);
    await app.register(fastifyStatic, {
        root: assetsDir,
        prefix: assetsPrefix,
        decorateReply: false,
        /** Cegah serve source map meski file *.map ter-copy ke folder assets. */
        allowedPath: (pathName) => !pathName.endsWith('.map'),
    });

    /** Berkas statis di akar `build/` (favicon, robots, CSS dokumen, …). */
    const rootStaticFiles = ['favicon.ico', 'robots.txt', 'fw-doc-tokens.css', 'landingpage.html'];
    for (const fileName of rootStaticFiles) {
        const abs = path.join(spaBuildRoot, fileName);
        if (!(await fileExists(abs))) {
            continue;
        }
        const urlBase = env.spaBase.replace(/\/+$/, '');
        const routePath = urlBase === '' ? `/${fileName}` : `${urlBase}/${fileName}`;
        app.get(routePath, async (_req: FastifyRequest, reply: FastifyReply) => {
            return reply.send(createReadStream(abs));
        });
    }

    app.setNotFoundHandler(async (request: FastifyRequest, reply: FastifyReply) => {
        const urlPath = (request.url ?? '').split('?')[0] ?? '';

        if (urlPath.startsWith('/api')) {
            sendError(reply, 'ERR_MODULE_404', 'Not found', 'Route tidak ditemukan', null);

            return;
        }

        if (urlPath.startsWith('/storage/') || urlPath.startsWith(assetsPrefix)) {
            await reply.code(404).send('Not Found');

            return;
        }

        if (isSpaBlockedPublicPath(urlPath, env.spaBase)) {
            await reply.code(404).send('Not Found');

            return;
        }

        if (request.method === 'GET') {
            await reply.type('text/html; charset=utf-8').send(indexHtml);

            return;
        }

        await reply.code(404).send('Not Found');
    });
}
