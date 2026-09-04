/**
 * Enkripsi string untuk token captcha: AES-256-CBC, MAC HMAC-SHA256,
 * payload JSON `{ iv, value, mac, tag }` lalu di-encode base64.
 * Kunci: `APP_KEY` (32 byte setelah decode).
 */
import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const CIPHER = 'aes-256-cbc';
const IV_LEN = 16;

function macHex(ivBase64: string, valueBase64: string, key: Buffer): string {
    return createHmac('sha256', key).update(ivBase64 + valueBase64, 'utf8').digest('hex');
}

/**
 * @param key — 32 byte (hasil decode `APP_KEY`)
 */
export function laravelEncryptString(plain: string, key: Buffer): string {
    if (key.length !== 32) {
        throw new Error('Kunci AES-256 harus 32 byte.');
    }

    const iv = randomBytes(IV_LEN);
    const cipher = createCipheriv(CIPHER, key, iv);
    const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    const value = enc.toString('base64');
    const ivB64 = iv.toString('base64');
    const mac = macHex(ivB64, value, key);
    const payload = JSON.stringify({ iv: ivB64, value, mac, tag: '' });

    return Buffer.from(payload, 'utf8').toString('base64');
}

/**
 * @param payloadB64 — hasil `laravelEncryptString`
 */
export function laravelDecryptString(payloadB64: string, key: Buffer): string {
    if (key.length !== 32) {
        throw new Error('Kunci AES-256 harus 32 byte.');
    }

    const raw = Buffer.from(payloadB64, 'base64').toString('utf8');
    const payload = JSON.parse(raw) as { iv: string; value: string; mac: string; tag?: string };
    if (typeof payload.iv !== 'string' || typeof payload.value !== 'string' || typeof payload.mac !== 'string') {
        throw new Error('Payload tidak valid.');
    }

    const expected = macHex(payload.iv, payload.value, key);
    const a = Buffer.from(payload.mac, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
        throw new Error('MAC tidak valid.');
    }

    const iv = Buffer.from(payload.iv, 'base64');
    const decipher = createDecipheriv(CIPHER, key, iv);
    const dec = Buffer.concat([decipher.update(payload.value, 'base64'), decipher.final()]);

    return dec.toString('utf8');
}
