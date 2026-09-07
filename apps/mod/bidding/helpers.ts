import type { Knex } from 'knex';
import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Pesan validasi domain bidding untuk pengguna. */
export const BIDDING_MSG = {
    NOT_FOUND: 'Data bidding tidak ditemukan.',
    NOT_AVAILABLE: 'Data bidding belum tersedia. Hubungi administrator.',
    TENANT: 'Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.',
    REQUIRED_FIELD: 'Lengkapi isian yang wajib.',
    RONDE_NOT_FOUND: 'Ronde bidding tidak ditemukan.',
    RONDE_NOT_DRAFT: 'Hanya ronde berstatus draf yang dapat dikonfigurasi.',
    RONDE_NOT_ONGOING: 'Ronde tidak sedang berjalan.',
    RONDE_NOT_CLOSED: 'Ronde belum ditutup.',
    RONDE_PREV_NOT_CLOSED: 'Ronde sebelumnya harus ditutup terlebih dahulu.',
    RONDE_ALREADY_ONGOING: 'Tidak dapat menambah/mengubah ronde karena ronde berikutnya sudah berjalan.',
    RONDE_STATUS_INVALID: 'Status ronde tidak sesuai untuk aksi ini.',
    PESERTA_NOT_INCLUDED: 'Anda tidak diikutsertakan pada ronde ini.',
    WINDOW_CLOSED: 'Di luar jendela waktu pengiriman ronde.',
    WAJIB_DOKUMEN: 'Ronde ini wajib melampirkan dokumen.',
    WAJIB_HARGA: 'Ronde ini wajib mengisi harga.',
    CEILING_EXCEEDED: 'Harga melebihi batas ceiling ronde sebelumnya.',
    PERBAIKAN_HARGA: 'Harga harus lebih rendah dari penawaran Anda sebelumnya.',
    HARGA_INVALID: 'Harga tidak valid.',
    TKDN_INVALID: 'Nilai TKDN harus antara 0 dan 100.',
    OWN_VENDOR_MISSING: 'Akun Anda belum terhubung ke data penyedia.',
    OWN_DATA_DENIED: 'Anda hanya dapat mengakses data penyedia milik sendiri.',
    TAHAP_NOT_FOUND: 'Tahap paket tidak ditemukan.',
    TAHAP_NOT_BIDDING: 'Tahap paket bukan tahap e-Bidding.',
    CHECK_FAILED: 'Nilai yang diisi tidak sesuai aturan.',
    UNIQUE_CONFLICT: 'Data bentrok dengan entri yang sudah ada.',
    LELANG_FASE3: 'Lelang belum aktif (Fase 3)',
    LELANG_NOT_FOUND: 'Data lelang tidak ditemukan.',
    LELANG_NOT_SCHEDULED: 'Hanya lelang berstatus terjadwal yang dapat diubah atau dibuka.',
    LELANG_NOT_ONGOING: 'Lelang tidak sedang berjalan.',
    LELANG_ENDED: 'Waktu lelang sudah berakhir.',
    LELANG_BID_TOO_HIGH: 'Bid harus lebih rendah dari harga terendah saat ini dikurangi penurunan minimal.',
    LELANG_BID_INVALID: 'Harga bid tidak valid.',
    LELANG_FORMAT_INVALID: 'Format lelang tidak dikenali.',
    LELANG_VISIBILITAS_INVALID: 'Mode visibilitas tidak dikenali.',
    LELANG_PENURUNAN_INVALID: 'Tipe penurunan tidak dikenali.',
    LELANG_NOT_ELIGIBLE: 'Hanya penyedia yang lolos evaluasi yang dapat mengikuti lelang.',
    TAHAP_NOT_LELANG: 'Tahap paket bukan tahap Reverse Auction.',
    PESERTA_STATUS_INVALID: 'Status peserta tidak valid.',
    FILTER_AFTER_ONGOING: 'Filter peserta massal hanya untuk ronde draf.',
} as const;

/** Status ronde yang diizinkan. */
export const BIDDING_RONDE_STATUS = ['draft', 'ongoing', 'closed'] as const;

/** Status peserta ronde. */
export const BIDDING_PESERTA_STATUS = ['included', 'excluded', 'withdrawn'] as const;

/** Format lelang yang diizinkan (MVP: english). */
export const LELANG_FORMAT = ['english', 'japanese', 'sealed_bid', 'vickrey'] as const;
/** Tipe penurunan minimal. */
export const LELANG_PENURUNAN = ['nominal', 'persentase'] as const;
/** Mode visibilitas leaderboard. */
export const LELANG_VISIBILITAS = ['harga_penuh', 'rank_saja', 'anonim'] as const;
/** Status lelang. */
export const LELANG_STATUS = ['scheduled', 'ongoing', 'closed'] as const;

