import type { FastifyRequest } from 'fastify';

/**
 * Ambil nilai header pertama (Fastify: string | string[]).
 */
export function getHeaderFirst(req: FastifyRequest, lowerName: string): string | undefined {
    const v = req.headers[lowerName];
    if (typeof v === 'string') {
        return v;
    }
    if (Array.isArray(v) && v.length > 0 && typeof v[0] === 'string') {
        return v[0];
    }

    return undefined;
}

/**
 * Token Sanctum setelah `Bearer ` (tanpa prefix).
 */
export function getBearerToken(req: FastifyRequest): string | undefined {
    const raw = getHeaderFirst(req, 'authorization');
    if (raw === undefined) {
        return undefined;
    }
    const t = raw.trim();
    if (!t.toLowerCase().startsWith('bearer ')) {
        return undefined;
    }
    const token = t.slice(7).trim();

    return token === '' ? undefined : token;
}

/**
 * Header `X-Session-Id` — dipakai boot, dispatcher (activity log), dll.
 */
export function getSessionIdHeader(req: FastifyRequest): string | undefined {
    const raw = getHeaderFirst(req, 'x-session-id');
    if (raw === undefined) {
        return undefined;
    }
    const s = raw.trim();

    return s === '' ? undefined : s;
}
