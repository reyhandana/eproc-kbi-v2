/** Data demo dashboard kinerja penyedia. Bentuk field sama dengan live. */

import {
    JENIS_OPTIONS,
    PREDIKAT_ORDER,
    halaman,
    labelJenis,
    parseKinerjaFilter,
    petakanVendor,
    predikatSkor,
    ringkasanKosong,
    saringPredikat,
    seriBulan,
    seriJenis,
    susunRingkasan,
    urutkanPeringkat,
    type KinerjaOptions,
    type PeringkatVendor,
    type UlasanSingkat,
} from './helpers.js';

/** Penyedia demo dan rata-rata finalnya. */
const DEMO_VENDOR = [
    { vendor_id: 'v-rejeki', nama: 'Sumber Rejeki', kode: 'V-001', skor: 92, jumlah: 4, jumlah_kontrak: 2, kontrak_terakhir: 'Perawatan gedung A' },
    { vendor_id: 'v-karya', nama: 'Mitra Karya', kode: 'V-014', skor: 86, jumlah: 3, jumlah_kontrak: 2, kontrak_terakhir: 'Pengadaan server' },
    { vendor_id: 'v-adi', nama: 'Adi Jaya', kode: 'V-022', skor: 78, jumlah: 3, jumlah_kontrak: 1, kontrak_terakhir: 'Jaringan kampus' },
    { vendor_id: 'v-nusantara', nama: 'Nusantara Teknik', kode: 'V-030', skor: 74, jumlah: 2, jumlah_kontrak: 1, kontrak_terakhir: 'Renovasi ruang rapat' },
    { vendor_id: 'v-sinar', nama: 'Sinar Logam', kode: 'V-041', skor: 68, jumlah: 2, jumlah_kontrak: 1, kontrak_terakhir: 'Pengadaan furnitur' },
    { vendor_id: 'v-prima', nama: 'Prima Bahan', kode: 'V-055', skor: 64, jumlah: 2, jumlah_kontrak: 2, kontrak_terakhir: 'Bahan habis pakai' },
    { vendor_id: 'v-delta', nama: 'Delta Konstruksi', kode: 'V-063', skor: 55, jumlah: 2, jumlah_kontrak: 1, kontrak_terakhir: 'Perbaikan atap' },
    { vendor_id: 'v-langit', nama: 'Langit Beton', kode: 'V-070', skor: 48, jumlah: 1, jumlah_kontrak: 1, kontrak_terakhir: 'Pekerjaan sipil gudang' },
] as const;

/** Indikator demo. Nilai bergeser menurut jarak skor penyedia dari 75. */
const INDIKATOR_DASAR = [
    { nama: 'Kualitas pekerjaan', nilai: 82 },
    { nama: 'Ketepatan waktu', nilai: 71 },
    { nama: 'Kepatuhan administrasi', nilai: 76 },
    { nama: 'Komunikasi', nilai: 69 },
    { nama: 'Keselamatan kerja', nilai: 88 },
];

/** Bulan penilaian final demo, jumlah sebelum saringan predikat. */
const TREN_DASAR = [1, 2, 1, 3, 2, 2, 4, 1, 2, 3, 2, 3];

/** Jenis penilaian final demo. */
const JENIS_DASAR = { milestone: 6, periodic: 8, final: 12 };

/** Antrean yang belum dikunci, tidak mengikuti predikat. */
const ANTREAN_DEMO = { draft: 3, proses: 2, disetujui: 1 };

/** Porsi kasar tiap jenis agar filter jenis pada demo mengubah daftar, bukan donut. */
const BOBOT_JENIS: Record<string, number> = { milestone: 0.23, periodic: 0.31, final: 0.46 };

/** Populasi demo yang lolos pemetaan predikat. */
function populasiDemo(): PeringkatVendor[] {
    return DEMO_VENDOR
        .map((row) => petakanVendor(row))
        .filter((row): row is PeringkatVendor => row != null);
}

/** Perkecil jumlah penilaian bila jenis dipilih. Komposisi jenis pada chart tetap utuh. */
function sesuaikanJenis(rows: PeringkatVendor[], jenis: string | null): PeringkatVendor[] {
    const bobot = jenis ? BOBOT_JENIS[jenis] : 0;
    if (!bobot) return rows;
    return rows.map((row) => ({ ...row, jumlah: Math.max(1, Math.round(row.jumlah * bobot)) }));
}

/** Geser seri angka agar filter predikat tetap terlihat di chart demo. */
function geserSeri(series: number[], penyedia: number, populasi: number): number[] {
    if (!populasi || penyedia === populasi) return series;
    const rasio = penyedia / populasi;
    return series.map((nilai) => Math.max(0, Math.round(nilai * rasio)));
}

