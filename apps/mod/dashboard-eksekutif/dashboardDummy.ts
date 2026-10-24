/**
 * Dataset demo dashboard-eksekutif (bentuk field selaras live Task 5).
 */

import {
    BULAN,
    CATATAN_SELISIH,
    insightEksekutif,
    parseExecFilter,
    type ExecFilter,
} from './helpers.js';

/** Kartu RUP. */
export type RupKpi = {
    jumlah: number;
    nilai: number;
    disetujui: number;
    disetujui_persen: number | null;
    ditolak: number;
    ditolak_persen: number | null;
    sudah_pengadaan: number;
};

/** Kartu PR terpisah dari RUP. */
export type PrKpi = {
    jumlah: number;
    nilai: number;
};

/** Kartu paket pengadaan. */
export type PaketKpi = {
    jumlah: number;
    nilai: number;
    nilai_label: 'Pagu' | 'HPS';
    dalam_proses: number;
    berkontrak: number;
    belum_kontrak: number;
};

/** Capaian HPS vs kontrak dan pekerjaan kontrak. */
export type KontrakKpi = {
    hps: number;
    nilai: number;
    selisih: number;
    persen: number | null;
    pekerjaan_aktif: number;
    selesai: number;
    selesai_persen: number | null;
};

/** Baris top jenis pengadaan. */
export type TopJenisRow = {
    jenis_pengadaan_id: string;
    label: string;
    jumlah_paket: number;
    nilai: number;
    kontribusi_persen: number | null;
};

/** Slice distribusi status paket (kelompok UI). */
export type StatusPaketSlice = {
    kelompok: string;
    label: string;
    jumlah: number;
};

/** Slice donut metode. */
export type MetodeSlice = {
    metode_id: string;
    label: string;
    jumlah: number;
};

/** Ringkasan pengadaan aktif. */
export type AktifKpi = {
    jumlah: number;
    tahap_7_hari: number;
    progress_rata: number | null;
    nilai_hps: number;
};

/** Kontrak terbaru (maks. 5). */
export type KontrakBaruRow = {
    contract_id: string;
    contract_kode: string;
    paket_judul: string;
    nilai: number;
    created_at: string;
};

/** Satu bulan tren tahun filter. */
export type TrenBulanRow = {
    bulan: number;
    label: string;
    rup_baru: number;
    pr_baru: number;
    kontrak_baru: number;
    nilai_kontrak: number;
};

/** Kinerja per unit organisasi. */
export type UnitKinerjaRow = {
    organisasi_id: string;
    organisasi_nama: string;
    jumlah_paket: number;
    pagu: number;
    nilai_kontrak: number;
    penetapan_ditetapkan: number;
};

/** Belum berkontrak per organisasi atau metode. */
export type BelumAggRow = {
    label: string;
    jumlah: number;
};

/** Top penyedia menurut nilai kontrak. */
export type TopVendorNilaiRow = {
    vendor_id: string;
    vendor_nama: string;
    nilai: number;
    jumlah_kontrak: number;
};

/** Top kinerja review final. */
export type TopKinerjaRow = {
    vendor_id: string;
    vendor_nama: string;
    skor: number;
    predikat: string;
};

/** KPI agenda tahap. */
export type AgendaKpi = {
    hari_ini: number;
    tujuh_hari: number;
    mendatang: number;
    selesai_bulan_ini: number;
    minggu_ini: {
        paket_id: string;
        paket_judul: string;
        tahap_nama: string;
        organisasi_nama: string;
        pic_nama: string;
        paket_tahap_mulai: string;
    }[];
};

/** Payload stats_summary. */
export type EksekutifSummary = {
    filter: ExecFilter;
    rup: RupKpi;
    pr: PrKpi;
    paket: PaketKpi;
    kontrak: KontrakKpi;
    top_jenis: TopJenisRow[];
    status_paket: StatusPaketSlice[];
    metode: MetodeSlice[];
    aktif: AktifKpi;
    kontrak_baru: KontrakBaruRow[];
    tren: TrenBulanRow[];
    unit: UnitKinerjaRow[];
    belum_unit: BelumAggRow[];
    belum_metode: BelumAggRow[];
    top_vendor_nilai: TopVendorNilaiRow[];
    top_kinerja: TopKinerjaRow[];
    kinerja_sembunyi: boolean;
    agenda: AgendaKpi;
    insight: string[];
    catatan_selisih: string;
    data_source: 'dummy';
    is_dummy: true;
};

