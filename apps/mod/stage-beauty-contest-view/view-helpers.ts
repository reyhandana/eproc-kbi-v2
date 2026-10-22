/** Pesan pengguna modul detail sesi beauty contest. */
export const VIEW_MSG = {
    REQUIRED: 'Pilih sesi beauty contest yang ingin dilihat.',
    NOT_FOUND: 'Sesi beauty contest tidak ditemukan.',
} as const;

/** Label metode pelaksanaan sesi. */
export const METODE_LABEL: Record<string, string> = { offline: 'Onsite', online: 'Online', hybrid: 'E-Beauty Contest' };

/** Cuplikan penilaian di berita acara (bentuk bersih untuk tampilan). */
export type RingkasanBaView = {
    penyedia: string;
    kehadiran: string;
    waktu_hadir: string | null;
    skor: number | null;
    catatan: string;
};

/** Ubah kolom JSON (objek atau string JSON) menjadi objek; selain itu objek kosong. */
function asObject(raw: unknown): Record<string, unknown> {
    let v = raw;
    if (typeof v === 'string') {
        try {
            v = JSON.parse(v);
        } catch {
            return {};
        }
    }
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

/** Cuplikan penilaian dari kolom JSON berita acara, hanya field yang dipakai tampilan. */
export function ringkasanBaView(raw: unknown): RingkasanBaView {
    const o = asObject(raw);
    const skor = o.skor == null || o.skor === '' ? null : Number(o.skor);
    return {
        penyedia: String(o.penyedia ?? '-'),
        kehadiran: String(o.kehadiran ?? ''),
        waktu_hadir: o.waktu_hadir ? String(o.waktu_hadir) : null,
        skor: skor !== null && Number.isFinite(skor) ? skor : null,
        catatan: String(o.catatan ?? ''),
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
