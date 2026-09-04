import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto';

import type { SchemaSnapshot } from './schema-compare-diff.js';

/** Kredensial sesi untuk memanggil API server remote. */
export type SchemaCompareAuth = {
    bearerToken: string;
    sessionId?: string;
};

const SNAPSHOT_PATH = '/api/m/dev-db-explorer/schema/snapshot';
const PG_DUMP_PATH = '/api/m/dev-db-explorer/schema/pg_dump';
const RBAC_SNAPSHOT_PATH = '/api/m/dev-db-explorer/rbac/snapshot';
const FETCH_TIMEOUT_MS = 30_000;

/** Whitelist tabel pada snapshot data RBAC peer. */
const RBAC_TABLE_IDS = ['fw_modules', 'fw_actions', 'fw_groups'] as const;

/**
 * Enkripsi hop peer bila FW_ENCRYPT_KEY valid.
 * — FW_ENCRYPT=true → wajib enkripsi (mekanisme env penuh).
 * — FW_ENCRYPT=false → enkripsi peer jika kunci ada; plain + HTTPS jika kunci kosong (selaras browser→API DB Explorer).
 */
export function isPeerEncryptEnabled(): boolean {
    const key = (process.env.FW_ENCRYPT_KEY ?? '').trim();

    return /^[0-9a-fA-F]{64}$/.test(key);
}

/** Buffer kunci AES-256 dari FW_ENCRYPT_KEY. */
function peerEncryptKeyBuffer(): Buffer {
    const key = Buffer.from((process.env.FW_ENCRYPT_KEY ?? '').trim(), 'hex');
    if (key.length !== 32) {
        throw new Error(
            'ERR_DECRYPT_400: FW_ENCRYPT_KEY tidak valid (wajib 64 karakter hex) untuk enkripsi peer compare.',
        );
    }

    return key;
}

