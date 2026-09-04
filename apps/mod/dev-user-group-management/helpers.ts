/**
 * Helper lokal modul dev-user-group-management — tidak mengimpor apps/mod/_shared.
 * Salin bersama file modul agar portabel ke aplikasi FW-Integra lain.
 */
import { randomInt } from 'node:crypto';
import type { Knex } from 'knex';

/** Alfabet base62 untuk generate user_id. */
const USER_ID_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

/** Kolom publik fw_users (tanpa password) untuk SELECT list/detail. */
export const USER_PUBLIC_COLUMNS = [
    'user_id',
    'username',
    'nama',
    'email',
    'no_hp',
    'nik',
    'active',
    'isadmin',
    'avatar',
    'meta',
    'param01',
    'param02',
    'param03',
    'param04',
    'param05',
    'param06',
    'param07',
    'param08',
    'param09',
    'param10',
    'last_login',
    'created_at',
    'tgl_input',
    'user_input',
] as const;

/** Normalisasi meta JSON dari payload form. */
export function normalizeMeta(meta: unknown): Record<string, unknown> | null {
    if (meta === null || meta === undefined) {
        return null;
    }
    if (typeof meta === 'object' && !Array.isArray(meta)) {
        const o = meta as Record<string, unknown>;
        return Object.keys(o).length === 0 ? null : o;
    }
    if (typeof meta === 'string') {
        const t = meta.trim();
        if (t === '' || t === '{}') {
            return null;
        }
        try {
            const decoded = JSON.parse(t) as unknown;
            if (typeof decoded !== 'object' || decoded === null || Array.isArray(decoded)) {
                errValidate('Meta harus berupa objek JSON yang valid.');
            }
            const o = decoded as Record<string, unknown>;
            return Object.keys(o).length === 0 ? null : o;
        } catch (e) {
            if (e instanceof Error && e.message.startsWith('ERR_VALIDATE')) {
                throw e;
            }
            errValidate('Meta harus berupa objek JSON yang valid.');
        }
    }
    errValidate('Meta tidak valid.');
}

/** Ambil param01–param10 dari payload (atau dari existing). */
export function param01To10(
    params: Record<string, unknown>,
    existing?: Record<string, unknown>,
): Record<string, string | null> {
    const keys = [
        'param01', 'param02', 'param03', 'param04', 'param05',
        'param06', 'param07', 'param08', 'param09', 'param10',
    ] as const;
    const out: Record<string, string | null> = {};
    for (const key of keys) {
        if (key in params) {
            out[key] = nullableString(params[key]);
        } else if (existing !== undefined) {
            const v = existing[key];
            out[key] = v === null || v === undefined ? null : String(v);
        } else {
            out[key] = null;
        }
    }
    return out;
}

/** Prefiks kolom dengan alias tabel. */
export function userSelectColumns(alias = 'u'): string[] {
    return USER_PUBLIC_COLUMNS.map((c) => `${alias}.${c}`);
}

/** Parse page/limit paginasi server-side. */
export function parsePageLimit(
    params: Record<string, unknown>,
    defaultLimit = 25,
): { page: number; limit: number; offset: number } {
    const page = Math.max(Number(params.page ?? 1) || 1, 1);
    const limit = Math.min(Math.max(Number(params.limit ?? params.rows ?? defaultLimit) || defaultLimit, 1), 200);
    const offset = (page - 1) * limit;

    return { page, limit, offset };
}

/** Bungkus hasil list paginasi sesuai kontrak FW-Integra. */
export function listResponse<T>(rows: T[], total: number, page: number, limit: number) {
    const pages = limit > 0 ? Math.ceil(total / limit) : 0;

    return { result: rows, total, page, limit, pages };
}

/** Escape fragmen LIKE agar %/_ literal aman di binding. */
export function escapeLikeFragment(s: string): string {
    return s.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}

/** Trim string dari nilai arbitrary. */
export function trim(s: unknown): string {
    return String(s ?? '').trim();
}

