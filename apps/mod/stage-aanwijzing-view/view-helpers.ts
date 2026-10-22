/** Pesan pengguna modul detail sesi aanwijzing. */
export const VIEW_MSG = {
    REQUIRED: 'Pilih sesi aanwijzing yang ingin dilihat.',
    NOT_FOUND: 'Sesi aanwijzing tidak ditemukan.',
} as const;

/** Label metode aanwijzing. */
export const METODE_LABEL: Record<string, string> = { offline: 'Tatap muka', online: 'Daring', hybrid: 'E-Aanwijzing' };

/** Butir tanya-jawab di berita acara (bentuk bersih untuk tampilan). */
export type ButirView = { penyedia: string; pertanyaan: string; jawaban: string };

/** Peserta di berita acara (bentuk bersih untuk tampilan). */
export type PesertaView = { nama: string; hadir: boolean };

/** Ubah kolom JSON (array atau string JSON) menjadi array objek; selain itu array kosong. */
function asArray(raw: unknown): Record<string, unknown>[] {
    let v = raw;
    if (typeof v === 'string') {
        try {
            v = JSON.parse(v);
        } catch {
            return [];
        }
    }
    return Array.isArray(v) ? (v.filter((x) => x && typeof x === 'object') as Record<string, unknown>[]) : [];
}

/** Butir berita acara dari kolom JSON, hanya field yang dipakai tampilan. */
export function butirView(raw: unknown): ButirView[] {
    return asArray(raw).map((x) => ({
        penyedia: String(x.penyedia ?? '-'),
        pertanyaan: String(x.pertanyaan ?? ''),
        jawaban: String(x.jawaban ?? ''),
    }));
}

/** Peserta berita acara dari kolom JSON, hanya field yang dipakai tampilan. */
export function pesertaView(raw: unknown): PesertaView[] {
    return asArray(raw).map((x) => ({ nama: String(x.nama ?? '-'), hadir: x.hadir === true }));
}

/** Hitung kehadiran dari baris undangan (status presensi per penyedia; kosong = belum presensi). */
export function ringkasKehadiran(rows: { status?: unknown }[]): { total: number; hadir: number; menunggu: number; tidak_hadir: number } {
    const st = (r: { status?: unknown }) => String(r.status ?? '');
    return {
        total: rows.length,
        hadir: rows.filter((r) => st(r) === 'hadir').length,
        menunggu: rows.filter((r) => st(r) === 'menunggu').length,
        tidak_hadir: rows.filter((r) => st(r) === 'tidak_hadir' || st(r) === 'ditolak').length,
    };
}

/** Durasi (menit, dibulatkan) antara dua waktu; null bila salah satu kosong/tidak valid atau terbalik. */
export function durasiMenit(dari: unknown, sampai: unknown): number | null {
    if (!dari || !sampai) return null;
    const a = new Date(dari as string | number | Date).getTime();
    const b = new Date(sampai as string | number | Date).getTime();
    if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return null;
    return Math.round((b - a) / 60000);
}