/** Enkripsi objek → base64(iv12 + ciphertext + tag16), selaras payload.ts / Vue crypto.js. */
function encryptPeerPayload(data: unknown): string {
    const key = peerEncryptKeyBuffer();
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const enc = Buffer.concat([cipher.update(JSON.stringify(data), 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();

    return Buffer.concat([iv, enc, tag]).toString('base64');
}

/** Dekripsi base64(iv + ciphertext + tag) → objek JSON. */
function decryptPeerPayload(cipherB64: string): Record<string, unknown> {
    const raw = Buffer.from(cipherB64, 'base64');
    if (raw.length < 12 + 16) {
        throw new Error('ERR_DECRYPT_400: Cipher peer tidak valid');
    }
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(raw.length - 16);
    const ciphertext = raw.subarray(12, raw.length - 16);
    const decipher = createDecipheriv('aes-256-gcm', peerEncryptKeyBuffer(), iv);
    decipher.setAuthTag(tag);
    let plain: string;
    try {
        plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    } catch {
        throw new Error(
            'ERR_DECRYPT_400: Gagal mendekripsi respons server remote. Pastikan FW_ENCRYPT_KEY sama dengan server target.',
        );
    }
    const decoded = JSON.parse(plain) as unknown;
    if (decoded === null || typeof decoded !== 'object' || Array.isArray(decoded)) {
        throw new Error('ERR_DECRYPT_400: Isi payload peer bukan objek JSON');
    }

    return decoded as Record<string, unknown>;
}

/** Body request dispatcher: enkripsi AES-GCM bila FW_ENCRYPT=true. */
function buildPeerModuleBody(data: Record<string, unknown>): Record<string, unknown> {
    const ts = Date.now();
    const reqId = randomUUID();
    if (isPeerEncryptEnabled()) {
        return {
            _e: 1,
            _t: ts,
            _r: reqId,
            payload: encryptPeerPayload({ data, _v: '1.0' }),
        };
    }

    return {
        _t: ts,
        _r: reqId,
        _v: '1.0',
        data,
    };
}

/** Body login remote: enkripsi kredensial bila FW_ENCRYPT=true. */
function buildPeerLoginBody(username: string, password: string): Record<string, unknown> {
    const ts = Date.now();
    const reqId = randomUUID();
    if (isPeerEncryptEnabled()) {
        return {
            _e: 1,
            _t: ts,
            _r: reqId,
            payload: encryptPeerPayload({
                username,
                password,
                _v: '1.0',
            }),
        };
    }

    return {
        _t: ts,
        _r: reqId,
        _v: '1.0',
        username,
        password,
    };
}

/**
 * Buka body respons FW (plain atau `_e`+payload).
 * Server remote dengan FW_ENCRYPT=true mengirim sukses terenkripsi.
 */
function unwrapPeerFwBody(parsed: unknown): Record<string, unknown> {
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('ERR_RUNTIME_500: Respons server remote bukan objek JSON');
    }
    const rec = parsed as Record<string, unknown>;
    if (Number(rec._e) === 1) {
        if (!isPeerEncryptEnabled()) {
            throw new Error(
                'ERR_DECRYPT_400: Server remote mengenkripsi respons, tetapi FW_ENCRYPT lokal tidak aktif atau FW_ENCRYPT_KEY tidak valid. Samakan FW_ENCRYPT / FW_ENCRYPT_KEY dengan server target.',
            );
        }
        const cipher = String(rec.payload ?? '');
        if (cipher === '') {
            throw new Error('ERR_DECRYPT_400: Payload terenkripsi dari server remote kosong');
        }

        return decryptPeerPayload(cipher);
    }

    return rec;
}

/** Normalisasi URL dasar API server (http/https, tanpa trailing slash). */
export function normalizeRemoteApiBaseUrl(raw: string): string {
    const s = String(raw ?? '').trim();
    if (s === '') {
        throw new Error('ERR_VALIDATE_422: URL server wajib diisi');
    }

    let u: URL;
    try {
        u = new URL(s);
    } catch {
        throw new Error('ERR_VALIDATE_422: URL server tidak valid. Contoh: https://api.contoh.com atau http://127.0.0.1:3030');
    }

    if (u.protocol !== 'http:' && u.protocol !== 'https:') {
        throw new Error('ERR_VALIDATE_422: URL server harus memakai http atau https');
    }

    const path = u.pathname.replace(/\/+$/, '');

    return `${u.origin}${path}`;
}

/** Validasi objek snapshot dari respons API FW-Integra. */
function parseSnapshotFromFwResult(result: unknown): SchemaSnapshot {
    const row =
        result !== null && typeof result === 'object' && 'host' in (result as object)
            ? (result as SchemaSnapshot)
            : result !== null &&
                typeof result === 'object' &&
                'result' in (result as object) &&
                (result as { result: unknown }).result !== null &&
                typeof (result as { result: unknown }).result === 'object'
              ? ((result as { result: SchemaSnapshot }).result as SchemaSnapshot)
              : null;

    if (row === null || typeof row.host !== 'string' || typeof row.database !== 'string') {
        throw new Error('ERR_RUNTIME_500: Respons snapshot schema server tidak dikenali');
    }

    return {
        host: row.host,
        database: row.database,
        schema_name: String(row.schema_name ?? ''),
        tables: row.tables && typeof row.tables === 'object' ? row.tables : {},
        enums: row.enums && typeof row.enums === 'object' ? row.enums : {},
        views: Array.isArray(row.views) ? row.views.map(String) : [],
        indexes: row.indexes && typeof row.indexes === 'object' ? row.indexes : {},
    };
}

/** Validasi respons pg_dump dari API FW-Integra. */
function parsePgDumpFromFwResult(result: unknown): {
    ddl: string;
    host: string;
    database: string;
    schema_name: string;
} {
    const row =
        result !== null && typeof result === 'object' && 'ddl' in (result as object)
            ? (result as { ddl: unknown; host?: unknown; database?: unknown; schema_name?: unknown })
            : result !== null &&
                typeof result === 'object' &&
                'result' in (result as object) &&
                (result as { result: unknown }).result !== null &&
                typeof (result as { result: unknown }).result === 'object'
              ? ((result as { result: Record<string, unknown> }).result as Record<string, unknown>)
              : null;

    if (row === null || typeof row.ddl !== 'string') {
        throw new Error('ERR_RUNTIME_500: Respons pg_dump schema server tidak dikenali');
    }

    return {
        ddl: row.ddl,
        host: String(row.host ?? ''),
        database: String(row.database ?? ''),
        schema_name: String(row.schema_name ?? ''),
    };
}

/** POST ke dispatcher FW-Integra dengan Bearer token. */
async function postFwModule(
    baseUrl: string,
    path: string,
    auth: SchemaCompareAuth,
    data: Record<string, unknown>,
): Promise<unknown> {
    const token = auth.bearerToken.trim();
    if (token === '') {
        throw new Error('ERR_AUTH_401: Token sesi tidak tersedia untuk memanggil API server');
    }

    const url = `${normalizeRemoteApiBaseUrl(baseUrl)}${path}`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
        ctrl.abort();
    }, FETCH_TIMEOUT_MS);

    try {
        const headers: Record<string, string> = {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            Authorization: `Bearer ${token}`,
        };
        const sid = String(auth.sessionId ?? '').trim();
        if (sid !== '') {
            headers['X-Session-Id'] = sid;
        }

        const res = await fetch(url, {
            method: 'POST',
            headers,
            body: JSON.stringify(buildPeerModuleBody(data)),
            signal: ctrl.signal,
        });

        const text = await res.text();
        let parsed: unknown = null;
        if (text !== '') {
            try {
                parsed = JSON.parse(text) as unknown;
            } catch {
                throw new Error(
                    `ERR_RUNTIME_500: Respons server bukan JSON (HTTP ${String(res.status)}). Periksa URL API.`,
                );
            }
        }

        const body = unwrapPeerFwBody(parsed ?? {});

        if (!res.ok) {
            const msg =
                typeof body.message === 'string'
                    ? body.message
                    : `HTTP ${String(res.status)}`;
            if (res.status === 401) {
                throw new Error(
                    'ERR_AUTH_401: Server target menolak autentikasi. Periksa username/password akun di server target, atau hak akses modul DB Explorer di sana.',
                );
            }
            if (res.status === 403) {
                throw new Error(
                    'ERR_RBAC_403: Akun Anda tidak punya hak peer bandingkan (schema_snapshot / schema_pg_dump / rbac_snapshot) di server target.',
                );
            }
            throw new Error(`ERR_RUNTIME_500: Gagal memanggil API server — ${msg}`);
        }

        if (body.success !== true) {
            const msg = typeof body.message === 'string' ? body.message : 'Respons tidak sukses';
            throw new Error(`ERR_RUNTIME_500: ${msg}`);
        }

        return body.result;
    } catch (e) {
        if (e instanceof Error && e.name === 'AbortError') {
            throw new Error('ERR_RUNTIME_500: Waktu tunggu habis saat menghubungi server remote');
        }
        throw e;
    } finally {
        clearTimeout(timer);
    }
}

