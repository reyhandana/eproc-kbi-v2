/** Dataset demo dashboard-procurement dengan bentuk yang sama seperti live. */

import { listResponse } from '../_shared/fwModuleHelpers.js';
import {
    hariRelatif,
    insightTender,
    isPerluTindakan,
    parseTenderFilter,
    resolveTenggat,
    type TenderFilter,
} from './helpers.js';

/** Label bulan singkat Jan–Des untuk chart seri tahunan. */
const BULAN_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'] as const;

/** Hari acuan demo daftar prioritas (selaras rencana Task 2). */
const TODAY = '2026-10-27';

/** Satu kartu metode tender. */
export type TenderMethodCard = {
    metode_id: string;
    nama: string;
    jumlah: number;
};

/** Satu seri chart label dan jumlah. */
export type TenderChart = {
    labels: string[];
    series: number[];
};

/** Chart combo masuk vs selesai per bulan. */
export type TenderDualMonthChart = {
    labels: string[];
    masuk: number[];
    selesai: number[];
};

/** Chart pagu vs HPS per bulan (nilai Rp). */
export type TenderPaguHpsChart = {
    labels: string[];
    pagu: number[];
    hps: number[];
};

/** Payload ringkasan portofolio tender. */
export type TenderSummary = {
    filter: TenderFilter;
    tahun: number;
    kartu_metode: TenderMethodCard[];
    proses: {
        sudah_publish: number;
        belum_publish: number;
        gagal: number;
        berjalan: number;
    };
    highlight: {
        metode_teratas: string | null;
        persen_metode: number | null;
        tahap_teratas: string | null;
        gagal: number;
        belum_publish: number;
        total_pagu: number;
        total_hps: number;
    };
    charts: {
        metode: TenderChart;
        tahap: TenderChart;
        status: TenderChart;
        publish: TenderChart;
        bulanan: TenderChart;
        masuk_selesai: TenderDualMonthChart;
        pagu_hps: TenderPaguHpsChart;
        jenis: TenderChart;
        pic: TenderChart;
        hps_metode: TenderChart;
    };
    insight: string[];
    data_source: 'live' | 'dummy';
    is_dummy: boolean;
};

/** Baris tabel monitoring tender. */
export type TenderListRow = {
    paket_id: string;
    paket_kode: string;
    paket_judul: string;
    organisasi_nama: string;
    metode_nama: string;
    paket_tanggal_mulai: string | null;
    paket_tanggal_selesai: string | null;
    paket_pagu: number;
    paket_hps: number;
    tahap_nama: string;
    paket_status: string;
    pic_user_id: string;
    pic_nama: string;
    sudah_publish: boolean;
    tenggat: string | null;
    tenggat_sumber: 'tahap' | 'paket' | null;
    hari_relatif: string;
    perlu_tindakan: boolean;
};

/** Opsi filter dashboard tender. */
export type TenderOptions = {
    tahun_options: number[];
    organisasi: { organisasi_id: string; organisasi_nama: string }[];
    metode: { metode_id: string; metode_nama: string }[];
    jenis_pengadaan: { jenis_pengadaan_id: string; jenis_pengadaan_nama: string }[];
    tahap: { tahap_id: string; tahap_nama: string }[];
    status: string[];
    pic: { user_id: string; nama: string }[];
    data_source: 'live' | 'dummy';
    is_dummy: boolean;
};

/** Baris pending approval. */
export type PendingApprovalRow = {
    approval_tugas_id: string;
    approval_instance_id: string;
    tipe_dokumen: string;
    tipe_label: string;
    dokumen_id: string;
    status_instance: string;
    created_at: string | null;
    deep_link: string;
};

/** Payload pending approval. */
export type PendingApprovalDash = {
    rows: PendingApprovalRow[];
    total: number;
    data_source: 'live' | 'dummy';
    is_dummy: boolean;
};

