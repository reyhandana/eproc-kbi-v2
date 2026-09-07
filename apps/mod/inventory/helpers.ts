import type { EprocFlags } from '../_shared/eprocFlags.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Tipe mutasi stok. */
export type InventoryMutasiTipe = 'masuk' | 'keluar' | 'opname';

/** Status permintaan internal. */
export type InventoryPermintaanStatus = 'draft' | 'diajukan' | 'disetujui' | 'ditolak';

/** Pesan validasi domain inventory. */
export const INVENTORY_MSG = {
    NOT_FOUND: 'Data stok tidak ditemukan.',
    PERMINTAAN_NOT_FOUND: 'Permintaan stok tidak ditemukan.',
    NOT_AVAILABLE: 'Data inventory belum tersedia. Hubungi administrator.',
    TENANT: 'Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.',
    DISABLED: 'Manajemen inventory nonaktif untuk organisasi ini.',
    REQUIRED_FIELD: 'Lengkapi isian yang wajib.',
    NAMA_REQUIRED: 'Nama barang wajib diisi.',
    QTY_INVALID: 'Jumlah harus angka lebih besar dari nol.',
    QTY_OPNAME_INVALID: 'Jumlah opname harus angka lebih besar atau sama dengan nol.',
    TIPE_INVALID: 'Jenis mutasi tidak dikenali.',
    STOK_NEGATIF: 'Stok tidak mencukupi untuk pengeluaran ini.',
    STATUS_EDIT: 'Permintaan hanya dapat diubah saat berstatus draf.',
    STATUS_DECIDE: 'Hanya permintaan yang diajukan yang dapat diputuskan.',
    DECIDE_INVALID: 'Keputusan harus setujui atau tolak.',
    CHECK_FAILED: 'Nilai yang diisi tidak sesuai aturan.',
} as const;

/** Status permintaan yang masih bisa diubah pemohon. */
export const PERMINTAAN_EDITABLE: readonly InventoryPermintaanStatus[] = ['draft'];

/** Gate: flag inventory harus on. */
export function assertInventoryEnabled(flags: EprocFlags): void {
    if (!flags.inventory_enabled) {
        throw errValidate(INVENTORY_MSG.DISABLED);
    }
}

/** Teks wajib, trim. */
export function requireText(value: unknown, message: string = INVENTORY_MSG.REQUIRED_FIELD): string {
    const text = String(value ?? '').trim();
    if (text === '') {
        throw errValidate(message);
    }
    return text;
}

/** UUID string wajib. */
export function requireUuid(value: unknown, message: string = INVENTORY_MSG.REQUIRED_FIELD): string {
    const text = requireText(value, message);
    const uuidRe =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (!uuidRe.test(text)) {
        throw errValidate(message);
    }
    return text;
}

/** Qty > 0 untuk masuk/keluar/permintaan. */
export function parsePositiveQty(value: unknown): number {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) {
        throw errValidate(INVENTORY_MSG.QTY_INVALID);
    }
    return n;
}

/** Qty ≥ 0 untuk opname (stok fisik). */
export function parseOpnameQty(value: unknown): number {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) {
        throw errValidate(INVENTORY_MSG.QTY_OPNAME_INVALID);
    }
    return n;
}

/** Parse tipe mutasi. */
export function requireMutasiTipe(value: unknown): InventoryMutasiTipe {
    const text = String(value ?? '').trim();
    if (text === 'masuk' || text === 'keluar' || text === 'opname') {
        return text;
    }
    throw errValidate(INVENTORY_MSG.TIPE_INVALID);
}

/**
 * Hitung stok setelah mutasi.
 * masuk/keluar memakai qty sebagai delta; opname memakai qty sebagai stok fisik.
 */
export function nextStockAfterMutasi(
    current: number,
    tipe: InventoryMutasiTipe,
    qty: number,
): number {
    if (tipe === 'masuk') {
        return current + qty;
    }
    if (tipe === 'keluar') {
        const next = current - qty;
        if (next < 0) {
            throw errValidate(INVENTORY_MSG.STOK_NEGATIF);
        }
        return next;
    }
    return qty;
}

/** Unique / CHECK Postgres. */
export function isPgCheckViolation(err: unknown): boolean {
    return (err as { code?: string })?.code === '23514';
}
