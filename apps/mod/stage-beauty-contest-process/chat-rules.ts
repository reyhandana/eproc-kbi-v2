import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Pesan pengguna chat ruang E-Beauty Contest. */
export const BC_CHAT_MSG = {
    PESAN_REQUIRED: 'Pesan wajib diisi.',
    PESAN_TERLALU_PANJANG: 'Pesan terlalu panjang. Ringkas hingga 2.000 karakter.',
    BELUM_DIMULAI: 'Sesi belum dimulai. Chat dapat dipakai setelah panitia memulai sesi.',
    SUDAH_SELESAI: 'Sesi sudah selesai. Chat hanya dapat dibaca.',
    DIBATALKAN: 'Sesi dibatalkan. Chat tidak dapat dipakai.',
    TIDAK_TERSEDIA: 'Chat hanya tersedia pada sesi E-Beauty Contest.',
    TANYA_PENYEDIA: 'Pertanyaan hanya dapat diajukan oleh penyedia pemilik sesi ini.',
    PANITIA_SAJA: 'Hanya panitia yang dapat mengirim jawaban atau pesan di chat ini.',
    TANYA_NOT_FOUND: 'Pertanyaan yang dibalas tidak ditemukan.',
    SUDAH_DIJAWAB: 'Pertanyaan ini sudah dijawab.',
    CHAT_BELUM_SIAP: 'Fitur chat belum siap dipakai. Hubungi administrator.',
} as const;

/** Batas panjang satu pesan (karakter). */
export const PESAN_MAX = 2000;

/** Keadaan chat sebuah sesi: aktif hanya untuk E-Beauty Contest yang sedang berlangsung. */
export type ChatState = 'aktif' | 'belum' | 'selesai' | 'dibatalkan' | 'tidak_tersedia';

/** Tentukan keadaan chat dari metode + status sesi (metode `hybrid` = E-Beauty Contest). */
export function chatState(metode: unknown, status: unknown): ChatState {
    if (String(metode ?? '') !== 'hybrid') return 'tidak_tersedia';
    switch (String(status ?? '')) {
        case 'berlangsung':
            return 'aktif';
        case 'selesai':
            return 'selesai';
        case 'dibatalkan':
            return 'dibatalkan';
        default:
            return 'belum';
    }
}

/** Tolak kirim pesan bila chat sesi tidak aktif (galat ramah pengguna). */
export function assertChatTerbuka(metode: unknown, status: unknown): void {
    const st = chatState(metode, status);
    if (st === 'aktif') return;
    if (st === 'belum') throw errValidate(BC_CHAT_MSG.BELUM_DIMULAI);
    if (st === 'selesai') throw errValidate(BC_CHAT_MSG.SUDAH_SELESAI);
    if (st === 'dibatalkan') throw errValidate(BC_CHAT_MSG.DIBATALKAN);
    throw errValidate(BC_CHAT_MSG.TIDAK_TERSEDIA);
}

/** Teks pesan: wajib terisi (setelah trim) dan tidak melebihi batas. */
export function normalizePesan(value: unknown): string {
    const s = String(value ?? '').trim();
    if (s === '') throw errValidate(BC_CHAT_MSG.PESAN_REQUIRED);
    if (s.length > PESAN_MAX) throw errValidate(BC_CHAT_MSG.PESAN_TERLALU_PANJANG);
    return s;
}

/** Jenis berkas yang boleh dilihat penyedia di ruang (berita acara & berkas internal disembunyikan). */
export const BERKAS_JENIS_PENYEDIA = ['paparan', 'materi', 'lampiran'] as const;