/** Ringkasan tender demo mengikuti filter pengguna. */
export function getTenderSummaryDummy(params: Record<string, unknown>): TenderSummary {
    const filter = parseTenderFilter(params, 'demo-user', 2026);
    const kartuMetode = [
        { metode_id: '', nama: 'Semua', jumlah: 24 },
        { metode_id: 'metode-demo-1', nama: 'Tender Umum', jumlah: 11 },
        { metode_id: 'metode-demo-2', nama: 'Tender Cepat', jumlah: 8 },
        { metode_id: 'metode-demo-3', nama: 'Pengadaan Langsung', jumlah: 5 },
    ];
    const proses = { sudah_publish: 17, belum_publish: 7, gagal: 3, berjalan: 14 };
    const highlight = {
        metode_teratas: 'Tender Umum',
        persen_metode: 45.8,
        tahap_teratas: 'Evaluasi',
        gagal: proses.gagal,
        belum_publish: proses.belum_publish,
        total_pagu: 18_750_000_000,
        total_hps: 17_920_000_000,
    };
    return {
        filter,
        tahun: filter.tahun,
        kartu_metode: kartuMetode,
        proses,
        highlight,
        charts: {
            metode: { labels: kartuMetode.slice(1).map((row) => row.nama), series: kartuMetode.slice(1).map((row) => row.jumlah) },
            tahap: { labels: ['Evaluasi', 'Penawaran', 'Aanwijzing'], series: [8, 5, 3] },
            status: { labels: ['Draft', 'Published', 'Berjalan', 'Evaluasi', 'Selesai', 'Gagal/Diulang'], series: [3, 4, 6, 4, 4, 3] },
            publish: { labels: ['Sudah publish', 'Belum publish'], series: [proses.sudah_publish, proses.belum_publish] },
            bulanan: { labels: [...BULAN_LABELS], series: [1, 2, 1, 3, 2, 4, 2, 1, 3, 2, 2, 1] },
            masuk_selesai: {
                labels: [...BULAN_LABELS],
                masuk: [2, 3, 1, 4, 2, 3, 2, 1, 3, 2, 1, 0],
                selesai: [0, 1, 0, 2, 1, 2, 1, 0, 2, 1, 1, 0],
            },
            pagu_hps: {
                labels: [...BULAN_LABELS],
                pagu: [
                    1_200_000_000, 980_000_000, 750_000_000, 2_100_000_000, 1_650_000_000, 3_200_000_000,
                    1_400_000_000, 890_000_000, 2_450_000_000, 1_780_000_000, 920_000_000, 600_000_000,
                ],
                hps: [
                    1_150_000_000, 940_000_000, 720_000_000, 2_000_000_000, 1_580_000_000, 3_050_000_000,
                    1_320_000_000, 850_000_000, 2_300_000_000, 1_690_000_000, 880_000_000, 570_000_000,
                ],
            },
            jenis: {
                labels: ['Barang', 'Jasa Konsultasi', 'Jasa Lainnya', 'Pekerjaan Konstruksi'],
                series: [12, 5, 4, 3],
            },
            pic: {
                labels: [
                    'Siti Pengadaan',
                    'Budi Pengadaan',
                    'Andi Procurement',
                    'Dewi Pengadaan',
                    'Rudi Teknik',
                    'Maya Logistik',
                ],
                series: [6, 5, 4, 3, 3, 2],
            },
            hps_metode: {
                labels: ['Tender Umum', 'Tender Cepat', 'Pengadaan Langsung', 'Seleksi', 'E-Purchasing'],
                series: [8_200_000_000, 4_500_000_000, 2_100_000_000, 1_800_000_000, 1_320_000_000],
            },
        },
        insight: insightTender({
            metodeTeratas: highlight.metode_teratas,
            persenMetode: highlight.persen_metode,
            tahapTeratas: highlight.tahap_teratas,
            gagal: highlight.gagal,
            belumPublish: highlight.belum_publish,
        }),
        data_source: 'dummy',
        is_dummy: true,
    };
}

/** Gabungkan field tenggat prioritas ke baris list demo. */
function withTenggatPrioritas(
    base: Omit<TenderListRow, 'tenggat' | 'tenggat_sumber' | 'hari_relatif' | 'perlu_tindakan'>,
    tahapSelesai: unknown,
    paketSelesai: unknown,
): TenderListRow {
    const { tenggat, sumber } = resolveTenggat({ tahapSelesai, paketSelesai });
    return {
        ...base,
        tenggat,
        tenggat_sumber: sumber,
        hari_relatif: hariRelatif(tenggat, TODAY),
        perlu_tindakan: isPerluTindakan(tenggat, TODAY),
    };
}

