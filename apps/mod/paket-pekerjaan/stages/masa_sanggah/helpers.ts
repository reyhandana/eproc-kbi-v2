import { errValidate } from '../../../_shared/fwUserFacingErrors.js';

/** Pesan pengguna Masa Sanggah sisi penyedia. */
export const SG_MSG = {
    NOT_AVAILABLE: 'Data sanggah belum tersedia. Hubungi administrator.',
    BUKAN_MASA: 'Sanggah hanya dapat diajukan selama masa sanggah berjalan.',
    BUKAN_PESERTA: 'Hanya penyedia peserta pengadaan ini yang dapat mengajukan sanggah.',
    SUDAH_ADA: 'Anda sudah memiliki sanggah yang sedang diproses.',
    ALASAN_REQUIRED: 'Alasan sanggah wajib diisi.',
    NOT_FOUND: 'Data sanggah tidak ditemukan.',
    TERKUNCI: 'Sanggah sudah diputuskan, data tidak dapat diubah.',
    DOKUMEN_NOT_FOUND: 'Dokumen sanggah tidak ditemukan.',
    DOKUMEN_TANGGAL: 'Tanggal dokumen tidak valid.',
} as const;

/** Batas panjang alasan sanggah. */
export const MAX_ALASAN = 4000;

/** Jenis dokumen sanggah yang lazim. */
export const SANGGAH_JENIS = ['Surat Sanggah', 'Bukti Pendukung', 'Surat Kuasa', 'Lainnya'] as const;

/** Sanggah masih dapat diubah (belum diterima/ditolak). */
export function bisaDiubah(status: unknown): boolean {
    return ['diajukan', 'diproses'].includes(String(status ?? 'diajukan'));
}

/** Tanggal dokumen opsional → Date atau null; galat bila tidak valid. */
export function parseTanggal(v: unknown): Date | null {
    if (v === null || v === undefined || String(v).trim() === '') {
        return null;
    }
    const d = new Date(String(v));
    if (Number.isNaN(d.getTime())) {
        throw errValidate(SG_MSG.DOKUMEN_TANGGAL);
    }
    return d;
}

/** Jenis dokumen: dari daftar lazim, selain itu "Lainnya". */
export function pilihJenis(v: unknown): string {
    const s = String(v ?? '').trim();
    return (SANGGAH_JENIS as readonly string[]).includes(s) ? s : 'Lainnya';
}