/** Payload list: array langsung atau legacy terbungkus. */
export function unwrapList(data: unknown): unknown[] {
    if (Array.isArray(data)) {
        return data;
    }
    const wrapped = (data as { result?: unknown } | null)?.result;
    return Array.isArray(wrapped) ? wrapped : [];
}

/** Teks wajib, trim; lempar bila kosong. */
export function requireText(value: unknown, message: string = BIDDING_MSG.REQUIRED_FIELD): string {
    const text = String(value ?? '').trim();
    if (text === '') {
        throw errValidate(message);
    }
    return text;
}

/** UUID string wajib. */
export function requireUuid(value: unknown, message: string = BIDDING_MSG.REQUIRED_FIELD): string {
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

/** Parse boolean (default false). */
export function parseBool(value: unknown, defaultValue = false): boolean {
    if (value === true || value === 1 || value === '1' || value === 'true' || value === 't') {
        return true;
    }
    if (value === false || value === 0 || value === '0' || value === 'false' || value === 'f') {
        return false;
    }
    if (value === null || value === undefined || String(value).trim() === '') {
        return defaultValue;
    }
    return Boolean(value);
}

/** Angka harga ≥ 0; null bila kosong dan tidak wajib. */
export function parseOptionalHarga(value: unknown): number | null {
    if (value === null || value === undefined || String(value).trim() === '') {
        return null;
    }
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) {
        throw errValidate(BIDDING_MSG.HARGA_INVALID);
    }
    return n;
}

