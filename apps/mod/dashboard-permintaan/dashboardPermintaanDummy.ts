/** Dataset demo dashboard permintaan dengan bentuk yang sama seperti layanan live. */

import {
    BULAN,
    buildPermintaanInsight,
    parsePermintaanFilter,
    type OrganisationScope,
    type PermintaanFilter,
} from './helpers.js';

/** Satu baris monitoring Purchase Request. */
export type PermintaanRow = {
    request_id: string;
    request_nomor: string;
    request_judul: string;
    organisasi_nama: string;
    metode_nama: string;
    created_at: string;
    request_hps: number;
    request_status: string;
};

/** Opsi filter dan scope akses. */
export type PermintaanOptions = {
    tahun_options: number[];
    organisasi: { organisasi_id: string; organisasi_nama: string }[];
    metode: { metode_id: string; metode_nama: string }[];
    status: string[];
    scope: OrganisationScope;
    data_source: 'dummy';
    is_dummy: true;
};

/** Payload agregat untuk seluruh widget. */
export type PermintaanSummary = {
    filter: PermintaanFilter;
    scope: OrganisationScope;
    kartu: {
        total: number;
        draft: number;
        perlu_review: number;
        koreksi: number;
        ditolak: number;
        disetujui: number;
        total_nilai: number;
    };
    metode_facet: { metode_id: string; nama: string; jumlah: number }[];
    donut_metode: { labels: string[]; series: number[] };
    bar_status: { labels: string[]; series: number[] };
    tren_bulanan: { bulan: number; label: string; jumlah: number }[];
    organisasi: { organisasi_id: string; organisasi_nama: string; jumlah: number }[];
    highlight: {
        metode_teratas: string | null;
        status_teratas: string | null;
        perlu_tindak_lanjut: number;
        total_hps: number;
    };
    insight: string[];
    data_source: 'dummy';
    is_dummy: true;
};

/** Scope demo selalu statis dan tidak memakai data live. */
const DEMO_SCOPE: OrganisationScope = { kind: 'tenant', organisationIds: [], empty: false, message: '' };

/** Baris demo untuk menguji filter, tabel, dan deep-link. */
const DEMO_ROWS: PermintaanRow[] = [
    { request_id: '00000000-0000-4000-8000-000000000101', request_nomor: 'PR-2026-0101', request_judul: 'Pengadaan perangkat kerja', organisasi_nama: 'Unit Operasional', metode_nama: 'Tender', created_at: '2026-01-12T08:00:00.000Z', request_hps: 850_000_000, request_status: 'draft' },
    { request_id: '00000000-0000-4000-8000-000000000102', request_nomor: 'PR-2026-0102', request_judul: 'Jasa pemeliharaan jaringan', organisasi_nama: 'Unit Teknologi', metode_nama: 'Seleksi', created_at: '2026-02-08T08:00:00.000Z', request_hps: 420_000_000, request_status: 'pending' },
    { request_id: '00000000-0000-4000-8000-000000000103', request_nomor: 'PR-2026-0103', request_judul: 'Renovasi ruang layanan', organisasi_nama: 'Unit Operasional', metode_nama: 'Tender', created_at: '2026-04-19T08:00:00.000Z', request_hps: 1_250_000_000, request_status: 'dikembalikan' },
    { request_id: '00000000-0000-4000-8000-000000000104', request_nomor: 'PR-2026-0104', request_judul: 'Konsultansi tata kelola', organisasi_nama: 'Sekretariat', metode_nama: 'Seleksi', created_at: '2026-06-04T08:00:00.000Z', request_hps: 310_000_000, request_status: 'ditolak' },
    { request_id: '00000000-0000-4000-8000-000000000105', request_nomor: 'PR-2026-0105', request_judul: 'Pengadaan kendaraan operasional', organisasi_nama: 'Unit Operasional', metode_nama: 'Tender', created_at: '2026-08-15T08:00:00.000Z', request_hps: 2_400_000_000, request_status: 'disetujui' },
    { request_id: '00000000-0000-4000-8000-000000000106', request_nomor: 'PR-2026-0106', request_judul: 'Langganan aplikasi kolaborasi', organisasi_nama: 'Unit Teknologi', metode_nama: 'E-Purchasing', created_at: '2026-10-03T08:00:00.000Z', request_hps: 180_000_000, request_status: 'dikirim' },
];

/** Filter baris demo tanpa mengakses sumber live. */
function filterDemo(params: Record<string, unknown>): { filter: PermintaanFilter; rows: PermintaanRow[] } {
    const filter = parsePermintaanFilter(params, 2026);
    const rows = DEMO_ROWS.filter((row) => {
        if (new Date(row.created_at).getFullYear() !== filter.tahun) return false;
        if (filter.status && row.request_status !== filter.status) return false;
        if (filter.q && !`${row.request_nomor} ${row.request_judul} ${row.organisasi_nama} ${row.metode_nama}`.toLowerCase().includes(filter.q.toLowerCase())) return false;
        return true;
    });
    return { filter, rows };
}