/** Hasil login API FW-Integra di server remote. */
export type RemoteApiLoginResult = {
    bearerToken: string;
    sessionId: string;
};

/** Login ke server remote dengan kredensial pengguna (sesi baru di server target). */
export async function loginRemoteApi(
    baseUrl: string,
    username: string,
    password: string,
): Promise<RemoteApiLoginResult> {
    const user = String(username ?? '').trim();
    const pass = String(password ?? '');
    if (user === '' || pass === '') {
        throw new Error('ERR_VALIDATE_422: Username dan password wajib untuk login ke server remote');
    }

    const url = `${normalizeRemoteApiBaseUrl(baseUrl)}/api/auth/login`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
        ctrl.abort();
    }, FETCH_TIMEOUT_MS);

    try {
        const res = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
            },
            body: JSON.stringify(buildPeerLoginBody(user, pass)),
            signal: ctrl.signal,
        });

        const text = await res.text();
        let parsed: unknown = null;
        if (text !== '') {
            try {
                parsed = JSON.parse(text) as unknown;
            } catch {
                throw new Error(
                    `ERR_RUNTIME_500: Respons login server bukan JSON (HTTP ${String(res.status)}). Periksa URL API.`,
                );
            }
        }

        let body: Record<string, unknown>;
        try {
            body = unwrapPeerFwBody(parsed ?? {});
        } catch (e) {
            if (!res.ok) {
                throw new Error(
                    `ERR_RUNTIME_500: Login ke server remote gagal — HTTP ${String(res.status)}`,
                );
            }
            throw e;
        }

        if (!res.ok || body.success !== true) {
            const msg = typeof body.message === 'string' ? body.message : `HTTP ${String(res.status)}`;
            if (res.status === 401) {
                throw new Error(
                    'ERR_VALIDATE_422: Login ke server remote gagal — periksa username/password yang sama berlaku di server target.',
                );
            }
            throw new Error(`ERR_RUNTIME_500: Login ke server remote gagal — ${msg}`);
        }

        const result = body.result;
        const row =
            result !== null && typeof result === 'object'
                ? (result as { token?: unknown; session_id?: unknown })
                : null;
        const token = typeof row?.token === 'string' ? row.token.trim() : '';
        const sessionId = typeof row?.session_id === 'string' ? row.session_id.trim() : '';
        if (token === '' || sessionId === '') {
            throw new Error('ERR_RUNTIME_500: Login server remote berhasil tetapi token tidak diterima');
        }

        return { bearerToken: token, sessionId };
    } catch (e) {
        if (e instanceof Error && e.name === 'AbortError') {
            throw new Error('ERR_RUNTIME_500: Waktu tunggu habis saat login ke server remote');
        }
        throw e;
    } finally {
        clearTimeout(timer);
    }
}

