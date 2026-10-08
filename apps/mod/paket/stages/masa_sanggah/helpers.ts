import { errValidate } from '../../../_shared/fwUserFacingErrors.js';

/** Pesan pengguna masa sanggah di Detail Paket. */
export const SGH_MSG = {
    NOT_AVAILABLE: 'Data sanggah belum tersedia. Hubungi administrator.',
    TAHAP_NOT_FOUND: 'Tahap masa sanggah tidak ditemukan.',
    STAFF_ONLY: 'Fitur ini hanya untuk panitia pengadaan.',
    REQUIRED: 'Lengkapi isian yang wajib.',
    BUKAN_MASA: 'Sanggah baru hanya dapat dicatat selama masa sanggah berjalan.',
    VENDOR_BUKAN_PESERTA: 'Penyedia yang dipilih bukan peserta pengadaan ini.',
    ALASAN_REQUIRED: 'Alasan sanggah wajib diisi.',
    NOT_FOUND: 'Data sanggah tidak ditemukan.',
    TERKUNCI: 'Sanggah sudah diputuskan, data tidak dapat diubah.',
    STATUS_INVALID: 'Keputusan sanggah tidak dikenal.',
    TINDAK_LANJUT: 'Keterangan keputusan wajib diisi untuk sanggah diterima atau ditolak.',
    DOKUMEN_JENIS: 'Jenis dokumen sanggah wajib diisi.',
    DOKUMEN_TANGGAL: 'Tanggal dokumen tidak valid.',
    DOKUMEN_NOT_FOUND: 'Dokumen sanggah tidak ditemukan.',
    SUDAH_ADA_KONTRAK: 'Paket sudah memiliki kontrak, penetapan pemenang tidak dapat dibatalkan.',
} as const;

/** Keputusan yang dapat dipilih panitia (diproses = mulai ditinjau). */
export const KEPUTUSAN = ['diproses', 'diterima', 'ditolak'] as const;
/** Label status sanggah untuk pengguna. */
export const SANGGAH_LABEL: Record<string, string> = { diajukan: 'Diajukan', diproses: 'Sedang ditinjau', diterima: 'Diterima (sesuai)', ditolak: 'Ditolak (tidak sesuai)' };

/** Sanggah masih dapat diubah (belum diterima/ditolak). */
export function bisaDiubah(status: unknown): boolean {
    return ['diajukan', 'diproses'].includes(String(status ?? 'diajukan'));
}

/** Alasan sanggah wajib (trim, maks 4000 karakter). */
export function parseAlasan(v: unknown): string {
    const s = String(v ?? '').trim();
    if (s === '') {
        throw errValidate(SGH_MSG.ALASAN_REQUIRED);
    }
    return s.slice(0, 4000);
}

/** Keputusan hasil normalisasi. */
export type Keputusan = { status: (typeof KEPUTUSAN)[number]; tindak_lanjut: string | null; batalkan_penetapan: boolean };

/** Validasi keputusan: status dikenal; diterima/ditolak wajib beralasan; pembatalan penetapan hanya untuk diterima. */
export function parseKeputusan(p: Record<string, unknown>): Keputusan {
    const status = String(p.status ?? '').trim().toLowerCase();
    if (!(KEPUTUSAN as readonly string[]).includes(status)) {
        throw errValidate(SGH_MSG.STATUS_INVALID);
    }
    const tl = String(p.tindak_lanjut ?? '').trim();
    if ((status === 'diterima' || status === 'ditolak') && tl === '') {
        throw errValidate(SGH_MSG.TINDAK_LANJUT);
    }
    const batal = p.batalkan_penetapan === true || p.batalkan_penetapan === 'true' || p.batalkan_penetapan === 1 || p.batalkan_penetapan === '1';
    return { status: status as Keputusan['status'], tindak_lanjut: tl === '' ? null : tl.slice(0, 4000), batalkan_penetapan: status === 'diterima' && batal };
}

/** Data dokumen sanggah hasil normalisasi. */
export type DataDokumen = { jenis: string; nama: string | null; nomor: string | null; tanggal: Date | null };

/** Validasi dokumen sanggah: jenis wajib; nomor/nama opsional; tanggal opsional tetapi harus valid. */
export function parseDokumen(p: Record<string, unknown>): DataDokumen {
    const jenis = String(p.jenis ?? '').trim();
    if (jenis === '') {
        throw errValidate(SGH_MSG.DOKUMEN_JENIS);
    }
    const tglRaw = String(p.tanggal ?? '').trim();
    let tanggal: Date | null = null;
    if (tglRaw !== '') {
        tanggal = new Date(tglRaw);
        if (Number.isNaN(tanggal.getTime())) {
            throw errValidate(SGH_MSG.DOKUMEN_TANGGAL);
        }
    }
    const opt = (v: unknown, max: number) => {
        const s = String(v ?? '').trim();
        return s === '' ? null : s.slice(0, max);
    };
    return { jenis: jenis.slice(0, 100), nama: opt(p.nama, 255), nomor: opt(p.nomor, 100), tanggal };
}

/** Hitung sanggah per status (semua status selalu ada); baris dengan status sama dijumlahkan. */
export function hitungStatus(rows: { status: string; c: number | string }[]): Record<string, number> {
    const out: Record<string, number> = { diajukan: 0, diproses: 0, diterima: 0, ditolak: 0 };
    for (const r of rows) {
        if (r.status in out) {
            out[r.status] += Number(r.c);
        }
    }
    return out;
}
