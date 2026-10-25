import { errValidate } from './fwUserFacingErrors.js';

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
    DIBATALKAN: 'Aanwijzing sudah dibatalkan, data tidak dapat diubah. Buat aanwijzing baru bila perlu.',
    BATAL_ALASAN: 'Alasan pembatalan wajib diisi.',
    BATAL_TIDAK_AKTIF: 'Hanya aanwijzing yang masih dijadwalkan atau berlangsung yang dapat dibatalkan.',
    BATAL_SUDAH_MULAI: 'Aanwijzing yang sudah dimulai tidak dapat dibatalkan.',
    TUTUP_SESI_BELUM_SELESAI: 'Sesi aanwijzing belum ditandai selesai. Tutup sesi (E-Aanwijzing) atau tandai selesai (tatap muka/daring) sebelum menutup tahap.',
    SELESAI_LEWAT_RUANG: 'Sesi E-Aanwijzing diselesaikan dengan menutup sesi di ruang E-Aanwijzing.',
    SESI_SUDAH_SELESAI: 'Sesi aanwijzing sudah ditandai selesai.',
    SELESAI_BELUM_MULAI: 'Sesi aanwijzing belum dimulai menurut jadwal, sehingga belum dapat ditandai selesai.',
    UBAH_SUDAH_MULAI: 'Aanwijzing yang sudah dimulai tidak dapat diubah setupnya.',
    SESI_BELUM_DIBUKA: 'Sesi E-Aanwijzing belum dibuka. Forum dapat dipakai setelah sesi dibuka.',
    SESI_DITUTUP: 'Sesi E-Aanwijzing sudah ditutup. Forum dapat dipakai lagi setelah sesi dibuka kembali.',
    SESI_SUDAH_DIBUKA: 'Sesi E-Aanwijzing sudah dibuka.',
    SESI_BUKA_TIDAK_VALID: 'Sesi tidak dapat diubah karena aanwijzing sudah selesai atau dibatalkan.',
    SESI_TUTUP_BELUM_DIBUKA: 'Sesi E-Aanwijzing belum dibuka sehingga belum dapat ditutup.',
    SESI_SUDAH_DITUTUP: 'Sesi E-Aanwijzing sudah ditutup.',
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
    BERKAS_INVALID: 'Berkas tidak valid. Unggah ulang berkas Anda.',
    LINK_REQUIRED: 'Tautan meet wajib diisi untuk aanwijzing online.',
    LINK_INVALID: 'Tautan meet tidak valid. Gunakan URL yang diawali http:// atau https://.',
    LOKASI_REQUIRED: 'Alamat / lokasi wajib diisi untuk aanwijzing onsite.',
    MAP_URL_INVALID: 'Tautan peta tidak valid. Gunakan URL Google Maps yang diawali http:// atau https://.',
} as const;

/** Metode pelaksanaan yang diizinkan. */
export const AANWIJZING_METODE = ['offline', 'online', 'hybrid'] as const;
/** Status pelaksanaan aanwijzing (dibatalkan = riwayat, boleh buat baru). */
export const AANWIJZING_STATUS = ['dijadwalkan', 'berlangsung', 'selesai', 'dibatalkan'] as const;
/** Status yang masih aktif (maks. satu per tahap). */
export const AANWIJZING_STATUS_AKTIF = ['dijadwalkan', 'berlangsung'] as const;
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

/** Filter status daftar: `belum` = jadwal belum dibuat. */
export const AANWIJZING_FILTER_STATUS = ['belum', ...AANWIJZING_STATUS] as const;

/** Kolom urut daftar (whitelist; kunci asing → urutan default). */
export const AANWIJZING_SORT_COLUMNS = {
    paket: 'p.paket_judul',
    kode: 'p.paket_kode',
    jadwal: 'a.aanwijzing_mulai',
    status: 'a.aanwijzing_status',
    tahap: 'pt.paket_tahap_status',
} as const;

/** Urutan daftar: kunci whitelist + arah; tidak dikenal → null (urutan default). */
export function resolveAanwijzingSort(field: unknown, order: unknown): { column: string; dir: 'asc' | 'desc' } | null {
    const key = String(field ?? '').trim().toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(AANWIJZING_SORT_COLUMNS, key)) {
        return null;
    }
    const dir = String(order ?? '').trim().toLowerCase() === 'desc' ? 'desc' : 'asc';
    return { column: AANWIJZING_SORT_COLUMNS[key as keyof typeof AANWIJZING_SORT_COLUMNS], dir };
}