/** Ambil snapshot struktur schema dari server remote lewat dispatcher FW-Integra. */
export async function fetchRemoteSchemaSnapshot(
    baseUrl: string,
    auth: SchemaCompareAuth,
): Promise<SchemaSnapshot> {
    const result = await postFwModule(baseUrl, SNAPSHOT_PATH, auth, {});
    return parseSnapshotFromFwResult(result);
}

/** Ambil DDL pg_dump structure-only dari server remote. */
export async function fetchRemoteSchemaPgDump(
    baseUrl: string,
    auth: SchemaCompareAuth,
): Promise<{ ddl: string; host: string; database: string; schema_name: string }> {
    const result = await postFwModule(baseUrl, PG_DUMP_PATH, auth, {});
    return parsePgDumpFromFwResult(result);
}

/** Bentuk snapshot data RBAC dari peer (selaras collectRbacDataSnapshot). */
export type RemoteRbacDataSnapshot = {
    host: string;
    database: string;
    schema_name: string;
    tables: Record<(typeof RBAC_TABLE_IDS)[number], Record<string, Record<string, unknown>>>;
};

/** Validasi snapshot konten RBAC dari respons peer. */
function parseRbacSnapshotFromFwResult(result: unknown): RemoteRbacDataSnapshot {
    const row =
        result !== null && typeof result === 'object' && 'tables' in (result as object)
            ? (result as RemoteRbacDataSnapshot)
            : result !== null &&
                typeof result === 'object' &&
                'result' in (result as object) &&
                (result as { result: unknown }).result !== null &&
                typeof (result as { result: unknown }).result === 'object'
              ? ((result as { result: RemoteRbacDataSnapshot }).result as RemoteRbacDataSnapshot)
              : null;

    if (row === null || typeof row.host !== 'string' || typeof row.database !== 'string') {
        throw new Error('ERR_RUNTIME_500: Respons snapshot data RBAC server tidak dikenali');
    }

    const tables = {} as RemoteRbacDataSnapshot['tables'];
    for (const table of RBAC_TABLE_IDS) {
        const src = row.tables?.[table];
        tables[table] =
            src !== null && typeof src === 'object' && !Array.isArray(src)
                ? (src as Record<string, Record<string, unknown>>)
                : {};
    }

    return {
        host: row.host,
        database: row.database,
        schema_name: String(row.schema_name ?? ''),
        tables,
    };
}

/** Ambil snapshot konten fw_modules / fw_actions / fw_groups dari server remote. */
export async function fetchRemoteRbacDataSnapshot(
    baseUrl: string,
    auth: SchemaCompareAuth,
): Promise<RemoteRbacDataSnapshot> {
    const result = await postFwModule(baseUrl, RBAC_SNAPSHOT_PATH, auth, {});
    return parseRbacSnapshotFromFwResult(result);
}