/** Nama tampilan modul dari kolom fw_modules.name (buang prefix menu "024;"). */
export function formatFwModuleDisplayName(raw: unknown): string {
    const s = trim(raw);
    if (s === '') {
        return '';
    }
    const semi = s.indexOf(';');
    if (semi >= 0 && semi < s.length - 1) {
        return trim(s.slice(semi + 1));
    }

    return s;
}

/** String kosong → null untuk kolom nullable. */
export function nullableString(value: unknown): string | null {
    if (value === null || value === undefined) {
        return null;
    }
    const s = trim(value);

    return s === '' ? null : s;
}

/** Lempar error validasi dengan pesan ramah pengguna. */
export function errValidate(message: string): never {
    throw new Error(`ERR_VALIDATE_422: ${message}`);
}

/** Generate string base62 panjang tetap. */
function randomBase62(length: number): string {
    let result = '';
    for (let i = 0; i < length; i++) {
        result += USER_ID_ALPHABET[randomInt(USER_ID_ALPHABET.length)];
    }

    return result;
}

/** Generate user_id unik di fw_users. */
export async function generateUniqueUserId(knex: Knex, length = 40): Promise<string> {
    for (let attempt = 0; attempt < 10; attempt++) {
        const candidate = randomBase62(length);
        const existing = await knex('fw_users').where({ user_id: candidate }).first();
        if (existing === undefined) {
            return candidate;
        }
    }

    throw new Error('ERR_RUNTIME_500: gagal membuat identitas pengguna');
}

/** Normalisasi group_id dari nama (kebab-case). */
export function slugifyGroupId(name: string): string {
    return name
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 80);
}

/** Parse daftar group_id dari param array/string. */
export function parseGroupIds(raw: unknown): string[] {
    if (Array.isArray(raw)) {
        return raw.map((x) => String(x).trim()).filter((x) => x !== '');
    }
    if (raw !== undefined && raw !== null && String(raw).trim() !== '') {
        return [String(raw).trim()];
    }

    return [];
}

/** Warna default tag group bila kosong. */
export const DEFAULT_GROUP_COLOR = '#2563eb';

/**
 * Normalisasi warna group ke #RRGGBB (huruf kecil).
 * String kosong/null → default; format tidak valid → default.
 */
export function normalizeGroupColor(raw: unknown, fallback = DEFAULT_GROUP_COLOR): string {
    if (raw === null || raw === undefined) {
        return fallback;
    }
    let s = String(raw).trim().toLowerCase();
    if (s === '') {
        return fallback;
    }
    if (!s.startsWith('#')) {
        s = `#${s}`;
    }
    if (/^#[0-9a-f]{3}$/.test(s)) {
        const r = s[1];
        const g = s[2];
        const b = s[3];
        return `#${r}${r}${g}${g}${b}${b}`;
    }
    if (/^#[0-9a-f]{6}$/.test(s)) {
        return s;
    }

    return fallback;
}

/** Kolom `fw_groups.meta` (JSONB) — string JSON untuk insert/update. */
export function groupMetaJsonForColumn(meta: Record<string, unknown> | null): string | null {
    if (meta === null) {
        return null;
    }

    return JSON.stringify(meta);
}

/** Ambil `first_load_module` dari meta grup. */
export function firstLoadModuleFromGroupMeta(meta: unknown): string {
    const normalized = normalizeMeta(meta);

    if (normalized === null) {
        return '';
    }

    return trim(normalized.first_load_module);
}

/**
 * Gabungkan payload `meta` + `first_load_module` untuk kolom `fw_groups.meta`.
 */
export function resolveGroupMetaForWrite(
    params: Record<string, unknown>,
    existing?: Record<string, unknown> | null,
): Record<string, unknown> | null {
    const hasMetaKey = 'meta' in params;
    const hasFirstLoad = 'first_load_module' in params;

    let base: Record<string, unknown> | null = hasMetaKey
        ? normalizeMeta(params.meta)
        : existing !== undefined
          ? existing
          : null;

    if (!hasFirstLoad) {
        return base;
    }

    const flm = trim(params.first_load_module);
    const next: Record<string, unknown> = base !== null ? { ...base } : {};

    if (flm === '') {
        delete next.first_load_module;
    } else {
        next.first_load_module = flm;
    }

    return Object.keys(next).length === 0 ? null : next;
}
