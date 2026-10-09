import type { Knex } from 'knex';
import { errValidate } from '../_shared/fwUserFacingErrors.js';

// Kelayakan apply dipakai bersama modul paket-pekerjaan — tinggal di _shared.
export { PAKET_STATUS_PUBLIK, isMetodeTerbuka, isPaketStatusPublik, kbliIntersects, normalizeKbliList } from '../_shared/eprocTenderEligibility.js';

/** Pesan validasi domain tender untuk pengguna. */
export const TENDER_MSG = {
    NOT_FOUND: 'Data tender tidak ditemukan.',
    NOT_AVAILABLE: 'Data tender belum tersedia. Hubungi administrator.',
    TENANT: 'Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.',
    REQUIRED_FIELD: 'Lengkapi isian yang wajib.',
    PAKET_NOT_FOUND: 'Paket tidak ditemukan atau belum dipublikasikan.',
    PAKET_STATUS: 'Paket belum berstatus terbit atau berjalan.',
    VENDOR_INACTIVE: 'Hanya penyedia berstatus aktif yang dapat ikut serta.',
    VENDOR_NOT_FOUND: 'Data penyedia tidak ditemukan.',
    OWN_DATA_DENIED: 'Anda hanya dapat mengakses data penyedia milik sendiri.',
    OWN_VENDOR_MISSING: 'Akun Anda belum terhubung ke data penyedia.',
    METODE_NOT_OPEN: 'Apply hanya untuk metode pengadaan terbuka.',
    KBLI_MISMATCH: 'Kode KBLI penyedia tidak cocok dengan paket ini.',
    ALREADY_JOINED: 'Penyedia sudah terdaftar pada paket ini.',
    UNDANGAN_REQUIRED: 'Paket terbatas: Anda harus diundang terlebih dahulu.',
    APPLY_NOT_ALLOWED: 'Apply tidak diizinkan untuk paket ini.',
    AANWIJZING_NOT_FOUND: 'Data aanwijzing tidak ditemukan.',
    TAHAP_NOT_FOUND: 'Tahap paket tidak ditemukan.',
    PERTANYAAN_REQUIRED: 'Pertanyaan wajib diisi.',
    JAWABAN_REQUIRED: 'Jawaban wajib diisi.',
    SKOR_INVALID: 'Skor harus angka lebih besar atau sama dengan nol.',
    CHECK_FAILED: 'Nilai yang diisi tidak sesuai aturan.',
} as const;

/** Sumber baris tender_undangan. */
export const TENDER_UNDANGAN_SUMBER = ['undangan', 'apply'] as const;

/** Payload list: array langsung atau legacy terbungkus. */
export function unwrapList(data: unknown): unknown[] {
    if (Array.isArray(data)) {
        return data;
    }
    const wrapped = (data as { result?: unknown } | null)?.result;
    return Array.isArray(wrapped) ? wrapped : [];
}

/** Teks wajib, trim; lempar bila kosong. */
export function requireText(value: unknown, message: string = TENDER_MSG.REQUIRED_FIELD): string {
    const text = String(value ?? '').trim();
    if (text === '') {
        throw errValidate(message);
    }
    return text;
}

/** UUID string wajib. */
export function requireUuid(value: unknown, message: string = TENDER_MSG.REQUIRED_FIELD): string {
    const text = requireText(value, message);
    const uuidRe =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (!uuidRe.test(text)) {
        throw errValidate(message);
    }
    return text;
}

/** UUID opsional (kosong → null). */
export function parseOptionalUuid(value: unknown): string | null {
    const text = String(value ?? '').trim();
    if (text === '') {
        return null;
    }
    return requireUuid(text);
}

/** Unique violation Postgres. */
export function isPgUniqueViolation(err: unknown): boolean {
    return (err as { code?: string })?.code === '23505';
}

/** CHECK constraint violation Postgres. */
export function isPgCheckViolation(err: unknown): boolean {
    return (err as { code?: string })?.code === '23514';
}

/**
 * Resolve vendor_id dari user_id lewat vendor_user.
 * Salinan lokal pola vendor — jangan impor modul lain.
 */
export async function resolveVendorId(knex: Knex, userId: string): Promise<string | null> {
    const uid = String(userId ?? '').trim();
    if (uid === '') {
        return null;
    }
    if (!(await knex.schema.hasTable('vendor_user'))) {
        return null;
    }
    const row = await knex('vendor_user').where({ user_id: uid }).orderBy('created_at', 'asc').first();
    if (!row) {
        return null;
    }
    const vendorId = String((row as { vendor_id?: unknown }).vendor_id ?? '').trim();
    return vendorId === '' ? null : vendorId;
}

/** True bila user punya group_id target di fw_group_has_users. */
export async function userHasGroup(knex: Knex, userId: string, groupId: string): Promise<boolean> {
    const uid = String(userId ?? '').trim();
    const gid = String(groupId ?? '').trim();
    if (uid === '' || gid === '') {
        return false;
    }
    if (!(await knex.schema.hasTable('fw_group_has_users'))) {
        return false;
    }
    const row = await knex('fw_group_has_users').where({ user_id: uid, group_id: gid }).first();
    return row !== undefined;
}

/**
 * True bila aktor adalah group vendor (own-data) — bukan staff internal.
 * Developer / tim-pengadaan / executive dianggap internal.
 */
export async function isVendorOwnDataActor(knex: Knex, userId: string): Promise<boolean> {
    const hasVendor = await userHasGroup(knex, userId, 'vendor');
    if (!hasVendor) {
        return false;
    }
    const internalGroups = ['developer', 'tim-pengadaan', 'executive', 'admin-master-data'];
    for (const gid of internalGroups) {
        if (await userHasGroup(knex, userId, gid)) {
            return false;
        }
    }
    return true;
}

/**
 * Gabung unik ID vendor undangan.
 * Pemakaian di handler: bila payload non-kosong → hanya payload;
 * bila payload kosong → bulk dari request_vendor. Helper ini tetap
 * menggabungkan urutan request lalu payload untuk tes / reuse.
 */
export function mergeUndanganVendorIds(opts: {
    fromRequestVendor: string[];
    fromPayload: string[];
}): string[] {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const id of [...opts.fromRequestVendor, ...opts.fromPayload]) {
        const v = String(id ?? '').trim();
        if (v === '' || seen.has(v)) {
            continue;
        }
        seen.add(v);
        out.push(v);
    }
    return out;
}

/** Skor beauty contest ≥ 0. */
export function requireSkorNonNegatif(value: unknown): number {
    if (value === null || value === undefined || String(value).trim() === '') {
        throw errValidate(TENDER_MSG.SKOR_INVALID);
    }
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) {
        throw errValidate(TENDER_MSG.SKOR_INVALID);
    }
    return n;
}

/** Parse boolean kehadiran (default false). */
export function parseHadir(value: unknown): boolean {
    if (value === true || value === 1 || value === '1' || value === 'true' || value === 't') {
        return true;
    }
    if (value === false || value === 0 || value === '0' || value === 'false' || value === 'f') {
        return false;
    }
    return Boolean(value);
}