/** Daftar tender demo berhalaman dengan metadata sumber. */
export function getTenderListDummy(params: Record<string, unknown>) {
    const rows: TenderListRow[] = [
        withTenggatPrioritas(
            {
                paket_id: 'paket-demo-1',
                paket_kode: 'PKT-2026-0012',
                paket_judul: 'Pengadaan perangkat jaringan',
                organisasi_nama: 'Bagian Teknologi Informasi',
                metode_nama: 'Tender Umum',
                paket_tanggal_mulai: '2026-10-01T00:00:00.000Z',
                paket_tanggal_selesai: '2026-11-15T00:00:00.000Z',
                paket_pagu: 1_250_000_000,
                paket_hps: 1_180_000_000,
                tahap_nama: 'Evaluasi',
                paket_status: 'evaluasi',
                pic_user_id: 'demo-user',
                pic_nama: 'Siti Pengadaan',
                sudah_publish: true,
            },
            '2026-10-19',
            '2026-11-15T00:00:00.000Z',
        ),
        withTenggatPrioritas(
            {
                paket_id: 'paket-demo-2',
                paket_kode: 'PKT-2026-0013',
                paket_judul: 'Jasa pemeliharaan gedung',
                organisasi_nama: 'Bagian Umum',
                metode_nama: 'Tender Cepat',
                paket_tanggal_mulai: '2026-10-12T00:00:00.000Z',
                paket_tanggal_selesai: '2026-10-28T00:00:00.000Z',
                paket_pagu: 780_000_000,
                paket_hps: 750_000_000,
                tahap_nama: 'Penawaran',
                paket_status: 'published',
                pic_user_id: 'demo-user-2',
                pic_nama: 'Budi Pengadaan',
                sudah_publish: true,
            },
            null,
            '2026-10-28T00:00:00.000Z',
        ),
    ].sort((a, b) => {
        if (a.perlu_tindakan !== b.perlu_tindakan) {
            return a.perlu_tindakan ? -1 : 1;
        }
        if (a.tenggat === b.tenggat) return 0;
        if (a.tenggat === null) return 1;
        if (b.tenggat === null) return -1;
        return a.tenggat.localeCompare(b.tenggat);
    });
    const page = Math.max(Number(params.page ?? 1) || 1, 1);
    const limit = Math.min(Math.max(Number(params.limit ?? 10) || 10, 1), 100);
    return { ...listResponse(rows, rows.length, page, limit), data_source: 'dummy' as const, is_dummy: true as const };
}

/** Opsi filter tender demo. */
export function getTenderOptionsDummy(): TenderOptions {
    return {
        tahun_options: [2026, 2025],
        organisasi: [
            { organisasi_id: 'org-demo-1', organisasi_nama: 'Bagian Teknologi Informasi' },
            { organisasi_id: 'org-demo-2', organisasi_nama: 'Bagian Umum' },
        ],
        metode: [
            { metode_id: 'metode-demo-1', metode_nama: 'Tender Umum' },
            { metode_id: 'metode-demo-2', metode_nama: 'Tender Cepat' },
            { metode_id: 'metode-demo-3', metode_nama: 'Pengadaan Langsung' },
        ],
        jenis_pengadaan: [{ jenis_pengadaan_id: 'jenis-demo-1', jenis_pengadaan_nama: 'Barang' }],
        tahap: [
            { tahap_id: 'tahap-demo-1', tahap_nama: 'Penawaran' },
            { tahap_id: 'tahap-demo-2', tahap_nama: 'Evaluasi' },
        ],
        status: ['draft', 'published', 'berjalan', 'evaluasi', 'selesai', 'dibatalkan', 'tender_ulang'],
        pic: [
            { user_id: 'demo-user', nama: 'Siti Pengadaan' },
            { user_id: 'demo-user-2', nama: 'Budi Pengadaan' },
        ],
        data_source: 'dummy',
        is_dummy: true,
    };
}

/** Demo pending approval. */
export function getPendingApprovalDummy(): PendingApprovalDash {
    return {
        rows: [
            {
                approval_tugas_id: 'demo-1',
                approval_instance_id: 'demo-i1',
                tipe_dokumen: 'request',
                tipe_label: 'request',
                dokumen_id: '00000000-0000-0000-0000-000000000001',
                status_instance: 'menunggu',
                created_at: new Date().toISOString(),
                deep_link: '/m/request',
            },
        ],
        total: 1,
        data_source: 'dummy',
        is_dummy: true,
    };
}
