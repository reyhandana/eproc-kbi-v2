import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Pesan pengguna berita acara aanwijzing. */
export const BA_MSG = {
    SESI_BELUM_DITUTUP: 'Berita acara E-Aanwijzing dapat dibuat setelah sesi ditutup.',
    SESI_BELUM_SELESAI: 'Berita acara dapat dibuat setelah sesi aanwijzing selesai.',
    MEETING_TIDAK_VALID: 'Berita acara tidak dapat dibuat karena aanwijzing sudah dibatalkan.',
    TEMPAT_REQUIRED: 'Tempat pelaksanaan wajib diisi.',
    BUTIR_INVALID: 'Setiap pertanyaan harus disertai jawaban.',
    BUTIR_TERLALU_BANYAK: 'Jumlah pertanyaan dan jawaban terlalu banyak (maksimal 100).',
    TEKS_TERLALU_PANJANG: 'Teks terlalu panjang. Ringkas isian Anda.',
    RIWAYAT_BELUM_SIAP: 'Fitur berita acara belum siap dipakai. Hubungi administrator.',
} as const;

/** Batas panjang isian bebas (karakter). */
export const BA_TEKS_MAX = 5000;
/** Batas jumlah butir tanya-jawab manual. */
export const BA_BUTIR_MAX = 100;

/** Metode E-Aanwijzing (ruang chat) — selain itu offline/online diisi manual lewat form. */
export function isEAanwijzing(metode: unknown): boolean {
    return String(metode ?? '') === 'hybrid';
}

/** Butir tanya-jawab manual hasil normalisasi. */
export type BaButirInput = { penyedia: string; pertanyaan: string; jawaban: string };
/** Tanda kehadiran peserta oleh admin (offline/online). */
export type BaPesertaInput = { vendor_id: string; hadir: boolean };

/** Isian form berita acara yang sudah divalidasi. */
export type BaInput = {
    nomor: string;
    tempat: string;
    pembahasan: string;
    kesimpulan: string;
    /** Offline/online: butir tulisan sendiri. */
    butirManual: BaButirInput[];
    /** E-Aanwijzing: id butir forum yang dimasukkan. */
    forumIds: string[];
    /** Offline/online: kehadiran per penyedia. */
    peserta: BaPesertaInput[];
};

/** Teks opsional terpangkas; galat bila melebihi batas. */
function teks(v: unknown, max = BA_TEKS_MAX): string {
    const s = String(v ?? '').trim();
    if (s.length > max) throw errValidate(BA_MSG.TEKS_TERLALU_PANJANG);
    return s;
}

/** Validasi + normalisasi isian form menurut jenis aanwijzing. */
export function normalizeBaInput(params: Record<string, unknown>, eAanwijzing: boolean): BaInput {
    const tempat = teks(params.tempat, 500);
    if (!eAanwijzing && tempat === '') throw errValidate(BA_MSG.TEMPAT_REQUIRED);

    const butirRaw = Array.isArray(params.butir) ? (params.butir as Record<string, unknown>[]) : [];
    if (butirRaw.length > BA_BUTIR_MAX) throw errValidate(BA_MSG.BUTIR_TERLALU_BANYAK);
    const butirManual: BaButirInput[] = [];
    if (!eAanwijzing) {
        for (const b of butirRaw) {
            const pertanyaan = teks(b?.pertanyaan, 2000);
            const jawaban = teks(b?.jawaban, 4000);
            // Baris kosong total diabaikan; separuh terisi = galat.
            if (pertanyaan === '' && jawaban === '') continue;
            if (pertanyaan === '' || jawaban === '') throw errValidate(BA_MSG.BUTIR_INVALID);
            butirManual.push({ penyedia: teks(b?.penyedia, 255), pertanyaan, jawaban });
        }
    }

    const forumIds = eAanwijzing && Array.isArray(params.forum_ids) ? [...new Set((params.forum_ids as unknown[]).map((x) => String(x ?? '').trim()).filter(Boolean))] : [];
    if (forumIds.length > BA_BUTIR_MAX) throw errValidate(BA_MSG.BUTIR_TERLALU_BANYAK);

    const pesertaRaw = !eAanwijzing && Array.isArray(params.peserta) ? (params.peserta as Record<string, unknown>[]) : [];
    const peserta = pesertaRaw
        .map((p) => ({ vendor_id: String(p?.vendor_id ?? '').trim(), hadir: p?.hadir === true || p?.hadir === 'true' || p?.hadir === 1 }))
        .filter((p) => p.vendor_id !== '');

    return {
        nomor: teks(params.nomor, 100),
        tempat,
        pembahasan: teks(params.pembahasan),
        kesimpulan: teks(params.kesimpulan),
        butirManual,
        forumIds,
        peserta,
    };
}

/** Nomor berita acara bawaan dari nomor aanwijzing. */
export function defaultNomorBa(nomorAanwijzing: unknown, aanwijzingId: string): string {
    const n = String(nomorAanwijzing ?? '').trim();
    return n !== '' ? `BA/${n}` : `BA/AANWIJZING/${aanwijzingId.slice(0, 8).toUpperCase()}`;
}

/** Tanggal panjang bahasa Indonesia (zona WIB), mis. "Kamis, 22 Oktober 2026". */
export function tanggalLabelId(v: unknown): string {
    const d = v ? new Date(String(v)) : new Date();
    if (Number.isNaN(d.getTime())) return '-';
    return new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(d);
}
