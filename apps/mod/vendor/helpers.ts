import type { Knex } from 'knex';
import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Pesan validasi domain vendor untuk pengguna. */
export const VENDOR_MSG = {
    NOT_FOUND: 'Data vendor tidak ditemukan.',
    NOT_AVAILABLE: 'Data vendor belum tersedia. Hubungi administrator.',
    REQUIRED_FIELD: 'Lengkapi isian yang wajib.',
    TENANT: 'Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.',
    DUPLICATE_USER: 'Nama pengguna sudah dipakai. Pilih nama lain.',
    DUPLICATE_NPWP: 'NPWP sudah terdaftar untuk penyedia lain di organisasi ini.',
    ALREADY_LINKED: 'Akun Anda sudah terhubung ke data penyedia.',
    OWN_DATA_DENIED: 'Anda hanya dapat mengakses data penyedia milik sendiri.',
    VERIFY_MODEL_INACTIVE:
        'Model verifikasi belum aktif untuk organisasi ini. Hubungi administrator.',
    VERIFY_DECISION: 'Pilih keputusan verifikasi yang valid (disetujui atau ditolak).',
    VERIFY_REJECT_REASON: 'Alasan penolakan wajib diisi.',
    UPDATE_LOCKED_PAKET:
        'Profil tidak dapat diubah karena penyedia masih terkait paket yang sedang berjalan.',
    BLACKLIST_REASON: 'Alasan blacklist wajib diisi.',
    SKOR_REQUIRED: 'Isi skor indikator dan predikat penilaian.',
    SKOR_RANGE: 'Skor indikator harus antara 0 dan 100.',
    TIKET_REQUIRED: 'Judul dan deskripsi tiket wajib diisi.',
    TIKET_STATUS: 'Status tiket tidak valid.',
    PASSWORD_SHORT: 'Kata sandi minimal 6 karakter.',
    CHECK_FAILED: 'Nilai yang diisi tidak sesuai aturan.',
    BLAST_DISABLED: 'Pemberitahuan massal vendor nonaktif untuk organisasi ini.',
    BLAST_REQUIRED: 'Judul dan isi pemberitahuan wajib diisi.',
} as const;

/** Status vendor yang diizinkan DDL. */
export const VENDOR_STATUS = [
    'draft',
    'pending',
    'active',
    'rejected',
    'blacklisted',
    'deactivated',
] as const;

/** Status paket yang dianggap "berjalan" untuk kunci vendor_update (FSD-9.1). */
export const PAKET_STATUS_BERJALAN = ['berjalan', 'evaluasi'] as const;

/** Keputusan verifikasi MVP drt_simple dari payload UI. */
export const VERIFY_DECISIONS = ['approved', 'rejected'] as const;

/** Payload list: array langsung atau legacy terbungkus. */
export function unwrapList(data: unknown): unknown[] {
    if (Array.isArray(data)) {
        return data;
    }
    const wrapped = (data as { result?: unknown } | null)?.result;
    return Array.isArray(wrapped) ? wrapped : [];
}

/** Teks wajib, trim; lempar bila kosong. */
export function requireText(value: unknown, message: string = VENDOR_MSG.REQUIRED_FIELD): string {
    const text = String(value ?? '').trim();
    if (text === '') {
        throw errValidate(message);
    }
    return text;
}

/** UUID string wajib. */
export function requireUuid(value: unknown, message: string = VENDOR_MSG.REQUIRED_FIELD): string {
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
    const e = err as { code?: string };
    return e?.code === '23505';
}

/** CHECK constraint violation Postgres. */
export function isPgCheckViolation(err: unknown): boolean {
    const e = err as { code?: string };
    return e?.code === '23514';
}

/**
 * Resolve vendor_id dari user_id lewat vendor_user.
 * Jangan percaya vendor_id dari client untuk group vendor.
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
    const row = await knex('fw_group_has_users').where({ user_id: uid, group_id: gid }).first();
    return row !== undefined;
}

/**
 * True bila aktor adalah group vendor (own-data) — bukan staff internal.
 * Developer / admin / tim / executive dianggap internal (boleh list semua).
 */
export async function isVendorOwnDataActor(knex: Knex, userId: string): Promise<boolean> {
    const hasVendor = await userHasGroup(knex, userId, 'vendor');
    if (!hasVendor) {
        return false;
    }
    const internalGroups = ['developer', 'admin-master-data', 'tim-pengadaan', 'executive'];
    for (const gid of internalGroups) {
        if (await userHasGroup(knex, userId, gid)) {
            return false;
        }
    }
    return true;
}

