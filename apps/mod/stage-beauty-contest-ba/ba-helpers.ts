import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Pesan pengguna berita acara beauty contest. */
export const BA_MSG = {
    SESI_BELUM_SELESAI: 'Berita acara dapat dibuat setelah sesi ditandai selesai.',
    SESI_DIBATALKAN: 'Berita acara tidak dapat dibuat karena sesi sudah dibatalkan.',
    SESI_REQUIRED: 'Pilih sesi beauty contest terlebih dahulu.',
    SESI_NOT_FOUND: 'Sesi beauty contest tidak ditemukan.',
    TEMPAT_REQUIRED: 'Tempat pelaksanaan wajib diisi.',
    TEKS_TERLALU_PANJANG: 'Teks terlalu panjang. Ringkas isian Anda.',
    RIWAYAT_BELUM_SIAP: 'Fitur berita acara belum siap dipakai. Hubungi administrator.',
} as const;

/** Batas panjang isian bebas (karakter). */
export const BA_TEKS_MAX = 5000;

/** Status sesi yang boleh dibuatkan berita acara (harus sudah ditandai selesai). */
export const BA_STATUS_BOLEH = ['selesai'] as const;

/** Isian form berita acara yang sudah divalidasi. */
export type BaInput = { nomor: string; tempat: string; pembahasan: string; kesimpulan: string };

/** Teks opsional terpangkas; galat bila melebihi batas. */
function teks(v: unknown, max = BA_TEKS_MAX): string {
    const s = String(v ?? '').trim();
    if (s.length > max) throw errValidate(BA_MSG.TEKS_TERLALU_PANJANG);
    return s;
}

/** Validasi + normalisasi isian form berita acara. */
export function normalizeBaInput(params: Record<string, unknown>): BaInput {
    const tempat = teks(params.tempat, 500);
    if (tempat === '') throw errValidate(BA_MSG.TEMPAT_REQUIRED);
    return { nomor: teks(params.nomor, 100), tempat, pembahasan: teks(params.pembahasan), kesimpulan: teks(params.kesimpulan) };
}

/** Status sesi → apakah berita acara boleh dibuat; alasan pengguna bila tidak. */
export function bolehDibuat(status: unknown): { ok: boolean; alasan: string | null } {
    const s = String(status ?? '');
    if (s === 'dibatalkan') return { ok: false, alasan: BA_MSG.SESI_DIBATALKAN };
    if ((BA_STATUS_BOLEH as readonly string[]).includes(s)) return { ok: true, alasan: null };
    return { ok: false, alasan: BA_MSG.SESI_BELUM_SELESAI };
}

/** Nomor berita acara bawaan dari nomor sesi. */
export function defaultNomorBa(nomorSesi: unknown, sesiId: string): string {
    const n = String(nomorSesi ?? '').trim();
    return n !== '' ? `BA/${n}` : `BA/BEAUTY-CONTEST/${sesiId.slice(0, 8).toUpperCase()}`;
}

/** Label kehadiran penyedia untuk dokumen. */
export function kehadiranLabel(status: unknown): string {
    const m: Record<string, string> = { hadir: 'Hadir', menunggu: 'Menunggu verifikasi', tidak_hadir: 'Tidak hadir', ditolak: 'Ditolak' };
    return m[String(status ?? '')] ?? 'Belum presensi';
}

/** Tanggal panjang bahasa Indonesia (zona WIB), mis. "Kamis, 22 Oktober 2026". */
export function tanggalLabelId(v: unknown): string {
    const d = v ? new Date(String(v)) : new Date();
    if (Number.isNaN(d.getTime())) return '-';
    return new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(d);
}

/** Tanggal + jam singkat WIB, mis. "22 Okt 2026 10.00"; '-' bila kosong/tidak valid. */
export function waktuLabelId(v: unknown): string {
    if (!v) return '-';
    const d = new Date(String(v));
    if (Number.isNaN(d.getTime())) return '-';
    return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).format(d);
}
