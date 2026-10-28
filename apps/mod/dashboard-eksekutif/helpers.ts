/** Aturan hitung dashboard eksekutif. Tanpa Knex. */

export const CATATAN_SELISIH =
    'Selisih HPS dan nilai kontrak belum merupakan penghematan yang sudah terealisasi.';

/** Label bulan singkat, indeks 1–12. */
export const BULAN = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/** Kolom urut daftar aktif. Kunci asing diabaikan pemanggil. */
export const LIST_AKTIF_SORT = ['paket_judul', 'paket_hps', 'paket_status', 'paket_tanggal_mulai'] as const;

/** Kolom urut daftar belum berkontrak. */
export const LIST_BELUM_SORT = ['paket_judul', 'nilai', 'penetapan_pada'] as const;

export type ExecFilter = {
    tahun: number;
    tgl_from: string | null;
    tgl_to: string | null;
    organisasi_id: string | null;
    metode_id: string | null;
    jenis_pengadaan_id: string | null;
    sumber_anggaran: string | null;
};

export type KelompokStatus = 'berjalan' | 'selesai' | 'awal' | 'lain';

/** Bagian / total × 100, satu desimal. Null bila total 0. */
export function persen(bagian: number, total: number): number | null {
    if (!total) return null;
    return Math.round((bagian / total) * 1000) / 10;
}

/** Kelompok tampilan status paket. */
export function kelompokStatusPaket(status: string): KelompokStatus {
    if (status === 'published' || status === 'berjalan' || status === 'evaluasi') return 'berjalan';
    if (status === 'selesai') return 'selesai';
    if (status === 'draft') return 'awal';
    return 'lain';
}

/** Predikat dari rata-rata skor final 0–100. */
export function predikatSkor(skor: number): string {
    if (skor >= 81) return 'Sangat Baik';
    if (skor >= 71) return 'Baik';
    if (skor >= 61) return 'Cukup';
    return 'Perlu Perbaikan';
}

/** Selisih HPS dan nilai kontrak. Persen null bila HPS 0. */
export function efisiensiKontrak(hps: number, nilai: number): { selisih: number; persen: number | null } {
    return { selisih: hps - nilai, persen: persen(hps - nilai, hps) };
}

/** Pagu bila kolom terisi, kalau tidak HPS. */
export function nilaiPaketDanLabel(pagu: number | null, hps: number): { nilai: number; label: 'Pagu' | 'HPS' } {
    if (pagu === null || pagu === undefined || Number.isNaN(pagu)) return { nilai: hps, label: 'HPS' };
    return { nilai: pagu, label: 'Pagu' };
}

/** Persen tahap yang sudah closed. Null bila tidak ada tahap. */
export function progressTahap(closed: number, total: number): number | null {
    return persen(closed, total);
}

/** Teks filter opsional menjadi null. */
function bersih(v: unknown): string | null {
    const s = String(v ?? '').trim();
    return s === '' ? null : s;
}

/** Tahun dan filter kartu. `tahunIni` disuntik agar tes stabil. */
export function parseExecFilter(params: Record<string, unknown>, tahunIni: number): ExecFilter {
    const tahunRaw = Number(params.tahun);
    const tahun = Number.isInteger(tahunRaw) && tahunRaw >= 2000 && tahunRaw <= 2100 ? tahunRaw : tahunIni;
    return {
        tahun,
        tgl_from: bersih(params.tgl_from),
        tgl_to: bersih(params.tgl_to),
        organisasi_id: bersih(params.organisasi_id),
        metode_id: bersih(params.metode_id),
        jenis_pengadaan_id: bersih(params.jenis_pengadaan_id),
        sumber_anggaran: bersih(params.sumber_anggaran),
    };
}

/** EXISTS PR yang merujuk RUP. Request tidak punya tenant_id (skrip 386); plan_item_id sudah unik. */
export function requestLinkedToPlanItemSql(): string {
    return 'EXISTS (SELECT 1 FROM request r WHERE r.plan_item_id = pi.plan_item_id)';
}

/** EXISTS paket tenant yang merujuk RUP yang sama. */
export function paketLinkedToPlanItemSql(): string {
    return 'EXISTS (SELECT 1 FROM paket px WHERE px.tenant_id = pi.tenant_id AND px.plan_item_id = pi.plan_item_id)';
}

/** EXISTS sumber item paket yang merujuk RUP yang sama. */
export function paketItemSourceLinkedToPlanItemSql(): string {
    return 'EXISTS (SELECT 1 FROM paket_item_source ps WHERE ps.tenant_id = pi.tenant_id AND ps.plan_item_id = pi.plan_item_id)';
}

/** Gabungan predikat RUP sudah masuk pengadaan dari tabel yang tersedia. */
export function rupSudahPengadaanSql(tables: {
    request?: boolean;
    paket?: boolean;
    paket_item_source?: boolean;
}): string {
    const checks: string[] = [];
    if (tables.request) checks.push(requestLinkedToPlanItemSql());
    if (tables.paket) checks.push(paketLinkedToPlanItemSql());
    if (tables.paket_item_source) checks.push(paketItemSourceLinkedToPlanItemSql());
    return checks.length ? checks.join(' OR ') : 'FALSE';
}

/** Tiga kalimat dari angka yang sudah dihitung. */
export function insightEksekutif(input: {
    metodeTeratas: string | null;
    persenMetode: number | null;
    dalamProses: number;
    belumKontrak: number;
    organisasiBelum: string | null;
}): string[] {
    const metode = input.metodeTeratas
        ? `Metode yang paling banyak dipakai adalah ${input.metodeTeratas}${input.persenMetode === null ? '' : ` (${input.persenMetode}%).`}`
        : 'Belum ada paket pada filter ini.';
    const proses = `Ada ${input.dalamProses} paket yang masih dalam proses dan ${input.belumKontrak} penetapan yang kontraknya belum final.`;
    const unit = input.organisasiBelum
        ? `Unit dengan penetapan belum berkontrak terbanyak: ${input.organisasiBelum}.`
        : 'Tidak ada penetapan yang masih menunggu kontrak.';
    return [metode, proses, unit];
}