/** Filter status daftar: kosong → semua; nilai asing → galat pengguna. */
export function parseStatusFilter(value: unknown): (typeof AANWIJZING_FILTER_STATUS)[number] | '' {
    const v = String(value ?? '').trim().toLowerCase();
    if (v === '') {
        return '';
    }
    if (!(AANWIJZING_FILTER_STATUS as readonly string[]).includes(v)) {
        throw errValidate(AANWIJZING_MSG.STATUS_INVALID);
    }
    return v as (typeof AANWIJZING_FILTER_STATUS)[number];
}

/** Apakah status meeting masih aktif (bukan riwayat). */
export function isAanwijzingAktif(status: unknown): boolean {
    return (AANWIJZING_STATUS_AKTIF as readonly string[]).includes(String(status ?? ''));
}

/**
 * Status aanwijzing untuk tampilan riwayat: bila tahap sudah ditutup, meeting yang masih berstatus aktif
 * (dijadwalkan/berlangsung) dianggap selesai — tahapnya sudah usai.
 */
export function statusRiwayatTampil(aanwijzingStatus: unknown, tahapStatus: unknown): string | null {
    const st = aanwijzingStatus ? String(aanwijzingStatus) : null;
    if (st && String(tahapStatus ?? '') === 'closed' && isAanwijzingAktif(st)) return 'selesai';
    return st;
}

/** Status sesi E-Aanwijzing turunan dari kolom jejak sesi terakhir: belum dibuka → dibuka ⇄ ditutup (dapat berulang). */
export type SesiAanwijzing = 'belum' | 'dibuka' | 'ditutup';

/** Status sesi dari baris aanwijzing (aanwijzing_sesi_dibuka_pada / aanwijzing_sesi_ditutup_pada). */
export function sesiStatusOf(meeting: Record<string, unknown>): SesiAanwijzing {
    if (meeting.aanwijzing_sesi_ditutup_pada) return 'ditutup';
    if (meeting.aanwijzing_sesi_dibuka_pada) return 'dibuka';
    return 'belum';
}

/** Aanwijzing sudah dimulai: sesi pernah dibuka atau status sudah berlangsung. */
export function isAanwijzingDimulai(meeting: Record<string, unknown>): boolean {
    return sesiStatusOf(meeting) !== 'belum' || String(meeting.aanwijzing_status ?? '') === 'berlangsung';
}

/** Pembatalan hanya untuk aanwijzing aktif yang belum dimulai; selain itu galat pengguna. */
export function assertBolehDibatalkan(meeting: Record<string, unknown>): void {
    if (!isAanwijzingAktif(meeting.aanwijzing_status)) throw errValidate(AANWIJZING_MSG.BATAL_TIDAK_AKTIF);
    if (isAanwijzingDimulai(meeting)) throw errValidate(AANWIJZING_MSG.BATAL_SUDAH_MULAI);
}

/** Ubah setup hanya untuk aanwijzing aktif yang belum dimulai; selain itu galat pengguna. */
export function assertBolehDiubah(meeting: Record<string, unknown>): void {
    if (!isAanwijzingAktif(meeting.aanwijzing_status)) throw errValidate(AANWIJZING_MSG.DIBATALKAN);
    if (isAanwijzingDimulai(meeting)) throw errValidate(AANWIJZING_MSG.UBAH_SUDAH_MULAI);
}

/**
 * Sesi aanwijzing sudah ditandai selesai (syarat membuat berita acara dan menutup tahap), untuk semua metode:
 * E-Aanwijzing = sesi ditutup di ruang; tatap muka/daring = tombol "Tandai Selesai" (mengisi penutup sesi).
 * Lewatnya jadwal TIDAK otomatis dianggap selesai. Meeting dibatalkan tidak pernah dianggap selesai.
 */
export function isSesiSelesai(meeting: Record<string, unknown>): boolean {
    const st = String(meeting.aanwijzing_status ?? '');
    if (st === 'dibatalkan') return false;
    if (st === 'selesai') return true;
    return sesiStatusOf(meeting) === 'ditutup';
}

/**
 * Tandai selesai (tatap muka/daring) hanya untuk aanwijzing aktif yang jadwalnya sudah mulai dan belum ditandai.
 * E-Aanwijzing diselesaikan lewat tutup sesi di ruangnya; selain itu galat pengguna.
 */
/** True bila tombol Tandai Selesai (tatap muka/daring) boleh tampil. */
export function canTandaiSelesai(meeting: Record<string, unknown>, now: Date = new Date()): boolean {
    if (!isAanwijzingAktif(meeting.aanwijzing_status)) return false;
    if (String(meeting.aanwijzing_metode ?? '') === 'hybrid') return false;
    if (isSesiSelesai(meeting)) return false;
    const mulai = meeting.aanwijzing_mulai ? new Date(meeting.aanwijzing_mulai as string | number | Date).getTime() : NaN;
    return Number.isFinite(mulai) && mulai <= now.getTime();
}

