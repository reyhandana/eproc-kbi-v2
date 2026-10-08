import { errValidate } from '../../../_shared/fwUserFacingErrors.js';

/** Pesan pengguna pemeriksaan SPH. */
export const PNW_MSG = {
    TAHAP_NOT_FOUND: 'Tahap pemasukan SPH tidak ditemukan.',
    NOT_AVAILABLE: 'Data pemasukan SPH belum tersedia. Hubungi administrator.',
    REQUIRED_FIELD: 'Lengkapi isian yang wajib.',
    STAFF_ONLY: 'Fitur ini hanya untuk panitia pengadaan.',
    NO_SUBMISSION: 'Penyedia ini belum mengirim penawaran.',
    SEALED: 'Penawaran masih tersegel. Tutup ronde lalu buka penawaran terlebih dahulu.',
    NO_CLOSED_RONDE: 'Belum ada ronde yang ditutup. Tutup ronde di e-Bidding sebelum membuka penawaran.',
    LOCKED: 'Penawaran sudah ditandai lengkap. Batalkan keputusan terlebih dahulu bila perlu mengubah.',
    STATUS_INVALID: 'Status tidak dikenal.',
    ALASAN_REQUIRED: 'Alasan wajib diisi untuk revisi atau penolakan.',
    DOKUMEN_BELUM: 'Semua dokumen penawaran harus terverifikasi sebelum ditandai lengkap.',
    HARGA_BELUM: 'Harga penawaran belum diisi.',
    DOKUMEN_NOT_FOUND: 'Dokumen penawaran tidak ditemukan.',
    HARGA_INVALID: 'Harga harus berupa angka nol atau lebih.',
    TKDN_INVALID: 'Nilai TKDN harus antara 0 dan 100.',
    RINCIAN_NAMA: 'Nama item rincian wajib diisi.',
    RINCIAN_INVALID: 'Jumlah dan harga satuan rincian harus berupa angka nol atau lebih.',
    RINCIAN_BANYAK: 'Rincian terlalu banyak (maksimal 500 baris).',
} as const;

/** Keputusan pemeriksaan yang dapat dipilih panitia ("menunggu" = batalkan keputusan). */
export const PEMERIKSAAN_STATUS = ['menunggu', 'lengkap', 'tidak_lengkap', 'revisi'] as const;
/** Hasil verifikasi dokumen. */
export const DOKUMEN_STATUS = ['menunggu', 'terverifikasi', 'ditolak'] as const;
/** Status tahap SPH untuk daftar. */
export const TAHAP_SPH_STATUS = ['belum', 'diperiksa', 'selesai'] as const;

/** Kolom urut daftar tahap (whitelist → kolom hasil query). */
const SORT_COLUMNS = { paket: 'paket_judul', kode: 'paket_kode', tahun: 'tahun_anggaran', masuk: 'penyedia_masuk', hps: 'paket_hps' } as const;

/** Urutan daftar: kunci whitelist + arah; tidak dikenal → null. */
export function resolveSphSort(field: unknown, order: unknown): { column: string; dir: 'asc' | 'desc' } | null {
    const key = String(field ?? '').trim().toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(SORT_COLUMNS, key)) {
        return null;
    }
    return { column: SORT_COLUMNS[key as keyof typeof SORT_COLUMNS], dir: String(order ?? '').trim().toLowerCase() === 'desc' ? 'desc' : 'asc' };
}

/** Persen penawaran terhadap HPS (2 desimal); null bila salah satu kosong/HPS nol. */
export function persenDariHps(harga: unknown, hps: unknown): number | null {
    if (harga === null || harga === undefined || hps === null || hps === undefined) {
        return null;
    }
    const h = Number(harga);
    const p = Number(hps);
    if (!Number.isFinite(h) || !Number.isFinite(p) || p <= 0) {
        return null;
    }
    return Math.round((h / p) * 10000) / 100;
}

/** Subtotal = qty × harga satuan (2 desimal). */
export function hitungSubtotal(qty: number, hargaSatuan: number): number {
    return Math.round(qty * hargaSatuan * 100) / 100;
}

/** Baris rincian ternormalisasi. */
export type RincianRow = {
    paket_item_id: string | null;
    nama: string;
    spesifikasi: string | null;
    wilayah: string | null;
    qty: number;
    satuan: string | null;
    harga_satuan: number;
    subtotal: number;
    urutan: number;
};

