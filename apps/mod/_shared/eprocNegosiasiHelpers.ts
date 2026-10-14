import { errValidate } from './fwUserFacingErrors.js';

/** Pesan pengguna detail negosiasi. */
export const NEGO_MSG = {
    NOT_AVAILABLE: 'Data negosiasi belum tersedia. Hubungi administrator.',
    TAHAP_NOT_FOUND: 'Tahap klarifikasi/negosiasi tidak ditemukan.',
    STAFF_ONLY: 'Fitur ini hanya untuk panitia pengadaan.',
    REQUIRED: 'Lengkapi isian yang wajib.',
    LOCKED: 'Berita acara sudah diajukan, data negosiasi tidak dapat diubah.',
    HARGA_WAJIB: 'Harga setelah negosiasi wajib diisi.',
    ANGKA_INVALID: 'Angka harus berupa nilai nol atau lebih.',
    WAKTU_INVALID: 'Tanggal yang diisi tidak valid.',
    ENUM_INVALID: 'Pilihan tidak dikenal.',
    PAJAK_INVALID: 'Pilihan pajak tidak dikenal.',
    NEGO_NOT_FOUND: 'Data negosiasi tidak ditemukan.',
    BA_BELUM: 'Unggah berkas berita acara terlebih dahulu.',
    BA_SUDAH: 'Berita acara sudah diajukan.',
    PESERTA_NOT_FOUND: 'Penyedia tidak ditemukan pada paket ini.',
    RONDE_INVALID: 'Ronde berikutnya harus berurutan dari ronde terakhir.',
    BA_URL_INVALID: 'Berkas berita acara tidak valid. Unggah ulang berkas.',
    APPROVAL_BELUM: 'Matriks persetujuan berita acara belum disiapkan. Hubungi administrator, data negosiasi belum dikunci.',
} as const;

/** Status penyedia pada tahap negosiasi (dipetakan dari acuan: Tidak Hadir / Ditunda / Ke Tahap Selanjutnya). */
export const NEGO_STATUS = ['menunggu', 'tidak_hadir', 'ditunda', 'lanjut'] as const;
export const NEGO_STATUS_LABEL: Record<string, string> = { menunggu: 'Menunggu', tidak_hadir: 'Tidak hadir', ditunda: 'Ditunda', lanjut: 'Ke tahap selanjutnya' };

/** Pilihan pajak (PPN/PPh) sesuai acuan. */
export const PAJAK_LABEL: Record<number, string> = {
    1: 'Harga termasuk PPN dan tidak termasuk PPh',
    2: 'Harga tidak termasuk PPN dan tidak termasuk PPh',
    3: 'Harga termasuk PPN dan termasuk PPh',
    4: 'Harga tidak termasuk PPN dan termasuk PPh',
};

/** Tipe jangka waktu, satuan ikatan, dan tipe hari pekerjaan. */
export const JANGKA_TIPE = ['ikatan_kerja_sama', 'jangka_waktu_pekerjaan', 'ikatan_jangka'] as const;
export const IKATAN_SATUAN = ['hari', 'bulan', 'tahun'] as const;
export const HARI_TIPE = ['kalender', 'kerja', 'minggu', 'bulan'] as const;

/** Status persetujuan BA yang mengunci data (selaras modul evaluasi). */
const STATUS_BA_TERKUNCI = ['pending_ba', 'approved'];

/** Data negosiasi boleh diubah selama BA belum diajukan/disetujui. */
export function bisaDiubah(statusApproval: unknown): boolean {
    return !STATUS_BA_TERKUNCI.includes(String(statusApproval ?? 'draft'));
}

/** Penghematan: selisih dan persen penawaran → harga setelah nego (null bila tidak dapat dihitung). */
export function hematan(penawaran: unknown, hargaAkhir: unknown): { selisih: number; persen: number } | null {
    if (penawaran === null || penawaran === undefined || hargaAkhir === null || hargaAkhir === undefined) {
        return null;
    }
    const p = Number(penawaran);
    const h = Number(hargaAkhir);
    if (!Number.isFinite(p) || !Number.isFinite(h) || p <= 0) {
        return null;
    }
    return { selisih: Math.round((p - h) * 100) / 100, persen: Math.round(((p - h) / p) * 10000) / 100 };
}

/** Selisih total rincian terhadap harga setelah nego (toleransi Rp 1); null bila harga kosong. */
export function selisihRincian(total: number, hargaAkhir: number | null): { sesuai: boolean; selisih: number | null } {
    if (hargaAkhir === null || hargaAkhir === undefined) {
        return { sesuai: false, selisih: null };
    }
    const selisih = Math.round((total - Number(hargaAkhir)) * 100) / 100;
    return { sesuai: Math.abs(selisih) <= 1, selisih };
}

/** Teks opsional (trim) atau null. */
function opt(v: unknown, max = 4000): string | null {
    const s = String(v ?? '').trim();
    return s === '' ? null : s.slice(0, max);
}

/** Angka opsional ≥ 0; kosong → null. */
function num(v: unknown): number | null {
    if (v === null || v === undefined || String(v).trim() === '') {
        return null;
    }
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) {
        throw errValidate(NEGO_MSG.ANGKA_INVALID);
    }
    return n;
}