/** Opsi filter data_list. */
export type EksekutifOptions = {
    tahun: number[];
    organisasi: { organisasi_id: string; organisasi_nama: string }[];
    metode: { metode_id: string; metode_nama: string }[];
    jenis_pengadaan: { jenis_pengadaan_id: string; jenis_pengadaan_nama: string }[];
    sumber_anggaran: string[];
    data_source: 'dummy';
    is_dummy: true;
};

/** Seri jumlah per bulan untuk demo tren. */
const TREN_RUP = [4, 5, 6, 8, 7, 9, 6, 5, 7, 4, 6, 5];
/** Seri PR baru per bulan. */
const TREN_PR = [2, 3, 4, 5, 4, 6, 3, 4, 5, 3, 4, 2];
/** Seri kontrak baru per bulan. */
const TREN_KONTRAK = [1, 2, 2, 3, 2, 4, 3, 2, 3, 2, 2, 1];
/** Nilai kontrak per bulan (rupiah). */
const TREN_NILAI = [
    850_000_000, 920_000_000, 1_100_000_000, 1_450_000_000, 980_000_000, 1_680_000_000,
    1_220_000_000, 890_000_000, 1_350_000_000, 760_000_000, 1_050_000_000, 640_000_000,
];

/** Ringkasan demo KPI, chart, dan daftar pendek. */
export function getEksekutifDummy(params: Record<string, unknown>): EksekutifSummary {
    const filter = parseExecFilter(params, 2026);
    const topKinerja: TopKinerjaRow[] = [
        { vendor_id: 'v-demo-1', vendor_nama: 'Sumber Rejeki', skor: 88, predikat: 'Sangat Baik' },
        { vendor_id: 'v-demo-2', vendor_nama: 'Mitra Karya', skor: 76, predikat: 'Baik' },
        { vendor_id: 'v-demo-3', vendor_nama: 'Nusa Indah', skor: 72, predikat: 'Baik' },
    ];
    const hps = 12_400_000_000;
    const nilaiKontrak = 11_050_000_000;
    const selisih = hps - nilaiKontrak;
    return {
        filter,
        rup: {
            jumlah: 86,
            nilai: 18_750_000_000,
            disetujui: 52,
            disetujui_persen: 60.5,
            ditolak: 6,
            ditolak_persen: 7,
            sudah_pengadaan: 38,
        },
        pr: {
            jumlah: 41,
            nilai: 9_200_000_000,
        },
        paket: {
            jumlah: 34,
            nilai: 15_600_000_000,
            nilai_label: 'Pagu',
            dalam_proses: 14,
            berkontrak: 22,
            belum_kontrak: 5,
        },
        kontrak: {
            hps,
            nilai: nilaiKontrak,
            selisih,
            persen: Math.round((selisih / hps) * 1000) / 10,
            pekerjaan_aktif: 11,
            selesai: 8,
            selesai_persen: 36.4,
        },
        top_jenis: [
            { jenis_pengadaan_id: 'jp1', label: 'Pekerjaan Konstruksi', jumlah_paket: 9, nilai: 4_200_000_000, kontribusi_persen: 38 },
            { jenis_pengadaan_id: 'jp2', label: 'Pengadaan Barang', jumlah_paket: 7, nilai: 2_800_000_000, kontribusi_persen: 25.3 },
            { jenis_pengadaan_id: 'jp3', label: 'Jasa Konsultansi', jumlah_paket: 5, nilai: 1_650_000_000, kontribusi_persen: 14.9 },
            { jenis_pengadaan_id: 'jp4', label: 'Jasa Lainnya', jumlah_paket: 4, nilai: 1_400_000_000, kontribusi_persen: 12.7 },
            { jenis_pengadaan_id: 'jp5', label: 'Pengadaan IT', jumlah_paket: 3, nilai: 1_000_000_000, kontribusi_persen: 9.1 },
        ],
        status_paket: [
            { kelompok: 'berjalan', label: 'Berjalan', jumlah: 14 },
            { kelompok: 'selesai', label: 'Selesai', jumlah: 12 },
            { kelompok: 'awal', label: 'Awal', jumlah: 5 },
            { kelompok: 'lain', label: 'Lainnya', jumlah: 3 },
        ],
        metode: [
            { metode_id: 'm1', label: 'Tender', jumlah: 15 },
            { metode_id: 'm2', label: 'Seleksi', jumlah: 8 },
            { metode_id: 'm3', label: 'Penunjukan Langsung', jumlah: 6 },
            { metode_id: 'm4', label: 'E-Purchasing', jumlah: 5 },
        ],
        aktif: {
            jumlah: 14,
            tahap_7_hari: 4,
            progress_rata: 58.3,
            nilai_hps: 6_800_000_000,
        },
        kontrak_baru: [
            {
                contract_id: 'c1',
                contract_kode: 'CTR-2026-0042',
                paket_judul: 'Renovasi Gedung A',
                nilai: 1_250_000_000,
                created_at: '2026-10-22T10:00:00',
            },
            {
                contract_id: 'c2',
                contract_kode: 'CTR-2026-0041',
                paket_judul: 'Pengadaan Jaringan Listrik',
                nilai: 980_000_000,
                created_at: '2026-10-18T14:30:00',
            },
            {
                contract_id: 'c3',
                contract_kode: 'CTR-2026-0038',
                paket_judul: 'Konsultansi Perencanaan',
                nilai: 420_000_000,
                created_at: '2026-10-12T09:15:00',
            },
            {
                contract_id: 'c4',
                contract_kode: 'CTR-2026-0035',
                paket_judul: 'Pengadaan Perangkat IT',
                nilai: 760_000_000,
                created_at: '2026-10-08T11:00:00',
            },
            {
                contract_id: 'c5',
                contract_kode: 'CTR-2026-0032',
                paket_judul: 'Pemeliharaan Fasilitas',
                nilai: 310_000_000,
                created_at: '2026-10-03T16:45:00',
            },
        ],
        tren: Array.from({ length: 12 }, (_, i) => ({
            bulan: i + 1,
            label: BULAN[i + 1] ?? String(i + 1),
            rup_baru: TREN_RUP[i] ?? 1,
            pr_baru: TREN_PR[i] ?? 1,
            kontrak_baru: TREN_KONTRAK[i] ?? 1,
            nilai_kontrak: TREN_NILAI[i] ?? 100_000_000,
        })),
        unit: [
            {
                organisasi_id: 'org1',
                organisasi_nama: 'Direktorat Operasional',
                jumlah_paket: 12,
                pagu: 5_400_000_000,
                nilai_kontrak: 4_100_000_000,
                penetapan_ditetapkan: 3,
            },
            {
                organisasi_id: 'org2',
                organisasi_nama: 'Unit Pengadaan Barang',
                jumlah_paket: 9,
                pagu: 3_800_000_000,
                nilai_kontrak: 2_950_000_000,
                penetapan_ditetapkan: 2,
            },
            {
                organisasi_id: 'org3',
                organisasi_nama: 'Unit Proyek Strategis',
                jumlah_paket: 7,
                pagu: 4_200_000_000,
                nilai_kontrak: 3_600_000_000,
                penetapan_ditetapkan: 1,
            },
        ],
        belum_unit: [
            { label: 'Direktorat Operasional', jumlah: 3 },
            { label: 'Unit Pengadaan Barang', jumlah: 2 },
        ],
        belum_metode: [
            { label: 'Tender', jumlah: 3 },
            { label: 'Seleksi', jumlah: 2 },
        ],
        top_vendor_nilai: [
            { vendor_id: 'v-demo-1', vendor_nama: 'Sumber Rejeki', nilai: 3_200_000_000, jumlah_kontrak: 4 },
            { vendor_id: 'v-demo-2', vendor_nama: 'Mitra Karya', nilai: 2_450_000_000, jumlah_kontrak: 3 },
            { vendor_id: 'v-demo-4', vendor_nama: 'Bina Utama', nilai: 1_780_000_000, jumlah_kontrak: 2 },
        ],
        top_kinerja: topKinerja,
        kinerja_sembunyi: topKinerja.length === 0,
        agenda: {
            hari_ini: 2,
            tujuh_hari: 5,
            mendatang: 11,
            selesai_bulan_ini: 7,
            minggu_ini: [
                {
                    paket_id: 'p1',
                    paket_judul: 'Renovasi Gedung A',
                    tahap_nama: 'Penawaran Harga',
                    organisasi_nama: 'Direktorat Operasional',
                    pic_nama: 'Budi Santoso',
                    paket_tahap_mulai: '2026-10-25',
                },
                {
                    paket_id: 'p2',
                    paket_judul: 'Pengadaan Jaringan Listrik',
                    tahap_nama: 'Evaluasi',
                    organisasi_nama: 'Unit Proyek Strategis',
                    pic_nama: 'Siti Rahma',
                    paket_tahap_mulai: '2026-10-27',
                },
            ],
        },
        insight: insightEksekutif({
            metodeTeratas: 'Tender',
            persenMetode: 44.1,
            dalamProses: 14,
            belumKontrak: 5,
            organisasiBelum: 'Direktorat Operasional',
        }),
        catatan_selisih: CATATAN_SELISIH,
        data_source: 'dummy',
        is_dummy: true,
    };
}