/** Validasi + normalisasi rincian dari payload (subtotal dihitung server). */
export function parseRincian(raw: unknown): RincianRow[] {
    if (!Array.isArray(raw)) {
        return [];
    }
    if (raw.length > 500) {
        throw errValidate(PNW_MSG.RINCIAN_BANYAK);
    }
    return raw.map((r, i) => {
        const o = (r ?? {}) as Record<string, unknown>;
        const nama = String(o.nama ?? '').trim();
        if (nama === '') {
            throw errValidate(PNW_MSG.RINCIAN_NAMA);
        }
        const qty = Number(o.qty ?? 0);
        const harga = Number(o.harga_satuan ?? 0);
        if (!Number.isFinite(qty) || !Number.isFinite(harga) || qty < 0 || harga < 0) {
            throw errValidate(PNW_MSG.RINCIAN_INVALID);
        }
        const opt = (v: unknown, max: number) => {
            const s = String(v ?? '').trim();
            return s === '' ? null : s.slice(0, max);
        };
        const itemId = String(o.paket_item_id ?? '').trim();
        return {
            paket_item_id: itemId === '' ? null : itemId,
            nama: nama.slice(0, 255),
            spesifikasi: opt(o.spesifikasi, 4000),
            wilayah: opt(o.wilayah, 120),
            qty,
            satuan: opt(o.satuan, 64),
            harga_satuan: harga,
            subtotal: hitungSubtotal(qty, harga),
            urutan: i + 1,
        };
    });
}

/** Total semua subtotal rincian. */
export function totalRincian(rows: { subtotal: number | string }[]): number {
    return Math.round(rows.reduce((a, r) => a + Number(r.subtotal), 0) * 100) / 100;
}

/** Selisih total rincian terhadap harga penawaran (toleransi Rp 1). */
export function cekSelisih(total: number, harga: number | null): { sesuai: boolean; selisih: number | null } {
    if (harga === null || harga === undefined) {
        return { sesuai: false, selisih: null };
    }
    const selisih = Math.round((total - Number(harga)) * 100) / 100;
    return { sesuai: Math.abs(selisih) <= 1, selisih };
}

/** Harga opsional ≥ 0. */
export function parseHarga(value: unknown): number | null {
    if (value === null || value === undefined || String(value).trim() === '') {
        return null;
    }
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) {
        throw errValidate(PNW_MSG.HARGA_INVALID);
    }
    return n;
}

/** TKDN opsional 0–100. */
export function parseTkdn(value: unknown): number | null {
    if (value === null || value === undefined || String(value).trim() === '') {
        return null;
    }
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || n > 100) {
        throw errValidate(PNW_MSG.TKDN_INVALID);
    }
    return n;
}

/** Status tahap SPH dari jumlah penyedia masuk dan yang sudah lengkap. */
export function statusTahapSph(masuk: number, lengkap: number): (typeof TAHAP_SPH_STATUS)[number] {
    if (masuk <= 0) {
        return 'belum';
    }
    return lengkap >= masuk ? 'selesai' : 'diperiksa';
}

/** Keputusan revisi/tidak lengkap wajib beralasan. */
export function requireAlasanKeputusan(status: string, alasan: string): void {
    if ((status === 'revisi' || status === 'tidak_lengkap') && alasan.trim() === '') {
        throw errValidate(PNW_MSG.ALASAN_REQUIRED);
    }
}

/** Dokumen yang ditolak wajib beralasan. */
export function requireAlasanDokumen(status: string, alasan: string): void {
    if (status === 'ditolak' && alasan.trim() === '') {
        throw errValidate(PNW_MSG.ALASAN_REQUIRED);
    }
}

/** Boleh ditandai lengkap: semua dokumen terverifikasi dan harga terisi. */
export function bolehLengkap(dokumenStatus: string[], harga: number | null): { ok: boolean; alasan: string | null } {
    if (harga === null || harga === undefined) {
        return { ok: false, alasan: PNW_MSG.HARGA_BELUM };
    }
    if (dokumenStatus.some((s) => s !== 'terverifikasi')) {
        return { ok: false, alasan: PNW_MSG.DOKUMEN_BELUM };
    }
    return { ok: true, alasan: null };
}

/** Samarkan data penawaran bila tersegel: harga, TKDN, persen, dan tautan dokumen disembunyikan. */
export function maskTersegel<T extends Record<string, unknown>>(row: T, disegel: boolean): T & { terbuka: boolean } {
    if (!disegel) {
        return { ...row, terbuka: true };
    }
    return { ...row, harga: null, tkdn: null, persen_hps: null, terbuka: false } as T & { terbuka: boolean };
}