/** Opsi filter demo yang tidak berasal dari database. */
export function getPermintaanOptionsDummy(_params: Record<string, unknown>): PermintaanOptions {
    return {
        tahun_options: [2026, 2025, 2024],
        organisasi: [
            { organisasi_id: 'org-demo-1', organisasi_nama: 'Unit Operasional' },
            { organisasi_id: 'org-demo-2', organisasi_nama: 'Unit Teknologi' },
            { organisasi_id: 'org-demo-3', organisasi_nama: 'Sekretariat' },
        ],
        metode: [
            { metode_id: 'metode-demo-1', metode_nama: 'Tender' },
            { metode_id: 'metode-demo-2', metode_nama: 'Seleksi' },
            { metode_id: 'metode-demo-3', metode_nama: 'E-Purchasing' },
        ],
        status: ['draft', 'dikirim', 'pending', 'dikembalikan', 'ditolak', 'disetujui'],
        scope: DEMO_SCOPE,
        data_source: 'dummy',
        is_dummy: true,
    };
}

/** Ringkasan dummy lengkap dengan 12 bulan dan seluruh status/metode. */
export function getPermintaanSummaryDummy(params: Record<string, unknown>): PermintaanSummary {
    const { filter, rows } = filterDemo(params);
    const counts = { draft: 0, perlu_review: 0, koreksi: 0, ditolak: 0, disetujui: 0 };
    for (const row of rows) {
        if (row.request_status === 'draft') counts.draft += 1;
        else if (row.request_status === 'pending' || row.request_status === 'dikirim') counts.perlu_review += 1;
        else if (row.request_status === 'dikembalikan') counts.koreksi += 1;
        else if (row.request_status === 'ditolak') counts.ditolak += 1;
        else if (row.request_status === 'disetujui') counts.disetujui += 1;
    }
    const metode = [
        { metode_id: 'metode-demo-1', nama: 'Tender', jumlah: 3 },
        { metode_id: 'metode-demo-2', nama: 'Seleksi', jumlah: 2 },
        { metode_id: 'metode-demo-3', nama: 'E-Purchasing', jumlah: 1 },
    ];
    const organisations = [
        { organisasi_id: 'org-demo-1', organisasi_nama: 'Unit Operasional', jumlah: 3 },
        { organisasi_id: 'org-demo-2', organisasi_nama: 'Unit Teknologi', jumlah: 2 },
        { organisasi_id: 'org-demo-3', organisasi_nama: 'Sekretariat', jumlah: 1 },
    ];
    const totalValue = rows.reduce((sum, row) => sum + row.request_hps, 0);
    return {
        filter,
        scope: DEMO_SCOPE,
        kartu: { total: rows.length, ...counts, total_nilai: totalValue },
        metode_facet: [{ metode_id: '', nama: 'Semua', jumlah: rows.length }, ...metode],
        donut_metode: { labels: metode.map((item) => item.nama), series: metode.map((item) => item.jumlah) },
        bar_status: { labels: ['Draft', 'Perlu review', 'Koreksi', 'Ditolak', 'Disetujui'], series: [counts.draft, counts.perlu_review, counts.koreksi, counts.ditolak, counts.disetujui] },
        tren_bulanan: BULAN.map((label, index) => ({ bulan: index + 1, label, jumlah: rows.filter((row) => new Date(row.created_at).getMonth() === index).length })),
        organisasi: organisations,
        highlight: { metode_teratas: 'Tender', status_teratas: 'Perlu review', perlu_tindak_lanjut: counts.draft + counts.perlu_review + counts.koreksi + counts.ditolak, total_hps: totalValue },
        insight: buildPermintaanInsight({ metodeNama: 'Tender', metodeJumlah: 3, disetujui: counts.disetujui, belumSelesai: counts.draft + counts.perlu_review + counts.koreksi + counts.ditolak, organisasiPerhatian: 'Unit Operasional', organisasiPerhatianJumlah: 1 }),
        data_source: 'dummy',
        is_dummy: true,
    };
}

/** Daftar demo berhalaman untuk tabel monitoring. */
export function getPermintaanListDummy(params: Record<string, unknown>) {
    const { filter, rows } = filterDemo(params);
    const start = (filter.page - 1) * filter.limit;
    return { rows: rows.slice(start, start + filter.limit), total: rows.length, page: filter.page, limit: filter.limit };
}
