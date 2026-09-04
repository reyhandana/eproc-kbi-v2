import type { FastifyReply, FastifyRequest } from 'fastify';
import type { AppEnv } from '../config/env.js';

/** Parse header Cookie menjadi map sederhana. */
function parseCookieHeader(raw: string | undefined): Record<string, string> {
    if (raw === undefined || raw.trim() === '') {
        return {};
    }

    const out: Record<string, string> = {};
    for (const part of raw.split(';')) {
        const idx = part.indexOf('=');
        if (idx <= 0) {
            continue;
        }
        const key = part.slice(0, idx).trim();
        const value = part.slice(idx + 1).trim();
        if (key !== '') {
            out[key] = decodeURIComponent(value);
        }
    }

    return out;
}

/**
 * Ambil refresh token dari cookie HttpOnly atau body (fallback dev).
 */
export function getRefreshTokenFromRequest(req: FastifyRequest, env: AppEnv): string | undefined {
    const cookies = parseCookieHeader(req.headers.cookie);
    const fromCookie = cookies[env.authCookie.refreshCookieName];
    if (typeof fromCookie === 'string' && fromCookie.trim() !== '') {
        return fromCookie.trim();
    }

    const body = req.body;
    if (body !== null && typeof body === 'object' && !Array.isArray(body)) {
        const rt = (body as Record<string, unknown>).refresh_token;
        if (typeof rt === 'string' && rt.trim() !== '') {
            return rt.trim();
        }
    }

    return undefined;
}

/** Set cookie HttpOnly refresh token (A6/A7). */
export function setRefreshTokenCookie(reply: FastifyReply, env: AppEnv, plainToken: string): void {
    if (!env.authCookie.refreshHttpOnly) {
        return;
    }

    const sameSite =
        env.authCookie.sameSite === 'none'
            ? 'None'
            : env.authCookie.sameSite === 'lax'
              ? 'Lax'
              : 'Strict';
    const parts = [
        `${env.authCookie.refreshCookieName}=${encodeURIComponent(plainToken)}`,
        'Path=/api/auth',
        'HttpOnly',
        `Max-Age=${String(env.jwt.refreshExpiresInSec)}`,
        `SameSite=${sameSite}`,
    ];
    if (env.authCookie.secure) {
        parts.push('Secure');
    }

    void reply.header('Set-Cookie', parts.join('; '));
}

/** Hapus cookie refresh token saat logout. */
export function clearRefreshTokenCookie(reply: FastifyReply, env: AppEnv): void {
    if (!env.authCookie.refreshHttpOnly) {
        return;
    }

    const sameSite =
        env.authCookie.sameSite === 'none'
            ? 'None'
            : env.authCookie.sameSite === 'lax'
              ? 'Lax'
              : 'Strict';
    const parts = [
        `${env.authCookie.refreshCookieName}=`,
        'Path=/api/auth',
        'HttpOnly',
        'Max-Age=0',
        `SameSite=${sameSite}`,
    ];
    if (env.authCookie.secure) {
        parts.push('Secure');
    }

    void reply.header('Set-Cookie', parts.join('; '));
}