/** TKDN 0–100 atau null. */
export function parseOptionalTkdn(value: unknown): number | null {
    if (value === null || value === undefined || String(value).trim() === '') {
        return null;
    }
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || n > 100) {
        throw errValidate(BIDDING_MSG.TKDN_INVALID);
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

/**
 * True bila now ada di dalam jendela mulai–selesai.
 * Null mulai/selesai = tidak membatasi sisi tersebut.
 */
export function isWithinRoundWindow(
    mulai: unknown,
    selesai: unknown,
    now: Date = new Date(),
): boolean {
    const t = now.getTime();
    if (mulai != null && String(mulai).trim() !== '') {
        const start = new Date(String(mulai)).getTime();
        if (Number.isFinite(start) && t < start) {
            return false;
        }
    }
    if (selesai != null && String(selesai).trim() !== '') {
        const end = new Date(String(selesai)).getTime();
        if (Number.isFinite(end) && t > end) {
            return false;
        }
    }
    return true;
}

/**
 * Validasi ceiling: harga ≤ min harga ronde sebelumnya.
 * Mengembalikan pesan error atau null jika lolos.
 */
export function validateCeilingHarga(
    harga: number,
    minHargaSebelumnya: number | null,
): string | null {
    if (minHargaSebelumnya == null) {
        return null;
    }
    if (harga > minHargaSebelumnya) {
        return `${BIDDING_MSG.CEILING_EXCEEDED} (maks. ${minHargaSebelumnya}).`;
    }
    return null;
}

/**
 * Validasi wajib perbaikan harga: harga < harga sendiri ronde sebelumnya.
 */
export function validatePerbaikanHarga(
    harga: number,
    hargaSayaSebelumnya: number | null,
): string | null {
    if (hargaSayaSebelumnya == null) {
        return null;
    }
    if (harga >= hargaSayaSebelumnya) {
        return `${BIDDING_MSG.PERBAIKAN_HARGA} (${hargaSayaSebelumnya}).`;
    }
    return null;
}

/** Mask harga bila masih disegel (untuk panitia/executive). */
export function maskSealedHarga(row: {
    bidding_submission_harga?: unknown;
    bidding_submission_disegel?: unknown;
}): number | null {
    if (parseBool(row.bidding_submission_disegel, true)) {
        return null;
    }
    const h = row.bidding_submission_harga;
    if (h === null || h === undefined || String(h).trim() === '') {
        return null;
    }
    return Number(h);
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

/** Normalisasi status peserta. */
export function requirePesertaStatus(value: unknown): (typeof BIDDING_PESERTA_STATUS)[number] {
    const s = String(value ?? '').trim().toLowerCase();
    if (!(BIDDING_PESERTA_STATUS as readonly string[]).includes(s)) {
        throw errValidate(BIDDING_MSG.PESERTA_STATUS_INVALID);
    }
    return s as (typeof BIDDING_PESERTA_STATUS)[number];
}

/** Parse format lelang (default english). */
export function requireLelangFormat(value: unknown): (typeof LELANG_FORMAT)[number] {
    const s = String(value ?? 'english').trim() || 'english';
    if (!(LELANG_FORMAT as readonly string[]).includes(s)) {
        throw errValidate(BIDDING_MSG.LELANG_FORMAT_INVALID);
    }
    return s as (typeof LELANG_FORMAT)[number];
}

/** Parse tipe penurunan. */
export function requirePenurunanTipe(value: unknown): (typeof LELANG_PENURUNAN)[number] {
    const s = String(value ?? '').trim();
    if (!(LELANG_PENURUNAN as readonly string[]).includes(s)) {
        throw errValidate(BIDDING_MSG.LELANG_PENURUNAN_INVALID);
    }
    return s as (typeof LELANG_PENURUNAN)[number];
}

/** Parse mode visibilitas. */
export function requireVisibilitas(value: unknown): (typeof LELANG_VISIBILITAS)[number] {
    const s = String(value ?? 'rank_saja').trim() || 'rank_saja';
    if (!(LELANG_VISIBILITAS as readonly string[]).includes(s)) {
        throw errValidate(BIDDING_MSG.LELANG_VISIBILITAS_INVALID);
    }
    return s as (typeof LELANG_VISIBILITAS)[number];
}

/**
 * Harga maksimum yang masih sah untuk bid baru.
 * Bid harus < batasAtas − penurunan (atau ≤ bila hasil = 0).
 */
export function computeMinNextBid(
    batasAtas: number,
    tipe: (typeof LELANG_PENURUNAN)[number],
    minimal: number,
): number {
    const drop = tipe === 'persentase' ? batasAtas * (minimal / 100) : minimal;
    return batasAtas - drop;
}

/** True bila harga bid memenuhi penurunan minimal. */
export function isBidBelowMinimum(harga: number, minNext: number): boolean {
    return Number.isFinite(harga) && harga < minNext;
}

/** True bila now masuk jendela anti-sniping (N menit terakhir). */
export function shouldExtendAuction(
    selesaiAktual: Date,
    now: Date,
    perpanjanganMenit: number,
): boolean {
    if (!Number.isFinite(perpanjanganMenit) || perpanjanganMenit <= 0) {
        return false;
    }
    const jendelaMs = perpanjanganMenit * 60 * 1000;
    return selesaiAktual.getTime() - now.getTime() <= jendelaMs;
}

/** Waktu selesai baru setelah perpanjangan. */
export function extendSelesaiAktual(selesaiAktual: Date, perpanjanganMenit: number): Date {
    return new Date(selesaiAktual.getTime() + perpanjanganMenit * 60 * 1000);
}

/** Baris bid untuk leaderboard. */
export type LelangBidRow = {
    vendor_id: string;
    lelang_bid_harga: number;
    lelang_bid_rank: number | null;
    lelang_bid_waktu?: unknown;
};

/**
 * Bentuk leaderboard sesuai visibilitas.
 * Reserve tidak pernah dikirim ke vendor.
 */
export function shapeLeaderboard(opts: {
    bids: LelangBidRow[];
    mode: (typeof LELANG_VISIBILITAS)[number];
    isVendor: boolean;
    ownVendorId: string | null;
    hargaPembuka: number;
    hargaReserve: number | null;
}): Record<string, unknown> {
    const { bids, mode, isVendor, ownVendorId, hargaPembuka, hargaReserve } = opts;
    const own = ownVendorId ? bids.find((b) => b.vendor_id === ownVendorId) : undefined;
    const terendah = bids[0]?.lelang_bid_harga ?? hargaPembuka;

    const base: Record<string, unknown> = {
        mode,
        bid_saya: own?.lelang_bid_harga ?? null,
        rank_saya: own?.lelang_bid_rank ?? null,
        harga_terendah: isVendor && mode !== 'harga_penuh' ? null : terendah,
        harga_reserve: isVendor ? null : hargaReserve,
        total_peserta: mode === 'anonim' && isVendor ? undefined : bids.length,
    };

    if (!isVendor) {
        base.bids = bids;
        return base;
    }

    if (mode === 'harga_penuh') {
        base.bids = bids.map((b) => ({
            vendor_id: b.vendor_id,
            lelang_bid_harga: b.lelang_bid_harga,
            lelang_bid_rank: b.lelang_bid_rank,
        }));
        return base;
    }

    base.bids = bids.map((b) => ({
        vendor_id: mode === 'anonim' && b.vendor_id !== ownVendorId ? null : b.vendor_id,
        lelang_bid_harga: null,
        lelang_bid_rank: b.lelang_bid_rank,
    }));
    return base;
}
