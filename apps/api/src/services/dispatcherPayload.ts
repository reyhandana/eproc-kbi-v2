import type { FwIntegraConfig } from '../config/env.js';
import { PayloadError, assertPlainRequestReplay, checkReplay, decryptCipherBase64 } from './payload.js';
import {
    validateDispatcherEncryptedEnvelope,
    validateDispatcherPlainEnvelope,
} from '../validation/dispatcherEnvelopeSchema.js';
import { sanitizeParamsObject } from '../validation/dispatcherMutationSchema.js';

/**
 * Body JSON dispatcher (plain): `_t`, `_r`, `_v`, `data` — mirror `PayloadService::parsePlainDataPayload` + merge file (file → fase berikutnya).
 */
export function parseDispatcherPayloadPlain(body: Record<string, unknown>, fw: FwIntegraConfig): Record<string, unknown> {
    const envelope = validateDispatcherPlainEnvelope(body);
    if (!envelope.ok) {
        throw new Error(`ERR_VALIDATE_422: ${envelope.message}`);
    }

    assertPlainRequestReplay(body, fw);
    const raw = body.data;
    if (raw === undefined || raw === null) {
        return {};
    }
    if (typeof raw === 'string') {
        try {
            const parsed = JSON.parse(raw) as unknown;
            return sanitizeParamsObject(
                typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? parsed : {},
            );
        } catch {
            return {};
        }
    }
    if (typeof raw === 'object' && !Array.isArray(raw)) {
        return sanitizeParamsObject(raw);
    }

    return {};
}

/**
 * Dekripsi + ekstrak `data` — mirror `PayloadService::decryptRequest` (mode encrypt).
 */
export function parseDispatcherPayloadEncrypted(body: Record<string, unknown>, fw: FwIntegraConfig): Record<string, unknown> {
    const envelope = validateDispatcherEncryptedEnvelope(body);
    if (!envelope.ok) {
        throw new Error(`ERR_VALIDATE_422: ${envelope.message}`);
    }

    const ts = Number(body._t);
    checkReplay(ts, fw);
    const cipher = String(body.payload ?? '');
    const decoded = decryptCipherBase64(cipher, fw);

    if (decoded.data !== undefined && typeof decoded.data === 'object' && decoded.data !== null && !Array.isArray(decoded.data)) {
        return sanitizeParamsObject(decoded.data);
    }

    return sanitizeParamsObject(decoded);
}

/**
 * Params bisnis untuk `handle()` — mirror `PayloadService::decryptRequest` tanpa multipart (JSON saja).
 *
 * - `FW_ENCRYPT=true` → body wajib `_e=1` + payload terenkripsi.
 * - `FW_ENCRYPT=false` → plain OK; bila klien mengirim `_e=1` (payload sensitif), tetap didekripsi
 *   selama `FW_ENCRYPT_KEY` valid (64 hex).
 */
export function parseDispatcherRequestPayload(body: unknown, fw: FwIntegraConfig): Record<string, unknown> {
    if (body === null || body === undefined) {
        return {};
    }
    if (typeof body !== 'object' || Array.isArray(body)) {
        return {};
    }
    const rec = body as Record<string, unknown>;

    if (Number(rec._e) === 1) {
        const key = String(fw.encryptKeyHex ?? '').trim();
        if (!/^[0-9a-fA-F]{64}$/.test(key)) {
            throw new Error(
                'ERR_VALIDATE_422: Payload terenkripsi diterima tetapi FW_ENCRYPT_KEY belum dikonfigurasi (64 hex). Isi kunci meskipun FW_ENCRYPT=false untuk konfirmasi password DB Explorer.',
            );
        }

        return parseDispatcherPayloadEncrypted(rec, fw);
    }

    if (fw.encrypt) {
        throw new Error('ERR_VALIDATE_422: Permintaan modul wajib dienkripsi (FW_ENCRYPT=true).');
    }

    return parseDispatcherPayloadPlain(rec, fw);
}

export function mapPayloadErrorToDispatcher(err: unknown): Error {
    if (err instanceof PayloadError) {
        return new Error(err.code);
    }
    if (err instanceof Error && err.message.startsWith('ERR_VALIDATE_422:')) {
        return err;
    }

    return err instanceof Error ? err : new Error(String(err));
}
