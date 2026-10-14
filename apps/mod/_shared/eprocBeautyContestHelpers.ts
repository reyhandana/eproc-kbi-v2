import { errValidate } from './fwUserFacingErrors.js';

/** Pesan pengguna fitur beauty contest. */
export const BC_MSG = {
    TAHAP_NOT_FOUND: 'Tahap beauty contest tidak ditemukan.',
    SESI_NOT_FOUND: 'Jadwal beauty contest belum dibuat untuk tahap ini.',
    NOT_AVAILABLE: 'Data beauty contest belum tersedia. Hubungi administrator.',
    REQUIRED_FIELD: 'Lengkapi isian yang wajib.',
    STATUS_INVALID: 'Status tidak dikenal.',
    SELESAI: 'Beauty contest sudah selesai, data tidak dapat diubah lagi.',
    PESERTA_NOT_FOUND: 'Data penyedia pada beauty contest tidak ditemukan.',
    SKOR_INVALID: 'Skor harus berupa angka nol atau lebih.',
    BERKAS_NOT_FOUND: 'Berkas tidak ditemukan.',
    BERKAS_INVALID: 'Berkas tidak valid. Unggah ulang berkas Anda.',
    OWN_ONLY: 'Anda hanya dapat mengelola data penyedia Anda sendiri.',
} as const;

/** Status pelaksanaan sesi; "belum" = tahap ada tetapi jadwal belum dibuat (hanya untuk filter/daftar). */
export const SESI_STATUS = ['dijadwalkan', 'berlangsung', 'selesai'] as const;

/** Kolom urut daftar sesi (whitelist → kolom SQL). */
const SESI_SORT_COLUMNS = {
    paket: 'p.paket_judul',
    kode: 'p.paket_kode',
    mulai: 's.sesi_mulai',
    status: 's.sesi_status',
    tahun: 'p.tahun_anggaran',
} as const;

/** Urutan daftar sesi: kunci whitelist + arah; tidak dikenal → null (urutan default). */
export function resolveSesiSort(field: unknown, order: unknown): { column: string; dir: 'asc' | 'desc' } | null {
    const key = String(field ?? '').trim().toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(SESI_SORT_COLUMNS, key)) {
        return null;
    }
    const dir = String(order ?? '').trim().toLowerCase() === 'desc' ? 'desc' : 'asc';
    return { column: SESI_SORT_COLUMNS[key as keyof typeof SESI_SORT_COLUMNS], dir };
}

/** Nomor sesi: BC-{tahun}-{urut 4 digit}. */
export function formatBcNomor(tahun: number, urut: number): string {
    return `BC-${String(tahun)}-${String(urut).padStart(4, '0')}`;
}

/** Skor opsional: kosong → null; harus angka ≥ 0. */
export function parseSkor(value: unknown): number | null {
    if (value === null || value === undefined || String(value).trim() === '') {
        return null;
    }
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) {
        throw errValidate(BC_MSG.SKOR_INVALID);
    }
    return Math.round(n * 100) / 100;
}

/** Hitung ringkasan status dari baris {status, c}; "belum" untuk tahap tanpa sesi. */
export function foldStatusCounts(rows: { status: string | null; c: number | string }[]): Record<string, number> {
    const out: Record<string, number> = { belum: 0, dijadwalkan: 0, berlangsung: 0, selesai: 0 };
    for (const r of rows) {
        const key = r.status && r.status in out ? r.status : 'belum';
        out[key] = (out[key] ?? 0) + Number(r.c);
    }
    return out;
}
