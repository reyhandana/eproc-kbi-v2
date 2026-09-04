/**
 * Generator string acak untuk rahasia konfigurasi server (salin manual).
 * Hanya dua jenis: otentikasi JWT & enkripsi payload — tanpa menampilkan nama variabel env di UI.
 */

/** Jumlah byte default untuk secret generik (≥32 karakter hasil). */
const DEFAULT_SECRET_BYTES = 48;

/**
 * Definisi secret yang digenerate (id internal; label UI tidak memakai nama env).
 * @type {ReadonlyArray<{
 *   id: string,
 *   label: string,
 *   description: string,
 *   hint?: string,
 *   format: 'base64url' | 'hex',
 *   bytes: number,
 * }>}
 */
export const FW_ENV_SECRET_DEFS = Object.freeze([
    {
        id: 'auth',
        label: 'Rahasia otentikasi',
        description:
            'String acak untuk menandatangani sesi login. Wajib diganti dari nilai contoh sebelum produksi.',
        hint: 'Tempel nilai ke konfigurasi server pada baris rahasia JWT.',
        format: 'base64url',
        bytes: DEFAULT_SECRET_BYTES,
    },
    {
        id: 'encrypt',
        label: 'Kunci enkripsi',
        description:
            '64 karakter hex (32 byte). Dipakai bila enkripsi payload aktif — samakan nilai di server dan frontend.',
        hint: 'Tempel nilai yang sama ke konfigurasi server dan root frontend.',
        format: 'hex',
        bytes: 32,
    },
]);

/** Ambil byte acak aman (Web Crypto). */
function randomBytes(length) {
    const n = Math.max(1, Number(length) || 1);
    const buf = new Uint8Array(n);
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
        crypto.getRandomValues(buf);
        return buf;
    }
    throw new Error('Web Crypto tidak tersedia di lingkungan ini.');
}

/** Byte → hex lowercase. */
function toHex(bytes) {
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Byte → base64 standar. */
function toBase64(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 1) {
        bin += String.fromCharCode(bytes[i]);
    }
    if (typeof btoa === 'function') {
        return btoa(bin);
    }
    throw new Error('btoa tidak tersedia.');
}

/** Byte → base64url tanpa padding. */
function toBase64Url(bytes) {
    return toBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

/**
 * Generate satu nilai sesuai definisi format.
 * @param {{ format: string, bytes: number }} def
 * @returns {string}
 */
export function generateEnvSecretValue(def) {
    const bytes = randomBytes(def.bytes);
    switch (def.format) {
        case 'hex':
            return toHex(bytes);
        case 'base64url':
        default:
            return toBase64Url(bytes);
    }
}

/**
 * Generate nilai untuk satu id.
 * @param {string} id
 * @param {Record<string, string>} current
 * @returns {Record<string, string>}
 */
export function generateEnvSecretForId(id, current = {}) {
    const def = FW_ENV_SECRET_DEFS.find((d) => d.id === id);
    if (!def) {
        return { ...current };
    }
    return { ...current, [id]: generateEnvSecretValue(def) };
}

/**
 * Generate semua secret sekaligus.
 * @returns {Record<string, string>}
 */
export function generateAllEnvSecrets() {
    /** @type {Record<string, string>} */
    const out = {};
    for (const def of FW_ENV_SECRET_DEFS) {
        out[def.id] = generateEnvSecretValue(def);
    }
    return out;
}

/**
 * Cuplikan teks siap salin — label ramah + nilai saja (tanpa nama variabel env).
 * @param {Record<string, string>} values
 * @returns {string}
 */
export function buildEnvSnippet(values) {
    const parts = [];
    for (const def of FW_ENV_SECRET_DEFS) {
        const v = String(values[def.id] ?? '').trim();
        if (!v) {
            continue;
        }
        parts.push(`# ${def.label}`);
        if (def.hint) {
            parts.push(`# ${def.hint}`);
        }
        parts.push(v);
        parts.push('');
    }
    return parts.join('\n').trimEnd();
}
