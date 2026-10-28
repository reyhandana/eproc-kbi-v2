import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';
import { mkdir } from 'node:fs/promises';
import type { AppEnv } from './config/env.js';
import { buildFastifyGenReqId, buildFastifyLoggerOptions } from './config/fastifyLogger.js';
import { buildCorsOriginDelegate } from './utils/corsOrigin.js';
import { ensureJwtRevokedTable } from './auth/jwt.js';
import { ensureRefreshTokenTable } from './auth/refreshToken.js';
import { getKnex } from './db/knex.js';
import { registerFwAuthRoutes } from './routes/fwAuth.js';
import { registerFwBrandingRoutes } from './routes/fwBranding.js';
import { registerFwBootRoutes } from './routes/fwBoot.js';
import { registerDevFileExplorerPreviewRoutes } from './routes/devFileExplorerPreview.js';
import { registerFwModuleRoutes } from './routes/fwModule.js';
import { registerHealthRoutes } from './routes/health.js';
import { registerRealtimeRoutes } from './routes/realtime.js';
import { registerPublicApprovalRoutes } from './routes/publicApproval.js';
import { registerPublicModuleRoutes } from './routes/publicModule.js';
import { registerVendorRegistrationRoutes } from './routes/vendorRegistration.js';
import { registerSpaRoutes } from './routes/spa.js';
import { registerOpenApiPlugins } from './plugins/registerOpenApi.js';
import {
    registerApiRateLimit,
    registerSecurityHeaders,
} from './plugins/registerSecurityPlugins.js';
import { registerErrorHandlers } from './plugins/registerErrorHandlers.js';

export async function buildApp(env: AppEnv): Promise<FastifyInstance> {
    const app = Fastify({
        logger: buildFastifyLoggerOptions(env),
        genReqId: buildFastifyGenReqId(),
        trustProxy: true,
        /** Unggah berkas base64 JSON (fallback) — ~25 MB file + overhead base64. */
        bodyLimit: 35 * 1024 * 1024,
    });

    await registerSecurityHeaders(app, env);
    registerErrorHandlers(app, env);

    if (env.openApiEnabled) {
        await registerOpenApiPlugins(app, env);
    }

    await app.register(cors, {
        origin: buildCorsOriginDelegate(env.cors),
        credentials: true,
        /** Preflight: izinkan header yang dipakai Vue/axios (Bearer, sesi boot, dll.). */
        allowedHeaders: [
            'Accept',
            'Authorization',
            'Content-Type',
            'X-Requested-With',
            'X-Session-Id',
            'X-Forwarded-For',
            'X-CSRF-TOKEN',
            'X-Health-Token',
        ],
    });

    await mkdir(env.publicDiskRoot, { recursive: true });
    await app.register(fastifyStatic, {
        root: env.publicDiskRoot,
        prefix: '/storage/',
        /** CVE path traversal — listing direktori harus mati. */
        list: false,
        /** PDF/gambar bisa di-embed iframe pratinjau (bukan unduh paksa). */
        setHeaders(reply, pathName) {
            const lower = String(pathName).toLowerCase();
            if (lower.endsWith('.pdf') || lower.endsWith('.png') || lower.endsWith('.jpg') || lower.endsWith('.jpeg') || lower.endsWith('.webp')) {
                reply.header('Content-Disposition', 'inline');
            }
        },
    });

    await registerHealthRoutes(app, env);

    const knex = getKnex();
    await ensureJwtRevokedTable(knex);
    await ensureRefreshTokenTable(knex);
    const smUploadMaxBytes = Number.parseInt(process.env.FW_SM_UPLOAD_MAX_BYTES ?? '26214400', 10);

    await app.register(
        async (scope) => {
            await registerApiRateLimit(scope, env);
            await scope.register(multipart, {
                limits: {
                    fileSize: Number.isFinite(smUploadMaxBytes) && smUploadMaxBytes > 0 ? smUploadMaxBytes : 26214400,
                    files: 8,
                },
            });
            await registerDevFileExplorerPreviewRoutes(scope);
            await registerFwAuthRoutes(scope, knex, env);
            await registerFwBrandingRoutes(scope, knex, env);
            await registerFwBootRoutes(scope, knex, env);
            await registerPublicApprovalRoutes(scope, knex, env);
            await registerPublicModuleRoutes(scope, knex, env);
            await registerVendorRegistrationRoutes(scope, knex, env);
            await registerFwModuleRoutes(scope, knex, env);
            if (env.realtime.enabled) {
                await registerRealtimeRoutes(scope, knex, env);
            }
        },
        { prefix: '/api' },
    );

    await registerSpaRoutes(app, env);

    return app;
}
