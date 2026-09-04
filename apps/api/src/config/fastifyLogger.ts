import { randomUUID } from 'node:crypto';
import type { FastifyServerOptions } from 'fastify';
import type { AppEnv } from './env.js';

/** Nama query param yang berisi kredensial sekali-pakai — jangan pernah nyangkut plaintext di log. */
const SENSITIVE_QUERY_PARAMS = ['ticket'];

/**
 * Samarkan nilai query param sensitif (mis. `ticket` handshake SSE/WS) dari URL
 * sebelum ditulis ke access log — `redact.paths` Pino tidak bisa menyamarkan
 * sebagian isi string `req.url`, jadi scrub dilakukan di serializer sebelum log dibentuk.
 */
function scrubSensitiveQueryParams(url: string): string {
    const qIndex = url.indexOf('?');
    if (qIndex === -1) {
        return url;
    }
    const path = url.slice(0, qIndex);
    try {
        const params = new URLSearchParams(url.slice(qIndex + 1));
        let touched = false;
        for (const key of SENSITIVE_QUERY_PARAMS) {
            if (params.has(key)) {
                params.set(key, '[Redacted]');
                touched = true;
            }
        }

        return touched ? `${path}?${params.toString()}` : url;
    } catch {
        return url;
    }
}

/** Opsi logger Fastify/Pino — level dev/prod dari `LOG_LEVEL`; redaksi field sensitif selalu aktif. */
export function buildFastifyLoggerOptions(env: AppEnv): FastifyServerOptions['logger'] {
    const level = (process.env.LOG_LEVEL ?? 'info').trim() || 'info';

    return {
        level,
        redact: {
            paths: [
                'req.headers.authorization',
                'req.body.password',
                'req.body.new_password',
                'req.body.payload',
            ],
            censor: '[Redacted]',
        },
        serializers: {
            req(request) {
                return {
                    method: request.method,
                    url: scrubSensitiveQueryParams(request.url),
                    remoteAddress: request.ip,
                };
            },
        },
    };
}

/** Request id untuk log akses — utamakan header klien, fallback UUID. */
export function buildFastifyGenReqId(): FastifyServerOptions['genReqId'] {
    return (req) => {
        const fromHeader = req.headers['x-request-id'];
        if (typeof fromHeader === 'string' && fromHeader.trim() !== '') {
            return fromHeader.trim();
        }

        return randomUUID();
    };
}