/**
 * Gate model verifikasi MVP: hanya `drt_simple` aktif.
 * Model lain → 422 pesan "model belum aktif".
 */
export function assertVerificationModelActive(model: string): void {
    const m = String(model ?? '').trim();
    if (m !== 'drt_simple') {
        throw errValidate(VENDOR_MSG.VERIFY_MODEL_INACTIVE);
    }
}

/** Petakan keputusan UI ke status vendor + status baris verifikasi. */
export function mapDrtSimpleDecision(decision: string): {
    vendorStatus: 'active' | 'rejected';
    verifikasiStatus: 'approved' | 'rejected';
} {
    const d = String(decision ?? '').trim().toLowerCase();
    if (d === 'approved' || d === 'approve' || d === 'lolos') {
        return { vendorStatus: 'active', verifikasiStatus: 'approved' };
    }
    if (d === 'rejected' || d === 'reject' || d === 'tolak') {
        return { vendorStatus: 'rejected', verifikasiStatus: 'rejected' };
    }
    throw errValidate(VENDOR_MSG.VERIFY_DECISION);
}

/**
 * Filter own-data: vendor group hanya boleh akses vendor_id miliknya.
 * Staff internal: vendorId dari params (wajib bila required).
 */
export function resolveTargetVendorId(opts: {
    isOwnData: boolean;
    ownVendorId: string | null;
    requestedVendorId: string | null;
    required?: boolean;
}): string {
    if (opts.isOwnData) {
        if (!opts.ownVendorId) {
            throw errValidate(VENDOR_MSG.NOT_FOUND);
        }
        if (
            opts.requestedVendorId &&
            opts.requestedVendorId !== opts.ownVendorId
        ) {
            throw errValidate(VENDOR_MSG.OWN_DATA_DENIED);
        }
        return opts.ownVendorId;
    }
    if (opts.requestedVendorId) {
        return opts.requestedVendorId;
    }
    if (opts.required !== false) {
        throw errValidate(VENDOR_MSG.REQUIRED_FIELD);
    }
    throw errValidate(VENDOR_MSG.REQUIRED_FIELD);
}

/**
 * Cek apakah vendor punya paket berstatus berjalan.
 * Jika tabel `paket` belum ada → lewati (anggap aman).
 * Jika kolom `paket_status` belum ada → false (jangan over-lock).
 * Status dicek: `berjalan`, `evaluasi`.
 */
export async function vendorHasPaketBerjalan(knex: Knex, vendorId: string): Promise<boolean> {
    const vid = String(vendorId ?? '').trim();
    if (vid === '') {
        return false;
    }
    if (!(await knex.schema.hasTable('paket'))) {
        return false;
    }
    const hasStatusCol = await knex.schema.hasColumn('paket', 'paket_status');
    const hasVendorCol = await knex.schema.hasColumn('paket', 'vendor_id');
    // Tanpa kolom status: jangan kunci update hanya karena ada baris paket.
    if (!hasVendorCol || !hasStatusCol) {
        return false;
    }
    const row = await knex('paket')
        .where({ vendor_id: vid })
        .whereIn('paket_status', [...PAKET_STATUS_BERJALAN])
        .first();
    return row !== undefined;
}

/** Tolak update bila ada paket berjalan (FSD-9.1). */
export async function assertVendorUpdateAllowed(knex: Knex, vendorId: string): Promise<void> {
    if (await vendorHasPaketBerjalan(knex, vendorId)) {
        throw errValidate(VENDOR_MSG.UPDATE_LOCKED_PAKET);
    }
}

/**
 * Validasi skor indikator FSD-9.4: setiap nilai numerik wajib 0–100.
 * Mengembalikan rata-rata (2 desimal) atau null bila tidak ada angka.
 */
export function averageSkorIndikator(indikator: Record<string, unknown>): number | null {
    const nums: number[] = [];
    for (const v of Object.values(indikator)) {
        const n = Number(v);
        if (!Number.isFinite(n)) {
            continue;
        }
        if (n < 0 || n > 100) {
            throw errValidate(VENDOR_MSG.SKOR_RANGE);
        }
        nums.push(n);
    }
    if (nums.length === 0) {
        return null;
    }
    const sum = nums.reduce((a, b) => a + b, 0);
    return Math.round((sum / nums.length) * 100) / 100;
}