/** Opsi filter demo. */
export function getOptionsDummy(_params: Record<string, unknown>): EksekutifOptions {
    return {
        tahun: [2026, 2025, 2024],
        organisasi: [
            { organisasi_id: 'org1', organisasi_nama: 'Direktorat Operasional' },
            { organisasi_id: 'org2', organisasi_nama: 'Unit Pengadaan Barang' },
        ],
        metode: [
            { metode_id: 'm1', metode_nama: 'Tender' },
            { metode_id: 'm2', metode_nama: 'Seleksi' },
        ],
        jenis_pengadaan: [
            { jenis_pengadaan_id: 'jp1', jenis_pengadaan_nama: 'Pekerjaan Konstruksi' },
            { jenis_pengadaan_id: 'jp2', jenis_pengadaan_nama: 'Pengadaan Barang' },
        ],
        sumber_anggaran: ['APBN', 'APBD', 'PNBP'],
        data_source: 'dummy',
        is_dummy: true,
    };
}

/** Baris demo daftar pengadaan aktif. */
export function getListAktifDummy(params: Record<string, unknown>) {
    const page = Number(params.page ?? 1) || 1;
    const limit = Math.min(Number(params.limit ?? 10) || 10, 100);
    const rows = [
        {
            paket_id: 'p1',
            paket_kode: 'PKT-2026-014',
            paket_judul: 'Renovasi Gedung A',
            metode_nama: 'Tender',
            paket_hps: 1_450_000_000,
            tahap_nama: 'Penawaran Harga',
            paket_tanggal_mulai: '2026-09-01',
            pic_nama: 'Budi Santoso',
            progress: 45,
            paket_status: 'berjalan',
        },
        {
            paket_id: 'p2',
            paket_kode: 'PKT-2026-011',
            paket_judul: 'Pengadaan Jaringan Listrik',
            metode_nama: 'Seleksi',
            paket_hps: 980_000_000,
            tahap_nama: 'Evaluasi',
            paket_tanggal_mulai: '2026-08-15',
            pic_nama: 'Siti Rahma',
            progress: 62,
            paket_status: 'evaluasi',
        },
    ];
    return { rows, total: rows.length, page, limit };
}

/** Baris demo daftar belum berkontrak. */
export function getListBelumDummy(params: Record<string, unknown>) {
    const page = Number(params.page ?? 1) || 1;
    const limit = Math.min(Number(params.limit ?? 10) || 10, 100);
    const rows = [
        {
            paket_id: 'p9',
            paket_judul: 'Pengadaan Kendaraan Operasional',
            organisasi_nama: 'Direktorat Operasional',
            metode_nama: 'Tender',
            vendor_nama: 'Mitra Karya',
            nilai: 720_000_000,
            penetapan_pada: '2026-10-10T08:00:00',
        },
        {
            paket_id: 'p10',
            paket_judul: 'Jasa Kebersihan Gedung',
            organisasi_nama: 'Unit Pengadaan Barang',
            metode_nama: 'Seleksi',
            vendor_nama: 'Nusa Indah',
            nilai: 185_000_000,
            penetapan_pada: '2026-10-05T13:30:00',
        },
    ];
    return { rows, total: rows.length, page, limit };
}
