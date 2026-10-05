
/** Batas ukuran objek `data` dari dispatcher. */
const MAX_PARAM_KEYS = 200;
/** Batas array bulk (RBAC actions, daftar id batch, impor multi-file). */
const MAX_BULK_ARRAY_LEN = 5000;
/** Batas default string param biasa (filter, id, nama, …). */
const MAX_STRING_LEN = 16_384;
/**
 * Batas field payload besar — SQL Explorer, base64 impor, konten rich text.
 * Tetap di bawah `bodyLimit` Fastify (~35 MiB) agar DoS via string tunggal tetap dibatasi.
 */
const MAX_BULK_STRING_LEN = 32 * 1024 * 1024;
const MAX_DEPTH = 8;

/**
 * Nama field array yang wajar membawa banyak elemen (otoritas RBAC, batch id, impor).
 * Nested array (mis. `files[]`) ikut terdeteksi lewat nama kunci parent.
 */
const BULK_ARRAY_KEYS = new Set([
    'actions',
    'module_ids',
    'group_ids',
    'user_ids',
    'ids',
    'files',
    'rows',
    'items',
]);

/**
 * Nama field yang boleh membawa teks panjang.
 * Nested object (mis. `files[].file_base64`) ikut terdeteksi lewat nama kunci.
 */
const BULK_STRING_KEYS = new Set([
    'sql',
    'ddl',
    'isi',
    'body',
    'content',
    'html',
    'script',
    'sync_sql',
    'file_base64',
    'file_content',
    'content_base64',
]);

/** Action yang memutasi data — wajib sanitasi lebih ketat. */
const MUTATING_ACTIONS = new Set([
    'insert',
    'update',
    'delete',
    'save',
    'remove',
    'restore',
    'publish',
    'unpublish',
    'approve',
    'reject',
    'submit',
    'import',
]);

export class DispatcherParamsValidationError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'DispatcherParamsValidationError';
    }
}

/** Panjang maksimum array untuk kunci param tertentu. */
function maxArrayLenForKey(key: string | undefined): number {
    if (key !== undefined && BULK_ARRAY_KEYS.has(key)) {
        return MAX_BULK_ARRAY_LEN;
    }

    return MAX_PARAM_KEYS;
}

/** Panjang maksimum string untuk kunci param tertentu. */
function maxStringLenForKey(key: string | undefined): number {
    if (key !== undefined && BULK_STRING_KEYS.has(key)) {
        return MAX_BULK_STRING_LEN;
    }

    return MAX_STRING_LEN;
}

/**
 * Sanitasi nilai parameter — cegah prototype pollution & string sangat panjang.
 */
function sanitizeValue(value: unknown, depth: number, key?: string): unknown {
    if (depth > MAX_DEPTH) {
        throw new DispatcherParamsValidationError('Struktur data permintaan terlalu dalam.');
    }

    if (value === null || value === undefined) {
        return value;
    }

    if (typeof value === 'string') {
        if (value.length > maxStringLenForKey(key)) {
            throw new DispatcherParamsValidationError('Nilai teks permintaan terlalu panjang.');
        }

        return value;
    }

    if (typeof value === 'number' || typeof value === 'boolean') {
        return value;
    }

    // Berkas biner dari multipart (Buffer): jangan ditelusuri sebagai objek (kunci = tiap byte); ukuran dibatasi plugin multipart.
    if (Buffer.isBuffer(value)) {
        return value;
    }

    if (Array.isArray(value)) {
        if (value.length > maxArrayLenForKey(key)) {
            throw new DispatcherParamsValidationError('Daftar parameter terlalu panjang.');
        }

        return value.map((item) => sanitizeValue(item, depth + 1, key));
    }

    if (typeof value === 'object') {
        return sanitizeParamsObject(value as Record<string, unknown>, depth + 1);
    }

    return value;
}

/**
 * Pastikan `data` berupa objek polos tanpa kunci berbahaya.
 */
export function sanitizeParamsObject(params: unknown, depth = 0): Record<string, unknown> {
    if (params === null || params === undefined) {
        return {};
    }

    if (typeof params !== 'object' || Array.isArray(params)) {
        throw new DispatcherParamsValidationError('Format data permintaan tidak valid.');
    }

    const raw = params as Record<string, unknown>;
    const keys = Object.keys(raw);
    if (keys.length > MAX_PARAM_KEYS) {
        throw new DispatcherParamsValidationError('Parameter permintaan terlalu banyak.');
    }

    const out: Record<string, unknown> = {};
    for (const key of keys) {
        if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
            continue;
        }
        out[key] = sanitizeValue(raw[key], depth + 1, key);
    }

    return out;
}

/**
 * Validasi tambahan untuk action mutasi — minimal struktur `data` aman.
 */
export function validateModuleMutationParams(
    option: string,
    action: string,
    params: Record<string, unknown>,
): Record<string, unknown> {
    const clean = sanitizeParamsObject(params);

    if (!MUTATING_ACTIONS.has(action)) {
        return clean;
    }

    if (action === 'insert' || action === 'update' || action === 'save') {
        if (Object.keys(clean).length === 0) {
            throw new DispatcherParamsValidationError('Data untuk disimpan wajib diisi.');
        }
    }

    return clean;
}