/** Daftar singkat penilaian terbaru pada populasi tersaring. */
function terbaruDemo(rows: readonly PeringkatVendor[], tahun: number): UlasanSingkat[] {
    return rows.slice(0, 6).map((row, index) => {
        const jenis = JENIS_OPTIONS[index % JENIS_OPTIONS.length].value;
        const bulan = String(12 - index).padStart(2, '0');
        return {
            vendor_performance_review_id: `demo-${row.vendor_id}`,
            vendor_id: row.vendor_id,
            vendor_nama: row.nama,
            contract_id: `demo-c-${row.vendor_id}`,
            contract_title: row.kontrak_terakhir,
            contract_nomor: `SPK-${tahun}-${String(index + 1).padStart(3, '0')}`,
            review_jenis: jenis,
            jenis_label: labelJenis(jenis),
            total_score: row.skor,
            predikat: predikatSkor(row.skor) ?? row.predikat,
            waktu: `${tahun}-${bulan}-12`,
        };
    });
}

/** Opsi filter demo. Tahun berjalan selalu ada. */
export function getKinerjaOptionsDummy(params: Record<string, unknown>): KinerjaOptions {
    const filter = parseKinerjaFilter(params);
    return {
        data_source: 'dummy',
        is_dummy: true,
        tahun_options: [filter.tahun, filter.tahun - 1],
        predikat: PREDIKAT_ORDER.map((label) => ({ value: label, label })),
        jenis: JENIS_OPTIONS.map((item) => ({ value: item.value, label: item.label })),
        scope: { kind: 'tenant', empty: false, message: '', note: '' },
    };
}

/** Ringkasan demo. Predikat menyaring daftar, bukan kartu dan donut. */
export function getKinerjaSummaryDummy(params: Record<string, unknown>) {
    const filter = parseKinerjaFilter(params);
    const scope = { kind: 'tenant' as const, empty: false, message: '', note: '' };
    let semua = sesuaikanJenis(populasiDemo(), filter.jenis);
    if (filter.q) {
        const kata = filter.q.toLowerCase();
        semua = semua.filter((row) => row.nama.toLowerCase().includes(kata) || row.kode.toLowerCase().includes(kata));
    }
    const tersaring = saringPredikat(semua, filter.predikat);
    if (!semua.length) return ringkasanKosong('dummy', scope, filter, ANTREAN_DEMO);
    const populasi = Math.max(populasiDemo().length, 1);
    const ukuranChart = filter.predikat ? tersaring.length : semua.length;
    const bobotJenis = filter.jenis ? (BOBOT_JENIS[filter.jenis] ?? 1) : 1;
    const indikatorDasar = INDIKATOR_DASAR.map((item) => item.nilai);
    const indikatorSeri = geserSeri(indikatorDasar, ukuranChart, populasi);
    const jenisDasar = seriJenis(JENIS_DASAR);
    const populasiJenis = saringPredikat(
        populasiDemo().filter((row) => !filter.q || row.nama.toLowerCase().includes(filter.q.toLowerCase()) || row.kode.toLowerCase().includes(filter.q.toLowerCase())),
        filter.predikat,
    );
    const jenisSeri = geserSeri(jenisDasar.series, populasiJenis.length, populasi);
    const trenSeri = geserSeri(TREN_DASAR.map((nilai) => Math.round(nilai * bobotJenis)), ukuranChart, populasi);
    return susunRingkasan({
        source: 'dummy',
        scope,
        filter,
        semua,
        tersaring,
        antrean: ANTREAN_DEMO,
        indikator: {
            labels: INDIKATOR_DASAR.map((item) => item.nama),
            series: indikatorSeri,
        },
        tren: seriBulan(trenSeri),
        jenis: { labels: jenisDasar.labels, series: jenisSeri },
        terbaru: terbaruDemo(urutkanPeringkat(tersaring, 'skor', 'desc'), filter.tahun),
    });
}

/** Peringkat demo berhalaman mengikuti filter dan urutan whitelist. */
export function getKinerjaRankingDummy(params: Record<string, unknown>) {
    const filter = parseKinerjaFilter(params);
    let semua = sesuaikanJenis(populasiDemo(), filter.jenis);
    if (filter.q) {
        const kata = filter.q.toLowerCase();
        semua = semua.filter((row) => row.nama.toLowerCase().includes(kata) || row.kode.toLowerCase().includes(kata));
    }
    const tersaring = urutkanPeringkat(saringPredikat(semua, filter.predikat), filter.sort_field, filter.sort_order);
    return {
        rows: halaman(tersaring, filter.page, filter.limit),
        total: tersaring.length,
        page: filter.page,
        limit: filter.limit,
    };
}
