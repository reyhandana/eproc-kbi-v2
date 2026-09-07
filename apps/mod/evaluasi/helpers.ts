import type { Knex } from 'knex';
import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Status sanggah yang valid (selaras CHECK DDL 049). */
export const SANGGAH_STATUS = ['diajukan', 'diproses', 'ditolak', 'diterima'] as const;

/** Pesan validasi domain evaluasi untuk pengguna. */
export const EVALUASI_MSG = {
    NOT_FOUND: 'Data evaluasi tidak ditemukan.',
    NOT_AVAILABLE: 'Data evaluasi belum tersedia. Hubungi administrator.',
    TENANT: 'Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.',
    REQUIRED_FIELD: 'Lengkapi isian yang wajib.',
    PAKET_NOT_FOUND: 'Paket tidak ditemukan.',
    PAKET_NO_METODE: 'Paket belum memiliki metode evaluasi.',
    KOMPONEN_NOT_FOUND: 'Komponen evaluasi tidak ditemukan.',
    HARGA_OTOMATIS_MANUAL:
        'Skor untuk komponen harga otomatis dihitung sistem dan tidak boleh diisi manual.',
    SKOR_INVALID: 'Nilai skor tidak valid.',
    FORMULA_UNSUPPORTED: 'Metode evaluasi memakai formula yang belum didukung.',
    BOBOT_NOT_100: 'Total bobot komponen skor harus 100.',
    NEGOSIASI_NOT_FOUND: 'Data negosiasi tidak ditemukan.',
    SANGGAH_NOT_FOUND: 'Data sanggah tidak ditemukan.',
    SANGGAH_STATUS_INVALID: 'Status sanggah tidak valid.',
    SANGGAH_VENDOR_REQUIRED: 'Vendor wajib dipilih untuk sanggah.',
    VENDOR_OWN_DATA_DENIED: 'Anda hanya dapat mengakses sanggah milik vendor Anda.',
    BA_URL_REQUIRED: 'URL berita acara wajib diisi.',
    FASE2_STUB: 'Fitur ini belum aktif (Fase 2).',
    MPV_NOT_FOUND: 'Data MPV tidak ditemukan.',
    FPPMKL_NOT_FOUND: 'Data FPPMKL tidak ditemukan.',
    UNIQUE_CONFLICT: 'Data bentrok dengan entri yang sudah ada.',
    CHECK_FAILED: 'Nilai yang diisi tidak sesuai aturan.',
} as const;

/** Payload list: array langsung atau legacy terbungkus. */
export function unwrapList(data: unknown): unknown[] {
    if (Array.isArray(data)) {
        return data;
    }
    const wrapped = (data as { result?: unknown } | null)?.result;
    return Array.isArray(wrapped) ? wrapped : [];
}

/** Teks wajib, trim; lempar bila kosong. */
export function requireText(
    value: unknown,
    message: string = EVALUASI_MSG.REQUIRED_FIELD,
): string {
    const text = String(value ?? '').trim();
    if (text === '') {
        throw errValidate(message);
    }
    return text;
}

/** UUID string wajib. */
export function requireUuid(
    value: unknown,
    message: string = EVALUASI_MSG.REQUIRED_FIELD,
): string {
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

/** Angka skor ≥ 0. */
export function requireSkorNilai(value: unknown): number {
    if (value === null || value === undefined || String(value).trim() === '') {
        throw errValidate(EVALUASI_MSG.SKOR_INVALID);
    }
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) {
        throw errValidate(EVALUASI_MSG.SKOR_INVALID);
    }
    return n;
}

/** Angka harga opsional ≥ 0. */
export function parseOptionalHarga(value: unknown): number | null {
    if (value === null || value === undefined || String(value).trim() === '') {
        return null;
    }
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) {
        throw errValidate(EVALUASI_MSG.CHECK_FAILED);
    }
    return n;
}

/** Unique violation Postgres. */
export function isPgUniqueViolation(err: unknown): boolean {
    return (err as { code?: string })?.code === '23505';
}

/** CHECK constraint violation Postgres. */
export function isPgCheckViolation(err: unknown): boolean {
    return (err as { code?: string })?.code === '23514';
}

/** Status MPV / FPPMKL (selaras CHECK DDL 049). */
export const FASE2_PENILAIAN_STATUSES = ['draft', 'submitted', 'final'] as const;

