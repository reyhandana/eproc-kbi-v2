import type { FastifyReply } from 'fastify';
import type { FwIntegraConfig } from '../config/env.js';
import { encryptResponseBody } from '../services/payload.js';
import { normalizeModuleHandlerResult, ok, type ApiSuccessBody } from './apiResponse.js';

/**
 * Kirim respons sukses FW; bungkus dengan enkripsi jika `fw.encrypt`.
 */
export function sendFwSuccess<T>(
    reply: FastifyReply,
    fw: FwIntegraConfig,
    result: T,
    reqId: string | null,
    extra: Record<string, unknown> = {},
): void {
    const { payload, extra: normalizedExtra } = normalizeModuleHandlerResult(result);
    const body = {
        ...(ok(payload, reqId, { ...normalizedExtra, ...extra }) as ApiSuccessBody<T> as Record<string, unknown>),
    };
    void reply.send(encryptResponseBody(body, fw));
}