/** Tanggal opsional; kosong → null; tidak valid → galat. */
function tgl(v: unknown): Date | null {
    if (v === null || v === undefined || String(v).trim() === '') {
        return null;
    }
    const d = new Date(String(v));
    if (Number.isNaN(d.getTime())) {
        throw errValidate(NEGO_MSG.WAKTU_INVALID);
    }
    return d;
}

/** Enum opsional dari daftar putih; kosong → null; tidak dikenal → galat. */
function enumOpt<T extends string>(v: unknown, allowed: readonly T[]): T | null {
    const s = String(v ?? '').trim().toLowerCase();
    if (s === '') {
        return null;
    }
    if (!(allowed as readonly string[]).includes(s)) {
        throw errValidate(NEGO_MSG.ENUM_INVALID);
    }
    return s as T;
}

/** Nilai kolom `negosiasi` hasil normalisasi payload detail. */
export type NegoDetail = {
    negosiasi_tanggal_ba: Date | null;
    negosiasi_status: (typeof NEGO_STATUS)[number];
    negosiasi_penawaran: number | null;
    negosiasi_tawar_balik: number | null;
    negosiasi_harga_akhir: number | null;
    pajak_tipe: number | null;
    kontrak_harga_satuan: boolean;
    kontrak_harga_satuan_ket: string | null;
    jangka_waktu_tipe: (typeof JANGKA_TIPE)[number] | null;
    ikatan_jangka_waktu: number | null;
    ikatan_jangka_satuan: (typeof IKATAN_SATUAN)[number] | null;
    ikatan_jangka_sejak: Date | null;
    jangka_waktu_pekerjaan: number | null;
    jangka_waktu_hari_tipe: (typeof HARI_TIPE)[number] | null;
    garansi_tipe: string | null;
    masa_garansi: string | null;
    lingkup_pekerjaan: string | null;
    tata_cara_pembayaran: string | null;
    korespondensi_pic: string | null;
    korespondensi_vendor: string | null;
};

/** Normalisasi + validasi payload detail negosiasi (harga akhir wajib kecuali penyedia tidak hadir). */
export function parseNegoDetail(p: Record<string, unknown>): NegoDetail {
    const status = enumOpt(p.negosiasi_status, NEGO_STATUS) ?? 'menunggu';
    const hargaAkhir = num(p.negosiasi_harga_akhir);
    if (status !== 'tidak_hadir' && hargaAkhir === null) {
        throw errValidate(NEGO_MSG.HARGA_WAJIB);
    }
    const pajakRaw = String(p.pajak_tipe ?? '').trim();
    const pajak = pajakRaw === '' ? null : Number(pajakRaw);
    if (pajak !== null && !Object.prototype.hasOwnProperty.call(PAJAK_LABEL, pajak)) {
        throw errValidate(NEGO_MSG.PAJAK_INVALID);
    }
    const ikatanJumlah = num(p.ikatan_jangka_waktu);
    const pekerjaanJumlah = num(p.jangka_waktu_pekerjaan);
    return {
        negosiasi_tanggal_ba: tgl(p.negosiasi_tanggal_ba),
        negosiasi_status: status,
        negosiasi_penawaran: num(p.negosiasi_penawaran),
        negosiasi_tawar_balik: num(p.negosiasi_tawar_balik),
        negosiasi_harga_akhir: hargaAkhir,
        pajak_tipe: pajak,
        kontrak_harga_satuan: p.kontrak_harga_satuan === true || p.kontrak_harga_satuan === 'true' || p.kontrak_harga_satuan === 1 || p.kontrak_harga_satuan === '1',
        kontrak_harga_satuan_ket: opt(p.kontrak_harga_satuan_ket),
        jangka_waktu_tipe: enumOpt(p.jangka_waktu_tipe, JANGKA_TIPE),
        ikatan_jangka_waktu: ikatanJumlah === null ? null : Math.floor(ikatanJumlah),
        ikatan_jangka_satuan: enumOpt(p.ikatan_jangka_satuan, IKATAN_SATUAN),
        ikatan_jangka_sejak: tgl(p.ikatan_jangka_sejak),
        jangka_waktu_pekerjaan: pekerjaanJumlah === null ? null : Math.floor(pekerjaanJumlah),
        jangka_waktu_hari_tipe: enumOpt(p.jangka_waktu_hari_tipe, HARI_TIPE),
        garansi_tipe: opt(p.garansi_tipe, 120),
        masa_garansi: opt(p.masa_garansi, 120),
        lingkup_pekerjaan: opt(p.lingkup_pekerjaan),
        tata_cara_pembayaran: opt(p.tata_cara_pembayaran),
        korespondensi_pic: opt(p.korespondensi_pic, 255),
        korespondensi_vendor: opt(p.korespondensi_vendor, 255),
    };
}

/** Ronde yang boleh disimpan: ronde yang sudah ada, atau tepat satu setelah ronde terakhir. */
export function rondeBolehDisimpan(ronde: number, rondeTerakhir: number): boolean {
    return Number.isInteger(ronde) && ronde >= 1 && ronde <= rondeTerakhir + 1;
}

/** URL berita acara sah hanya berasal dari unggahan tahap paket ini (`/storage/vendor/nego_{paket_id}/…`). */
export function urlBaSah(url: string, paketId: string): boolean {
    return url.startsWith(`/storage/vendor/nego_${paketId}/`) && !url.includes('..');
}