export function assertBolehDitandaiSelesai(meeting: Record<string, unknown>, now: Date = new Date()): void {
    if (!isAanwijzingAktif(meeting.aanwijzing_status)) throw errValidate(AANWIJZING_MSG.SESI_BUKA_TIDAK_VALID);
    if (String(meeting.aanwijzing_metode ?? '') === 'hybrid') throw errValidate(AANWIJZING_MSG.SELESAI_LEWAT_RUANG);
    if (isSesiSelesai(meeting)) throw errValidate(AANWIJZING_MSG.SESI_SUDAH_SELESAI);
    if (!canTandaiSelesai(meeting, now)) throw errValidate(AANWIJZING_MSG.SELESAI_BELUM_MULAI);
}

/** Forum ruang E-Aanwijzing hanya terbuka saat sesi dibuka dan belum ditutup; selain itu galat pengguna. */
export function assertSesiForumTerbuka(meeting: Record<string, unknown>): void {
    const st = String(meeting.aanwijzing_status ?? '');
    if (st === 'dibatalkan') throw errValidate(AANWIJZING_MSG.DIBATALKAN);
    if (st === 'selesai') throw errValidate(AANWIJZING_MSG.SELESAI);
    const sesi = sesiStatusOf(meeting);
    if (sesi === 'ditutup') throw errValidate(AANWIJZING_MSG.SESI_DITUTUP);
    if (sesi === 'belum') throw errValidate(AANWIJZING_MSG.SESI_BELUM_DIBUKA);
}

/** Sesi boleh dibuka: meeting aktif dan sesi belum dibuka (pertama kali atau buka ulang setelah ditutup). */
export function assertSesiBolehDibuka(meeting: Record<string, unknown>): void {
    if (!isAanwijzingAktif(meeting.aanwijzing_status)) throw errValidate(AANWIJZING_MSG.SESI_BUKA_TIDAK_VALID);
    const sesi = sesiStatusOf(meeting);
    if (sesi === 'dibuka') throw errValidate(AANWIJZING_MSG.SESI_SUDAH_DIBUKA);
}

/** Sesi boleh ditutup: meeting aktif dan sesi sedang dibuka. */
export function assertSesiBolehDitutup(meeting: Record<string, unknown>): void {
    if (!isAanwijzingAktif(meeting.aanwijzing_status)) throw errValidate(AANWIJZING_MSG.SESI_BUKA_TIDAK_VALID);
    const sesi = sesiStatusOf(meeting);
    if (sesi === 'belum') throw errValidate(AANWIJZING_MSG.SESI_TUTUP_BELUM_DIBUKA);
    if (sesi === 'ditutup') throw errValidate(AANWIJZING_MSG.SESI_SUDAH_DITUTUP);
}

/**
 * Jadwal boleh dibuat/diubah: paket sudah diumumkan.
 * Meeting selesai → tidak diubah (buat baru setelah batal); dibatalkan/ kosong → boleh buat baru.
 */
export function canSetupAanwijzing(paketStatus: unknown, aanwijzingStatus: unknown): boolean {
    const paketOk = ['published', 'berjalan', 'evaluasi'].includes(String(paketStatus ?? ''));
    if (!paketOk) return false;
    return String(aanwijzingStatus ?? '') !== 'selesai';
}

/** URL http(s) opsional; kosong → null; format salah → galat. */
export function optHttpUrl(value: unknown, invalidMessage: string, max = 2000): string | null {
    const s = optText(value, max);
    if (s === null) return null;
    if (!/^https?:\/\//i.test(s)) {
        throw errValidate(invalidMessage);
    }
    return s;
}

/**
 * Normalisasi akses per metode: online → link; offline → lokasi (+ map URL opsional); hybrid → tanpa link/map wajib.
 */
export function normalizeAanwijzingAkses(
    metode: (typeof AANWIJZING_METODE)[number],
    input: { lokasi?: unknown; link?: unknown; map_url?: unknown },
): { lokasi: string | null; link: string | null; map_url: string | null } {
    if (metode === 'online') {
        const link = needText(input.link, AANWIJZING_MSG.LINK_REQUIRED);
        if (!/^https?:\/\//i.test(link)) {
            throw errValidate(AANWIJZING_MSG.LINK_INVALID);
        }
        return {
            lokasi: optText(input.lokasi, 255),
            link: link.slice(0, 2000),
            map_url: null,
        };
    }
    if (metode === 'offline') {
        return {
            lokasi: needText(input.lokasi, AANWIJZING_MSG.LOKASI_REQUIRED).slice(0, 255),
            link: null,
            map_url: optHttpUrl(input.map_url, AANWIJZING_MSG.MAP_URL_INVALID),
        };
    }
    // hybrid (E-Aanwijzing): akses di modul process
    return {
        lokasi: optText(input.lokasi, 255),
        link: null,
        map_url: null,
    };
}
