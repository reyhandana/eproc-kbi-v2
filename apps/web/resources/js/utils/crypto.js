const ENCRYPT = import.meta.env.VITE_ENCRYPT === 'true';
const KEY_HEX = import.meta.env.VITE_ENCRYPT_KEY || '';

/** Web Crypto subtle hanya ada di secure context (HTTPS / localhost). */
function getSubtle() {
    const subtle = globalThis.crypto?.subtle;
    if (!subtle) {
        throw new Error(
            'crypto.subtle tidak tersedia (bukan secure context). Enkripsi butuh HTTPS atau localhost — contoh Herd: https://nama-proyek.test (jangan http).'
        );
    }
    return subtle;
}

/** CRC32 hash (sama dengan PHP crc32) — unsigned string untuk permission check */
const CRC32_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
        let c = i;
        for (let k = 0; k < 8; k++) {
            c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        }
        t[i] = c;
    }
    return t;
})();

export function crc32(str) {
    let crc = 0xffffffff;
    for (let i = 0; i < str.length; i++) {
        crc = CRC32_TABLE[(crc ^ str.charCodeAt(i)) & 0xff] ^ (crc >>> 8);
    }
    return ((crc ^ 0xffffffff) >>> 0).toString();
}

/** Apakah kunci AES 32-byte tersedia di VITE_ENCRYPT_KEY. */
export function hasEncryptKeyConfigured() {
    return Boolean(KEY_HEX && /^[0-9a-fA-F]{64}$/.test(KEY_HEX));
}

/**
 * @param {{ force?: boolean }} [opts] force=true → muat kunci meskipun VITE_ENCRYPT=false (payload sensitif).
 */
async function getKey(opts = {}) {
    const force = Boolean(opts.force);
    if (!ENCRYPT && !force) {
        return null;
    }

    const subtle = getSubtle();

    if (!KEY_HEX || !/^[0-9a-fA-F]{64}$/.test(KEY_HEX)) {
        throw new Error(
            force
                ? 'VITE_ENCRYPT_KEY wajib 64 karakter hex (sama dengan FW_ENCRYPT_KEY) untuk mengenkripsi password explorer / kredensial remote — boleh diisi meskipun VITE_ENCRYPT=false. Rebuild setelah mengubah .env.'
                : 'VITE_ENCRYPT_KEY wajib 64 karakter hex (32 byte), sama dengan FW_ENCRYPT_KEY. Rebuild setelah mengubah .env (npm run dev / build).'
        );
    }

    const pairs = KEY_HEX.match(/.{1,2}/g);
    const raw = Uint8Array.from(pairs.map((b) => parseInt(b, 16)));

    return subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

/**
 * Enkripsi objek → base64(iv + ciphertext + tag).
 * @param {object} obj
 * @param {{ force?: boolean }} [opts] force=true → enkripsi meskipun VITE_ENCRYPT=false (butuh VITE_ENCRYPT_KEY).
 */
export async function encryptPayload(obj, opts = {}) {
    const force = Boolean(opts.force);
    if (!ENCRYPT && !force) {
        return obj;
    }

    const key = await getKey({ force });
    const subtle = getSubtle();
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
    const encoded = new TextEncoder().encode(JSON.stringify(obj));

    const cipher = await subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);

    const buffer = new Uint8Array(iv.length + cipher.byteLength);
    buffer.set(iv, 0);
    buffer.set(new Uint8Array(cipher), iv.length);

    return btoa(String.fromCharCode(...buffer));
}

/**
 * Badan respons API sukses (plain atau terenkripsi). Error ApiResponse tidak memakai _e.
 */
export async function unwrapApiBody(data) {
    let parsed = data;
    if (parsed?._e) {
        parsed = await decryptResponse(parsed, { allowWhenEncryptOff: true });
    }
    return parsed?.result ?? parsed;
}

/**
 * @param {object} data
 * @param {{ allowWhenEncryptOff?: boolean }} [opts] izinkan dekripsi bila VITE_ENCRYPT=false (respons/_e dari server).
 */
export async function decryptResponse(data, opts = {}) {
    if (!data._e) {
        return data;
    }

    const allowWhenEncryptOff = Boolean(opts.allowWhenEncryptOff);
    if (!ENCRYPT && !allowWhenEncryptOff) {
        throw new Error(
            'Server mengenkripsi respons (_e=1) tetapi VITE_ENCRYPT tidak true. Samakan FW_ENCRYPT dengan VITE_ENCRYPT dan rebuild frontend.'
        );
    }

    const subtle = getSubtle();
    const key = await getKey({ force: !ENCRYPT && allowWhenEncryptOff });
    const raw = Uint8Array.from(atob(data.payload), (c) => c.charCodeAt(0));
    const iv = raw.slice(0, 12);
    const cipher = raw.slice(12);

    const plainBuffer = await subtle.decrypt({ name: 'AES-GCM', iv }, key, cipher);
    const json = new TextDecoder().decode(plainBuffer);

    return JSON.parse(json);
}

/**
 * Decrypt base64-encrypted payload (e.g. permissions dari boot).
 * Format: base64(iv + ciphertext + tag). Bila ENCRYPT=false, input adalah JSON string.
 */
export async function decryptPayload(encryptedB64) {
    if (!encryptedB64 || typeof encryptedB64 !== 'string') {
        return [];
    }
    if (!ENCRYPT || !KEY_HEX) {
        try {
            return JSON.parse(encryptedB64);
        } catch {
            return [];
        }
    }
    const subtle = getSubtle();
    const key = await getKey();
    const raw = Uint8Array.from(atob(encryptedB64), (c) => c.charCodeAt(0));
    if (raw.length < 12 + 16) {
        return [];
    }
    const iv = raw.slice(0, 12);
    const cipher = raw.slice(12);
    const plainBuffer = await subtle.decrypt({ name: 'AES-GCM', iv }, key, cipher);
    const json = new TextDecoder().decode(plainBuffer);
    const parsed = JSON.parse(json);
    return Array.isArray(parsed) ? parsed : [];
}
