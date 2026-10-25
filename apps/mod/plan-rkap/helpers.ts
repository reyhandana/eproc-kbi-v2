import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Nama tabel cermin rencana anggaran. */
export const RKAP_TABLE = 'plan_rkap';

/** Status yang diterima dari sistem sumber. */
export const RKAP_STATUSES = ['aktif', 'ditutup'] as const;

/** Kategori pos anggaran. */
export const RKAP_KATEGORI = ['capex', 'opex'] as const;

/** Pesan validasi untuk pengguna. */
export const RKAP_MSG = {
    STATUS: 'Status rencana anggaran tidak dikenali.',
    KATEGORI: 'Kategori anggaran tidak dikenali.',
    TAHUN: 'Tahun anggaran tidak valid.',
    BELUM_TERSEDIA: 'Rencana anggaran belum tersedia. Hubungi pengelola sistem.',
} as const;

/** Pesan setelah tombol Sinkronkan, menurut jumlah pos yang ditandai. */
export function rkapSyncMessage(jumlah: number): string {
    if (!Number.isFinite(jumlah) || jumlah <= 0) {
        return 'Belum ada pos anggaran untuk disinkronkan.';
    }
    return `${jumlah} pos anggaran disinkronkan.`;
}

/** Kolom urutan yang diizinkan dari klien (kunci UI → kolom query). */
const SORT_COLUMNS: Record<string, string> = {
    nama: 'r.plan_rkap_nama',
    kode: 'r.plan_rkap_kode',
    unit: 'r.plan_rkap_unit',
    kategori: 'r.plan_rkap_kategori',
    pagu: 'r.plan_rkap_pagu',
    realisasi: 'r.plan_rkap_realisasi',
    saldo: 'r.plan_rkap_saldo',
    status: 'r.plan_rkap_status',
};

/** Whitelist urutan daftar. Kunci asing diabaikan. */
export function resolveRkapSort(
    field: unknown,
    order: unknown,
): { column: string; dir: 'asc' | 'desc' } | null {
    const column = SORT_COLUMNS[String(field ?? '').trim()];
    if (!column) return null;
    const dir = String(order ?? '').toLowerCase() === 'desc' ? 'desc' : 'asc';
    return { column, dir };
}

/** Status filter; lempar bila di luar daftar. */
export function parseRkapStatus(raw: unknown): string {
    const status = String(raw ?? '').trim().toLowerCase();
    if (!(RKAP_STATUSES as readonly string[]).includes(status)) {
        throw errValidate(RKAP_MSG.STATUS);
    }
    return status;
}

/** Kategori filter; lempar bila bukan capex/opex. */
export function parseRkapKategori(raw: unknown): string {
    const kategori = String(raw ?? '').trim().toLowerCase();
    if (!(RKAP_KATEGORI as readonly string[]).includes(kategori)) {
        throw errValidate(RKAP_MSG.KATEGORI);
    }
    return kategori;
}

/** Tahun anggaran empat digit. */
export function parseRkapTahun(raw: unknown): number {
    const tahun = Number(raw);
    if (!Number.isInteger(tahun) || tahun < 2000 || tahun > 2100) {
        throw errValidate(RKAP_MSG.TAHUN);
    }
    return tahun;
}
