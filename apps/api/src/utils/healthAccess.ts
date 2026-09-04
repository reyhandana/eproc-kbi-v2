import type { FastifyReply, FastifyRequest } from 'fastify';
import type { HealthConfig } from '../config/securityConfig.js';
import { isHealthClientIpAllowed } from '../config/securityConfig.js';
import { sendError } from '../framework/apiResponse.js';

/** Ambil IP klien — trustProxy sudah aktif di Fastify. */
function clientIp(request: FastifyRequest): string {
    return String(request.ip ?? '').trim();
}

/** Token health dari query `token` atau header `X-Health-Token`. */
function readHealthToken(request: FastifyRequest): string {
    const fromHeader = request.headers['x-health-token'];
    if (typeof fromHeader === 'string' && fromHeader.trim() !== '') {
        return fromHeader.trim();
    }
    const q = request.query as Record<string, unknown>;
    const fromQuery = q.token;
    if (typeof fromQuery === 'string' && fromQuery.trim() !== '') {
        return fromQuery.trim();
    }
    return '';
}

/** Tolak akses health bila tidak memenuhi kebijakan env. */
export function assertHealthAccess(request: FastifyRequest, reply: FastifyReply, cfg: HealthConfig): boolean {
    if (cfg.publicAccess) {
        return true;
    }

    if (cfg.token !== null) {
        const provided = readHealthToken(request);
        if (provided !== '' && provided === cfg.token) {
            return true;
        }
    }

    if (isHealthClientIpAllowed(clientIp(request), cfg.allowIps)) {
        return true;
    }

    void sendError(reply, 'ERR_RBAC_403', 'Akses health check ditolak', '', null);
    return false;
}
