import { errValidate } from './fwUserFacingErrors.js';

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
    VENDOR_ONLY: 'Fitur ini hanya untuk penyedia.',
    BUKAN_PESERTA: 'Hanya penyedia peserta pengadaan ini yang dapat mengajukan sanggah.',
    SUDAH_ADA: 'Anda sudah memiliki sanggah yang sedang diproses.',
    OWN_ONLY: 'Anda hanya dapat mengelola data penyedia Anda sendiri.',
    STATUS_FILTER: 'Status tidak dikenal.',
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

/** Jenis dokumen sanggah yang lazim (penyedia memilih dari daftar ini). */
export const SANGGAH_JENIS = ['Surat Sanggah', 'Bukti Pendukung', 'Surat Kuasa', 'Lainnya'] as const;

/** Jenis dokumen penyedia: dari daftar lazim, selain itu "Lainnya". */
export function pilihJenis(v: unknown): string {
    const s = String(v ?? '').trim();
    return (SANGGAH_JENIS as readonly string[]).includes(s) ? s : 'Lainnya';
}

/** Status tahap masa sanggah yang dapat difilter pada daftar. */
export const MASA_FILTER_STATUS = ['pending', 'ongoing', 'closed', 'skipped'] as const;

/** Kolom urut daftar (whitelist → kolom SQL). */
export const MASA_SORT_COLUMNS = {
    paket: 'p.paket_judul',
    kode: 'p.paket_kode',
    status: 'pt.paket_tahap_status',
    dibuka: 'pt.paket_tahap_dibuka_pada',
    tahun: 'p.tahun_anggaran',
} as const;

/** Urutan daftar: kunci whitelist + arah; tidak dikenal → null (urutan default). */
export function resolveMasaSort(field: unknown, order: unknown): { column: string; dir: 'asc' | 'desc' } | null {
    const key = String(field ?? '').trim().toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(MASA_SORT_COLUMNS, key)) {
        return null;
    }
    const dir = String(order ?? '').trim().toLowerCase() === 'desc' ? 'desc' : 'asc';
    return { column: MASA_SORT_COLUMNS[key as keyof typeof MASA_SORT_COLUMNS], dir };
}

/** Filter status tahap: kosong → semua; nilai asing → galat pengguna. */
export function parseMasaStatus(value: unknown): (typeof MASA_FILTER_STATUS)[number] | '' {
    const v = String(value ?? '').trim().toLowerCase();
    if (v === '') {
        return '';
    }
    if (!(MASA_FILTER_STATUS as readonly string[]).includes(v)) {
        throw errValidate(SGH_MSG.STATUS_FILTER);
    }
    return v as (typeof MASA_FILTER_STATUS)[number];
}

/** Hitung paket per status tahap (semua status selalu ada). */
export function foldMasaCounts(rows: { status: string | null; c: number | string }[]): Record<string, number> {
    const out: Record<string, number> = { pending: 0, ongoing: 0, closed: 0, skipped: 0 };
    for (const r of rows) {
        if (r.status && r.status in out) {
            out[r.status] += Number(r.c);
        }
    }
    return out;
}

/** Penyedia boleh mengajukan sanggah: masa berjalan, peserta pengadaan, dan tidak ada sanggah aktif. */
export function canAjukanSanggah(opts: { masaBerjalan: boolean; peserta: boolean; adaAktif: boolean }): boolean {
    return opts.masaBerjalan && opts.peserta && !opts.adaAktif;
}

/** Panitia boleh mencatat sanggah baru hanya selama masa sanggah berjalan. */
export function canCatatSanggah(tahapStatus: unknown): boolean {
    return String(tahapStatus ?? '') === 'ongoing';
}
