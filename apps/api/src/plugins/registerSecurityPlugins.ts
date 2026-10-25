import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import type { FastifyInstance } from 'fastify';
import type { AppEnv } from '../config/env.js';

/** Respons rate limit selaras kontrak FW-Integra (bukan HTML default). */
function buildRateLimitErrorBody() {
    return {
        success: false as const,
        message: 'Terlalu banyak permintaan. Silakan coba lagi beberapa saat.',
        error: {
            code: 'ERR_RATE_429',
            detail: '',
        },
        result: null,
        _req_id: null as string | null,
        _ts: Math.floor(Date.now() / 1000),
    };
}

/** Security headers HTTP (@fastify/helmet) — global. */
export async function registerSecurityHeaders(app: FastifyInstance, env: AppEnv): Promise<void> {
    if (!env.securityHeaders.enabled) {
        return;
    }

    const csp = env.securityHeaders.csp;
    const contentSecurityPolicy =
        csp.enabled && csp.directives !== null
            ? csp.reportOnly
                ? { reportOnly: true, directives: csp.directives }
                : { directives: csp.directives }
            : false;

    await app.register(helmet, {
        global: true,
        contentSecurityPolicy,
        crossOriginEmbedderPolicy: false,
        strictTransportSecurity: env.securityHeaders.hsts
            ? { maxAge: 31_536_000, includeSubDomains: true }
            : false,
    });
}

/**
 * Rate limiting pada scope `/api` — login & realtime override lebih ketat/khusus
 * lewat `config.rateLimit` di route (bukan allowList bypass total, lihat
 * `realtimeRouteRateLimitConfig`).
 */
export async function registerApiRateLimit(scope: FastifyInstance, env: AppEnv): Promise<void> {
    if (!env.rateLimit.enabled) {
        return;
    }

    await scope.register(rateLimit, {
        global: true,
        max: env.rateLimit.apiMax,
        timeWindow: env.rateLimit.apiWindowMs,
        hook: 'preHandler',
        addHeaders: {
            'x-ratelimit-limit': true,
            'x-ratelimit-remaining': true,
            'x-ratelimit-reset': true,
            'retry-after': true,
        },
        errorResponseBuilder: () => buildRateLimitErrorBody(),
    });
}

/** Opsi rate limit khusus route login (lebih ketat dari global API). */
export function loginRouteRateLimitConfig(
    env: AppEnv,
): { config: { rateLimit: { max: number; timeWindow: number } } } | Record<string, never> {
    if (!env.rateLimit.enabled) {
        return {};
    }
    return {
        config: {
            rateLimit: {
                max: env.rateLimit.loginMax,
                timeWindow: env.rateLimit.loginWindowMs,
            },
        },
    };
}

/** Opsi rate limit route captcha login — cegah brute-force token captcha. */
export function captchaRouteRateLimitConfig(
    env: AppEnv,
): { config: { rateLimit: { max: number; timeWindow: number } } } | Record<string, never> {
    if (!env.rateLimit.enabled) {
        return {};
    }
    return {
        config: {
            rateLimit: {
                max: env.rateLimit.captchaMax,
                timeWindow: env.rateLimit.captchaWindowMs,
            },
        },
    };
}

/** Opsi rate limit registrasi vendor mandiri — ketat (default 5 permintaan per jam per IP) agar tidak jadi jalur spam akun/email. */
export function vendorRegisterRouteRateLimitConfig(
    env: AppEnv,
): { config: { rateLimit: { max: number; timeWindow: number } } } | Record<string, never> {
    if (!env.rateLimit.enabled) {
        return {};
    }
    const max = Number.parseInt(process.env.FW_VENDOR_REGISTER_RATE_MAX ?? '5', 10);
    return {
        config: {
            rateLimit: {
                max: Number.isFinite(max) && max > 0 ? max : 5,
                timeWindow: 60 * 60 * 1000,
            },
        },
    };
}

/** Opsi rate limit portal publik `/api/p` — batas baca katalog per IP (default 60/menit). */
export function publicPortalRouteRateLimitConfig(
    env: AppEnv,
): { config: { rateLimit: { max: number; timeWindow: number } } } | Record<string, never> {
    if (!env.rateLimit.enabled) {
        return {};
    }
    const max = Number.parseInt(process.env.FW_PUBLIC_PORTAL_RATE_MAX ?? '60', 10);
    return {
        config: {
            rateLimit: {
                max: Number.isFinite(max) && max > 0 ? max : 60,
                timeWindow: 60 * 1000,
            },
        },
    };
}

/** Opsi rate limit route approval publik + OTP — cegah brute-force token/OTP. */
export function publicApprovalRouteRateLimitConfig(
    env: AppEnv,
): { config: { rateLimit: { max: number; timeWindow: number } } } | Record<string, never> {
    if (!env.rateLimit.enabled) {
        return {};
    }
    return {
        config: {
            rateLimit: {
                max: Math.min(env.rateLimit.loginMax, 30),
                timeWindow: env.rateLimit.loginWindowMs,
            },
        },
    };
}

/**
 * dari limit API umum (reconnect/heartbeat wajar), tapi tetap dibatasi (bukan
 * bypass total) agar percobaan tiket sampah/kadaluarsa tidak bisa spam bebas.
 */
export function realtimeRouteRateLimitConfig(
    env: AppEnv,
): { config: { rateLimit: { max: number; timeWindow: number } } } | Record<string, never> {
    if (!env.rateLimit.enabled) {
        return {};
    }
    return {
        config: {
            rateLimit: {
                max: env.rateLimit.realtimeMax,
                timeWindow: env.rateLimit.realtimeWindowMs,
            },
        },
    };
}
