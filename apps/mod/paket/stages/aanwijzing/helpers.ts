import { errValidate } from '../../../_shared/fwUserFacingErrors.js';

/** Pesan pengguna fitur aanwijzing. */
export const AANWIJZING_MSG = {
    NOT_FOUND: 'Jadwal aanwijzing belum dibuat untuk tahap ini.',
    TAHAP_NOT_FOUND: 'Tahap paket tidak ditemukan.',
    NOT_AVAILABLE: 'Data aanwijzing belum tersedia. Hubungi administrator.',
    TENANT: 'Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.',
    REQUIRED_FIELD: 'Lengkapi isian yang wajib.',
    WAKTU_INVALID: 'Waktu yang diisi tidak valid.',
    WAKTU_URUTAN: 'Waktu selesai tidak boleh lebih awal dari waktu mulai.',
    MULAI_REQUIRED: 'Waktu mulai acara wajib diisi.',
    METODE_INVALID: 'Metode aanwijzing tidak dikenal.',
    STATUS_INVALID: 'Status tidak dikenal.',
    SELESAI: 'Aanwijzing sudah selesai, data tidak dapat diubah lagi.',
    OWN_ONLY: 'Anda hanya dapat mengelola data penyedia Anda sendiri.',
    VENDOR_REQUIRED: 'Pilih penyedia.',
    VENDOR_INACTIVE: 'Penyedia belum aktif.',
    PRESENSI_NOT_FOUND: 'Data kehadiran tidak ditemukan.',
    ALASAN_REQUIRED: 'Alasan wajib diisi bila kehadiran ditolak atau dinyatakan tidak hadir.',
    PERTANYAAN_REQUIRED: 'Pertanyaan wajib diisi.',
    JAWABAN_REQUIRED: 'Jawaban wajib diisi.',
    TJ_NOT_FOUND: 'Pertanyaan tidak ditemukan.',
    BERKAS_NOT_FOUND: 'Berkas tidak ditemukan.',
    BERKAS_NAMA: 'Nama berkas wajib diisi.',
} as const;

/** Metode pelaksanaan yang diizinkan. */
export const AANWIJZING_METODE = ['offline', 'online', 'hybrid'] as const;
/** Status pelaksanaan aanwijzing. */
export const AANWIJZING_STATUS = ['dijadwalkan', 'berlangsung', 'selesai'] as const;
/** Status verifikasi kehadiran penyedia. */
export const PRESENSI_STATUS = ['menunggu', 'hadir', 'tidak_hadir', 'ditolak'] as const;
/** Jenis berkas aanwijzing. */
export const BERKAS_JENIS = ['berita_acara', 'materi', 'notulen', 'lainnya'] as const;

/** Waktu opsional → Date; kosong → null; tidak valid → galat pengguna. */
export function parseWaktu(value: unknown): Date | null {
    if (value === null || value === undefined || String(value).trim() === '') {
        return null;
    }
    const d = new Date(String(value));
    if (Number.isNaN(d.getTime())) {
        throw errValidate(AANWIJZING_MSG.WAKTU_INVALID);
    }
    return d;
}

/** Validasi pasangan waktu: mulai wajib, selesai (bila ada) tidak lebih awal dari mulai. */
export function validateJadwal(mulai: Date | null, selesai: Date | null): void {
    if (!mulai) {
        throw errValidate(AANWIJZING_MSG.MULAI_REQUIRED);
    }
    if (selesai && selesai.getTime() < mulai.getTime()) {
        throw errValidate(AANWIJZING_MSG.WAKTU_URUTAN);
    }
}

/** Nilai terbatas dari daftar putih; kosong → default; lainnya → galat. */
export function pickEnum<T extends string>(value: unknown, allowed: readonly T[], fallback: T, message: string): T {
    const v = String(value ?? '').trim().toLowerCase();
    if (v === '') {
        return fallback;
    }
    if (!(allowed as readonly string[]).includes(v)) {
        throw errValidate(message);
    }
    return v as T;
}

/** Status kehadiran hasil verifikasi → apakah dihitung hadir. */
export function isHadirStatus(status: string): boolean {
    return status === 'hadir';
}

/** Verifikasi menolak/menyatakan tidak hadir wajib beralasan. */
export function requireAlasanFor(status: string, alasan: string): void {
    if ((status === 'ditolak' || status === 'tidak_hadir') && alasan.trim() === '') {
        throw errValidate(AANWIJZING_MSG.ALASAN_REQUIRED);
    }
}

/** Teks wajib (trim) atau galat pengguna. */
export function needText(value: unknown, message: string): string {
    const s = String(value ?? '').trim();
    if (s === '') {
        throw errValidate(message);
    }
    return s;
}

/** Teks opsional (trim) atau null. */
export function optText(value: unknown, max = 4000): string | null {
    const s = String(value ?? '').trim();
    return s === '' ? null : s.slice(0, max);
}

/** Nomor BA aanwijzing: AANW-{tahun}-{urut 4 digit}. */
export function formatAanwijzingNomor(tahun: number, urut: number): string {
    return `AANW-${String(tahun)}-${String(urut).padStart(4, '0')}`;
}
