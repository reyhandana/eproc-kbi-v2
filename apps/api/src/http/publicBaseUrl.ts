import type { FastifyRequest } from 'fastify';

/** Ambil satu nilai header (gabungan koma → entri pertama). */
function firstHeaderValue(value: string | string[] | undefined): string {
    if (value == null) {
        return '';
    }
    const raw = Array.isArray(value) ? value[0] : value;

    return String(raw ?? '')
        .split(',')[0]
        ?.trim() ?? '';
}

/**
 * Origin publik dari request HTTP (reverse proxy: X-Forwarded-*).
 * Dipakai modul yang membangun URL absolut pratinjau/unduhan.
 */
export function resolveRequestPublicBaseUrl(req: FastifyRequest): string {
    const proto = firstHeaderValue(req.headers['x-forwarded-proto'] as string | string[] | undefined) || req.protocol || 'http';
    const host =
        firstHeaderValue(req.headers['x-forwarded-host'] as string | string[] | undefined) ||
        firstHeaderValue(req.headers.host as string | string[] | undefined);

    if (!host) {
        return '';
    }

    return `${proto}://${host}`.replace(/\/+$/, '');
}