/** Status penilaian MPV/FPPMKL; default draft. */
export function parseFase2PenilaianStatus(value: unknown): string {
    const text = String(value ?? 'draft').trim();
    if (!(FASE2_PENILAIAN_STATUSES as readonly string[]).includes(text)) {
        throw errValidate(EVALUASI_MSG.CHECK_FAILED);
    }
    return text;
}

/** Objek JSON opsional untuk matriks/kuesioner. */
export function parseOptionalJsonObject(value: unknown): Record<string, unknown> | null {
    if (value === null || value === undefined || value === '') {
        return null;
    }
    if (typeof value === 'object' && !Array.isArray(value)) {
        return value as Record<string, unknown>;
    }
    if (typeof value === 'string') {
        const text = value.trim();
        if (text === '') {
            return null;
        }
        try {
            const parsed = JSON.parse(text) as unknown;
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                return parsed as Record<string, unknown>;
            }
        } catch {
            throw errValidate(EVALUASI_MSG.CHECK_FAILED);
        }
    }
    throw errValidate(EVALUASI_MSG.CHECK_FAILED);
}

/** Stub Fase 2 — pesan tetap. */
export function fase2Stub(): never {
    throw errValidate(EVALUASI_MSG.FASE2_STUB);
}

/** Normalisasi status sanggah; default diajukan bila kosong. */
export function requireSanggahStatus(
    value: unknown,
    fallback: (typeof SANGGAH_STATUS)[number] = 'diajukan',
): (typeof SANGGAH_STATUS)[number] {
    const raw = String(value ?? '').trim().toLowerCase();
    const status = (raw === '' ? fallback : raw) as (typeof SANGGAH_STATUS)[number];
    if (!(SANGGAH_STATUS as readonly string[]).includes(status)) {
        throw errValidate(EVALUASI_MSG.SANGGAH_STATUS_INVALID);
    }
    return status;
}

/** Teks opsional (trim; kosong → null). */
export function parseOptionalText(value: unknown): string | null {
    const text = String(value ?? '').trim();
    return text === '' ? null : text;
}

/**
 * Resolve vendor_id dari user_id lewat vendor_user.
 * Salinan lokal pola bidding — jangan impor modul lain.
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
 * Filter own-data sanggah: vendor group hanya vendor_id miliknya.
 * Staff internal boleh vendor_id eksplisit atau semua.
 */
export async function resolveSanggahVendorScope(
    knex: Knex,
    userId: string,
    requestedVendorId: string | null,
): Promise<{ ownData: boolean; vendorId: string | null }> {
    const ownData = await isVendorOwnDataActor(knex, userId);
    if (!ownData) {
        return { ownData: false, vendorId: requestedVendorId };
    }
    const ownVendorId = await resolveVendorId(knex, userId);
    if (!ownVendorId) {
        throw errValidate(EVALUASI_MSG.VENDOR_OWN_DATA_DENIED);
    }
    if (requestedVendorId && requestedVendorId !== ownVendorId) {
        throw errValidate(EVALUASI_MSG.VENDOR_OWN_DATA_DENIED);
    }
    return { ownData: true, vendorId: ownVendorId };
}

/**
 * Urutkan hasil formula lalu beri rank 1..n.
 * higherIsBetter: true → nilai tertinggi rank 1; false → nilai terendah rank 1.
 * Nilai -1 (gugur) selalu di akhir.
 */
export function assignRanks(
    results: Array<{ vendorId: string; nilaiAkhir: number; detail: Record<string, unknown> }>,
    higherIsBetter: boolean,
): Array<{
    vendorId: string;
    nilaiAkhir: number;
    rank: number;
    detail: Record<string, unknown>;
}> {
    const sorted = [...results].sort((a, b) => {
        const aGugur = a.nilaiAkhir < 0;
        const bGugur = b.nilaiAkhir < 0;
        if (aGugur && !bGugur) {
            return 1;
        }
        if (!aGugur && bGugur) {
            return -1;
        }
        if (aGugur && bGugur) {
            return 0;
        }
        return higherIsBetter ? b.nilaiAkhir - a.nilaiAkhir : a.nilaiAkhir - b.nilaiAkhir;
    });

    return sorted.map((r, i) => ({
        vendorId: r.vendorId,
        nilaiAkhir: r.nilaiAkhir,
        rank: i + 1,
        detail: r.detail,
    }));
}
