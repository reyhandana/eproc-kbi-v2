/** Kode tahap kualifikasi di katalog, plus alias lama. */
export const KUAL_KODES = ['kualifikasi', 'prakualifikasi', 'pascakualifikasi'] as const;

/** Baris jadwal yang cukup untuk menentukan posisi kualifikasi. */
export type TahapKodeRow = { tahap_kode?: string | null };

/** True bila kode adalah tahap kualifikasi. */
export function isKualKode(kode: unknown): boolean {
    return (KUAL_KODES as readonly string[]).includes(String(kode ?? '').trim());
}

/** True bila baris jadwal adalah tahap kualifikasi. */
export function isKualRow(row: TahapKodeRow | null | undefined): boolean {
    return isKualKode(row?.tahap_kode);
}

/** Kode tahap pemasukan penawaran (katalog baru dan alias lama). */
function isPenawaran(kode: unknown): boolean {
    const k = String(kode ?? '').trim();
    return k === 'bidding' || k === 'penawaran_harga';
}

/**
 * Pra bila kualifikasi masih sebelum evaluasi.
 * Tanpa evaluasi, pra bila masih sebelum pemasukan penawaran.
 */
export function inferJenisKualifikasi(rows: TahapKodeRow[]): 'pra' | 'pasca' {
    const idx = rows.findIndex((row) => isKualRow(row));
    if (idx < 0) return 'pra';
    const evaluasi = rows.findIndex((row) => String(row.tahap_kode ?? '') === 'evaluasi');
    if (evaluasi >= 0) return idx > evaluasi ? 'pasca' : 'pra';
    const penawaran = rows.findIndex((row) => isPenawaran(row.tahap_kode));
    if (penawaran >= 0) return idx > penawaran ? 'pasca' : 'pra';
    return 'pra';
}

/**
 * Indeks sisip pada daftar yang sudah tanpa baris kualifikasi.
 * Pra: setelah pengumuman. Pasca: setelah evaluasi, atau setelah penawaran bila evaluasi tidak ada.
 */
export function indexSisipKualifikasi(rows: TahapKodeRow[], jenis: 'pra' | 'pasca'): number {
    if (jenis === 'pasca') {
        const evaluasi = rows.findIndex((row) => String(row.tahap_kode ?? '') === 'evaluasi');
        if (evaluasi >= 0) return evaluasi + 1;
        const penawaran = rows.findIndex((row) => isPenawaran(row.tahap_kode));
        if (penawaran >= 0) return penawaran + 1;
        return rows.length;
    }
    const pengumuman = rows.findIndex((row) => String(row.tahap_kode ?? '') === 'pengumuman');
    if (pengumuman >= 0) return pengumuman + 1;
    const aanwijzing = rows.findIndex((row) => String(row.tahap_kode ?? '') === 'aanwijzing');
    if (aanwijzing >= 0) return aanwijzing;
    const penawaran = rows.findIndex((row) => isPenawaran(row.tahap_kode));
    if (penawaran >= 0) return penawaran;
    return 0;
}
