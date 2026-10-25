import { isWithinRoundWindow, validateCeilingHarga, validatePerbaikanHarga } from './eprocBiddingRules.js';
import { errValidate } from './fwUserFacingErrors.js';

/** Pesan pengguna pemeriksaan SPH. */
export const PNW_MSG = {
    TAHAP_NOT_FOUND: 'Tahap Bidding tidak ditemukan.',
    NOT_AVAILABLE: 'Data Bidding belum tersedia. Hubungi administrator.',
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

/** Kerahasiaan penawaran: tersegel sampai pembukaan, atau terbuka (live). */
export type BiddingKerahasiaan = 'tersegel' | 'terbuka';

/** Skema amplop (nilai DB): satu_file = 1 amplop, dua_file = 2 amplop. */
export type BiddingSkemaAmplop = 'satu_file' | 'dua_file';

/** Kode metode yang default kerahasiaannya terbuka (alur C / harga satuan). */
const METODE_DEFAULT_TERBUKA = new Set([
    'penunjukan-langsung',
    'penunjukan-langsung-mitra-bisnis',
    'pengadaan-langsung',
]);

/** Kode metode yang default 2 amplop (kompetisi terbuka/terbatas). */
const METODE_DEFAULT_DUA_AMPLOP = new Set(['tender', 'tender-terbatas']);

/** Normalisasi kerahasiaan dari payload/DB. */
export function parseKerahasiaan(raw: unknown): BiddingKerahasiaan {
    return String(raw ?? '').trim() === 'terbuka' ? 'terbuka' : 'tersegel';
}

/** Default kerahasiaan dari kode metode pengadaan (override tetap per paket). */
export function defaultKerahasiaanDariMetode(metodeKode: unknown): BiddingKerahasiaan {
    const k = String(metodeKode ?? '')
        .trim()
        .toLowerCase();
    return METODE_DEFAULT_TERBUKA.has(k) ? 'terbuka' : 'tersegel';
}

/** Default skema amplop dari kode metode (override tetap per paket di Bidding). */
export function defaultSkemaDariMetode(metodeKode: unknown): BiddingSkemaAmplop {
    const k = String(metodeKode ?? '')
        .trim()
        .toLowerCase();
    return METODE_DEFAULT_DUA_AMPLOP.has(k) ? 'dua_file' : 'satu_file';
}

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

/** Pesan pengguna pemasukan penawaran sisi penyedia. */
export const SPH_MSG = {
    RONDE_NOT_FOUND: 'Ronde penawaran tidak ditemukan.',
    BUKAN_PESERTA: 'Anda tidak diikutsertakan pada pemasukan penawaran ini.',
    RONDE_TUTUP: 'Pemasukan penawaran tidak sedang berjalan.',
    DI_LUAR_JENDELA: 'Di luar jendela waktu pemasukan penawaran.',
    WAJIB_DOKUMEN: 'Lampirkan dokumen penawaran (surat penawaran harga).',
    WAJIB_HARGA: 'Isi harga penawaran.',
    DOKUMEN_JENIS: 'Jenis dokumen tidak dikenal.',
    BERKAS_INVALID: 'Berkas tidak valid. Unggah ulang berkas Anda.',
    VENDOR_ONLY: 'Fitur ini hanya untuk penyedia.',
    OWN_ONLY: 'Anda hanya dapat mengelola data penyedia Anda sendiri.',
    STATUS_FILTER: 'Status tidak dikenal.',
    RINCIAN_FILE: 'Berkas rincian harus berformat Excel (.xlsx) atau CSV.',
    RINCIAN_KOSONG: 'Tidak ada baris rincian yang terbaca pada berkas. Pastikan ada kolom "Nama" dan minimal satu baris data.',
    RINCIAN_NOL: 'Isi harga satuan pada rincian sehingga total penawaran lebih dari nol.',
    RINCIAN_BACA: 'Berkas rincian tidak dapat dibaca. Unduh template lalu isi ulang.',
} as const;

/** Jenis dokumen penawaran yang dapat dipilih penyedia. */
export const SPH_DOKUMEN_JENIS = ['sph', 'teknis', 'lainnya'] as const;

/** Bahan keputusan boleh/tidaknya penawaran dikirim. */
export type KirimInput = {
    rondeStatus: string;
    mulai: unknown;
    selesai: unknown;
    pesertaStatus: string | null;
    wajibDokumen: boolean;
    wajibHarga: boolean;
    harga: number | null;
    jumlahDokumen: number;
    ceilingAktif: boolean;
    /** Harga terendah ronde sebelumnya yang sudah ditutup (null = tidak berlaku). */
    hargaTerendahSebelumnya: number | null;
    perbaikanAktif: boolean;
    /** Harga penyedia sendiri di ronde sebelumnya. */
    hargaSayaSebelumnya: number | null;
    now: Date;
};

/** Pemeriksaan pengiriman penawaran: kembalikan pesan galat pertama atau null bila lolos. */
export function evaluasiPengiriman(i: KirimInput): string | null {
    if (i.pesertaStatus !== 'included') return SPH_MSG.BUKAN_PESERTA;
    if (i.rondeStatus !== 'ongoing') return SPH_MSG.RONDE_TUTUP;
    if (!isWithinRoundWindow(i.mulai, i.selesai, i.now)) return SPH_MSG.DI_LUAR_JENDELA;
    if (i.wajibDokumen && i.jumlahDokumen === 0) return SPH_MSG.WAJIB_DOKUMEN;
    if (i.wajibHarga && i.harga === null) return SPH_MSG.WAJIB_HARGA;
    if (i.ceilingAktif && i.harga !== null) {
        const e = validateCeilingHarga(i.harga, i.hargaTerendahSebelumnya);
        if (e) return e;
    }
    if (i.perbaikanAktif && i.harga !== null) {
        const e = validatePerbaikanHarga(i.harga, i.hargaSayaSebelumnya);
        if (e) return e;
    }
    return null;
}

/** Filter status tahap SPH pada daftar: kosong → semua; nilai asing → galat pengguna. */
export function parseSphStatus(value: unknown): (typeof TAHAP_SPH_STATUS)[number] | '' {
    const v = String(value ?? '').trim().toLowerCase();
    if (v === '') {
        return '';
    }
    if (!(TAHAP_SPH_STATUS as readonly string[]).includes(v)) {
        throw errValidate(SPH_MSG.STATUS_FILTER);
    }
    return v as (typeof TAHAP_SPH_STATUS)[number];
}

/** Angka dari sel Excel/CSV: angka murni, atau teks format Indonesia ("1.250.000,50") / internasional ("1,250,000.50"); tidak terbaca → null. */
export function angkaIndo(value: unknown): number | null {
    if (value === null || value === undefined) {
        return null;
    }
    if (typeof value === 'number') {
        return Number.isFinite(value) ? value : null;
    }
    let t = String(value).trim().replace(/^rp\.?\s*/i, '').replace(/\s/g, '');
    if (t === '') {
        return null;
    }
    const koma = t.lastIndexOf(',');
    const titik = t.lastIndexOf('.');
    if (koma >= 0 && titik >= 0) {
        // Pemisah desimal = yang muncul paling akhir; yang lain adalah pemisah ribuan.
        t = koma > titik ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
    } else if (koma >= 0) {
        t = /^\d{1,3}(,\d{3})+$/.test(t) ? t.replace(/,/g, '') : t.replace(',', '.');
    } else if (titik >= 0 && /^\d{1,3}(\.\d{3})+$/.test(t)) {
        t = t.replace(/\./g, '');
    }
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
}

/** Nama kolom template/impor → kunci rincian (huruf kecil, tanpa tanda baca). */
const KOLOM_RINCIAN: Record<string, string> = {
    nama: 'nama', 'nama item': 'nama', item: 'nama', uraian: 'nama', 'nama barang': 'nama', 'nama pekerjaan': 'nama',
    spesifikasi: 'spesifikasi', keterangan: 'spesifikasi',
    wilayah: 'wilayah', lokasi: 'wilayah',
    qty: 'qty', volume: 'qty', kuantitas: 'qty',
    satuan: 'satuan', unit: 'satuan',
    'harga satuan': 'harga_satuan', 'harga satuan rp': 'harga_satuan',
};

/** Sel → teks rapi huruf kecil untuk pencocokan judul kolom. */
function normalJudul(v: unknown): string {
    return String(v ?? '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Baca tabel (baris-baris sel dari Excel/CSV) menjadi baris rincian mentah. Baris judul dicari
 * (30 baris pertama) lewat kolom "Nama"; baris kosong dilewati; batas 500 baris (selaras `parseRincian`).
 */
export function parseTabelRincian(rows: unknown[][]): Record<string, unknown>[] {
    let headerIdx = -1;
    let map: Record<number, string> = {};
    for (let i = 0; i < Math.min(rows.length, 30); i++) {
        const cand: Record<number, string> = {};
        (rows[i] ?? []).forEach((cell, c) => {
            const key = KOLOM_RINCIAN[normalJudul(cell)];
            if (key && !Object.values(cand).includes(key)) {
                cand[c] = key;
            }
        });
        if (Object.values(cand).includes('nama')) {
            headerIdx = i;
            map = cand;
            break;
        }
    }
    if (headerIdx < 0) {
        throw errValidate(SPH_MSG.RINCIAN_KOSONG);
    }
    const out: Record<string, unknown>[] = [];
    for (const row of rows.slice(headerIdx + 1)) {
        const o: Record<string, unknown> = {};
        for (const [c, key] of Object.entries(map)) {
            const raw = (row ?? [])[Number(c)];
            o[key] = key === 'qty' || key === 'harga_satuan' ? (angkaIndo(raw) ?? 0) : String(raw ?? '').trim();
        }
        if (String(o.nama ?? '').trim() === '') {
            continue;
        }
        out.push(o);
        if (out.length > 500) {
            throw errValidate(PNW_MSG.RINCIAN_BANYAK);
        }
    }
    if (out.length === 0) {
        throw errValidate(SPH_MSG.RINCIAN_KOSONG);
    }
    return out;
}

/** Baris CSV sederhana (pemisah koma atau titik koma, tanda kutip ganda) → sel-sel. */
export function parseCsvRincian(text: string): string[][] {
    const bersih = text.replace(/^\uFEFF/, '');
    // Pemisah dipilih dari 30 baris pertama (baris judul bisa tanpa pemisah).
    const contoh = bersih.split('\n').slice(0, 30).join('\n');
    const pemisah = contoh.split(';').length > contoh.split(',').length ? ';' : ',';
    const rows: string[][] = [];
    let cur: string[] = [];
    let cell = '';
    let kutip = false;
    for (let i = 0; i < bersih.length; i++) {
        const ch = bersih[i]!;
        if (kutip) {
            if (ch === '"' && bersih[i + 1] === '"') {
                cell += '"';
                i++;
            } else if (ch === '"') {
                kutip = false;
            } else {
                cell += ch;
            }
        } else if (ch === '"') {
            kutip = true;
        } else if (ch === pemisah) {
            cur.push(cell);
            cell = '';
        } else if (ch === '\n' || ch === '\r') {
            if (ch === '\r' && bersih[i + 1] === '\n') {
                i++;
            }
            cur.push(cell);
            cell = '';
            rows.push(cur);
            cur = [];
        } else {
            cell += ch;
        }
    }
    if (cell !== '' || cur.length > 0) {
        cur.push(cell);
        rows.push(cur);
    }
    return rows;
}
