import { createCipheriv, createDecipheriv, randomBytes, createHash } from 'node:crypto';
import type { FwIntegraConfig } from '../config/env.js';

export class PayloadError extends Error {
    constructor(public readonly code: 'ERR_REPLAY_400' | 'ERR_DECRYPT_400' | 'ERR_RUNTIME_500', message?: string) {
        super(message ?? code);
        this.name = 'PayloadError';
    }
}

function getKeyBuffer(fw: FwIntegraCryptoConfig): Buffer {
    const hex = fw.encryptKeyHex.trim();
    const buf = Buffer.from(hex, 'hex');
    if (buf.length !== 32) {
        throw new PayloadError('ERR_DECRYPT_400');
    }

    return buf;
}

type FwIntegraCryptoConfig = Pick<FwIntegraConfig, 'encrypt' | 'encryptKeyHex' | 'replayWindowSec'>;

export function checkReplay(timestampMs: number, fw: FwIntegraCryptoConfig): void {
    if (!Number.isFinite(timestampMs)) {
        throw new PayloadError('ERR_REPLAY_400');
    }
    const now = Date.now();
    const windowMs = fw.replayWindowSec * 1000;
    if (Math.abs(now - timestampMs) > windowMs) {
        throw new PayloadError('ERR_REPLAY_400');
    }
}

/** Tegakkan window `_t` pada body plain (independen dari FW_ENCRYPT). */
export function assertPlainRequestReplay(body: Record<string, unknown>, fw: FwIntegraCryptoConfig): void {
    checkReplay(Number(body._t), fw);
}

/** Dekripsi base64(iv12 + ciphertext + tag16) → JSON object. */
export function decryptCipherBase64(cipherB64: string, fw: FwIntegraCryptoConfig): Record<string, unknown> {
    const raw = Buffer.from(cipherB64, 'base64');
    if (raw.length < 12 + 16) {
        throw new PayloadError('ERR_DECRYPT_400');
    }

    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(raw.length - 16);
    const ciphertext = raw.subarray(12, raw.length - 16);
    const key = getKeyBuffer(fw);

    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);

    let plain: string;
    try {
        plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    } catch {
        throw new PayloadError('ERR_DECRYPT_400');
    }

    try {
        const decoded = JSON.parse(plain) as unknown;
        if (decoded === null || typeof decoded !== 'object' || Array.isArray(decoded)) {
            throw new PayloadError('ERR_DECRYPT_400');
        }

        return decoded as Record<string, unknown>;
    } catch (e) {
        if (e instanceof PayloadError) {
            throw e;
        }
        throw new PayloadError('ERR_DECRYPT_400');
    }
}

/** Enkripsi objek → base64(iv + ciphertext + tag). */
export function encryptToCipherBase64(data: unknown, fw: FwIntegraCryptoConfig): string {
    const key = getKeyBuffer(fw);
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const json = JSON.stringify(data);
    const enc = Buffer.concat([cipher.update(json, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();

    return Buffer.concat([iv, enc, tag]).toString('base64');
}

/**
 * Array permission atau JSON string jika encrypt mati (mirror PayloadService::encryptValue).
 */
export function encryptPermissionsValue(data: unknown[], fw: FwIntegraCryptoConfig): string {
    if (!fw.encrypt) {
        return JSON.stringify(data);
    }

    return encryptToCipherBase64(data, fw);
}

/**
 * Bungkus body sukses ApiResponse jika encrypt aktif (mirror PayloadService::encryptResponse).
 */
export function encryptResponseBody(
    body: Record<string, unknown>,
    fw: FwIntegraCryptoConfig,
): Record<string, unknown> {
    if (!fw.encrypt) {
        return body;
    }

    const json = JSON.stringify(body);
    const key = getKeyBuffer(fw);
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const enc = Buffer.concat([cipher.update(json, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    const payload = Buffer.concat([iv, enc, tag]).toString('base64');

    return {
        _e: 1,
        _ts: Math.floor(Date.now()),
        _req_id: body._req_id ?? null,
        payload,
    };
}

/** Hash SHA-256 untuk token Sanctum (hex 64 chars). */
export function sha256Hex(s: string): string {
    return createHash('sha256').update(s, 'utf8').digest('hex');
}
