/**
 * Data demo populasi penyedia. Bentuk field sama dengan query live.
 */

import { chartAdministrasiKosong, parsePopulasiFilter, type PopulasiSummary } from './helpers.js';

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/** Kode KBLI demo. Satu penyedia dapat memakai lebih dari satu kode. */
const KBLI_DEMO = [
    { kode: '41011', nama: 'Konstruksi gedung hunian', jumlah: 1201 },
    { kode: '41012', nama: 'Konstruksi gedung bukan hunian', jumlah: 1070 },
    { kode: '42101', nama: 'Konstruksi jalan raya', jumlah: 966 },
    { kode: '42201', nama: 'Konstruksi jaringan irigasi', jumlah: 861 },
    { kode: '43211', nama: 'Instalasi listrik', jumlah: 809 },
    { kode: '43221', nama: 'Instalasi saluran air', jumlah: 731 },
    { kode: '71102', nama: 'Aktivitas teknik dan konsultasi', jumlah: 679 },
    { kode: '62019', nama: 'Aktivitas pemrograman komputer lainnya', jumlah: 627 },
    { kode: '46599', nama: 'Perdagangan besar mesin lainnya', jumlah: 574 },
    { kode: '46631', nama: 'Perdagangan besar bahan konstruksi', jumlah: 522 },
    { kode: '77391', nama: 'Sewa mesin konstruksi', jumlah: 470 },
    { kode: '81210', nama: 'Kebersihan umum bangunan', jumlah: 418 },
    { kode: '49300', nama: 'Angkutan darat', jumlah: 365 },
    { kode: '35111', nama: 'Pembangkitan tenaga listrik', jumlah: 313 },
    { kode: '25111', nama: 'Pembuatan produk logam', jumlah: 287 },
    { kode: '33121', nama: 'Reparasi mesin', jumlah: 235 },
    { kode: '43909', nama: 'Konstruksi khusus lainnya', jumlah: 209 },
    { kode: '82990', nama: 'Aktivitas jasa penunjang usaha lainnya', jumlah: 157 },
];

/** Potongan KBLI demo sesuai halaman yang diminta. */
function kbliDemo(params: Record<string, unknown>) {
    const limit = Math.min(Math.max(Number(params.kbli_limit ?? 12) || 12, 1), 24);
    const page = Math.max(Number(params.kbli_page ?? 1) || 1, 1);
    const start = (page - 1) * limit;
    return {
        rows: KBLI_DEMO.slice(start, start + limit),
        total: KBLI_DEMO.length,
        page,
        limit,
    };
}

/** Ringkasan demo untuk meninjau tata letak. */
export function getPopulasiSummaryDummy(params: Record<string, unknown>): PopulasiSummary {
    const filter = parsePopulasiFilter(params);
    return {
        data_source: 'dummy',
        is_dummy: true,
        filter,
        kartu: {
            total: 1253,
            terverifikasi: 783,
            dalam_verifikasi: 209,
            nonaktif: 157,
            blacklist: 104,
            persen: { terverifikasi: 62, dalam_verifikasi: 17, nonaktif: 13, blacklist: 8 },
        },
        insight: [
            '783 dari 1253 penyedia berstatus aktif (62%).',
            '209 penyedia masih dalam onboarding atau verifikasi.',
            'Kelompok usaha terbanyak adalah Kecil (575 penyedia).',
        ],
        donut_klasifikasi: [
            { label: 'Kecil', jumlah: 575 },
            { label: 'Menengah', jumlah: 365 },
            { label: 'Besar', jumlah: 209 },
            { label: 'Lainnya', jumlah: 104 },
        ],
        donut_status: [
            { label: 'Aktif', jumlah: 783 },
            { label: 'Nonaktif', jumlah: 157 },
            { label: 'Onboarding / Verifikasi', jumlah: 209 },
            { label: 'Blacklist', jumlah: 104 },
        ],
        tren_daftar: BULAN.map((bulan, i) => ({
            bulan,
            jumlah: [52, 78, 104, 157, 131, 210, 104, 78, 131, 52, 104, 52][i] ?? 0,
            aktif: [26, 52, 78, 105, 105, 158, 78, 52, 105, 26, 78, 26][i] ?? 0,
        })),
        tren_puncak: { bulan: 'Jun', jumlah: 210 },
        top_kontrak: [
            { vendor_id: 'v1', nama: 'Sumber Rejeki', nilai: 18000000000, jumlah: 4 },
            { vendor_id: 'v2', nama: 'Mitra Karya', nilai: 9200000000, jumlah: 2 },
        ],
        kinerja: {
            tampil: true,
            top: [
                { vendor_id: 'v1', nama: 'Sumber Rejeki', skor: 88, predikat: 'Sangat Baik' },
                { vendor_id: 'v2', nama: 'Mitra Karya', skor: 74, predikat: 'Baik' },
            ],
            donut: [
                { label: 'Sangat Baik', jumlah: 6 },
                { label: 'Baik', jumlah: 10 },
                { label: 'Cukup', jumlah: 4 },
                { label: 'Perlu Perbaikan', jumlah: 2 },
            ],
        },
        peta: {
            tanpa_koordinat: 313,
            titik: [
                { vendor_id: 'v1', nama: 'Sumber Rejeki', tipe: 'badan', klasifikasi: 'Kecil', jumlah_kontrak: 4, predikat: 'Sangat Baik', lat: -6.2, lng: 106.8 },
                { vendor_id: 'v2', nama: 'Mitra Karya', tipe: 'badan', klasifikasi: 'Menengah', jumlah_kontrak: 2, predikat: 'Baik', lat: -7.8, lng: 110.4 },
            ],
        },
        provinsi: [
            { label: 'DKI Jakarta', jumlah: 314 },
            { label: 'Jawa Barat', jumlah: 209 },
            { label: 'Jawa Timur', jumlah: 157 },
            { label: 'Jawa Tengah', jumlah: 131 },
            { label: 'Banten', jumlah: 104 },
            { label: 'Sumatera Utara', jumlah: 78 },
            { label: 'Sumatera Selatan', jumlah: 52 },
            { label: 'Bali', jumlah: 52 },
            { label: 'Kalimantan Timur', jumlah: 52 },
            { label: 'Sulawesi Selatan', jumlah: 52 },
            { label: 'Riau', jumlah: 26 },
            { label: 'Provinsi belum diisi', jumlah: 26 },
        ],
        kbli: kbliDemo(params),
        terbaru: [
            { vendor_id: 'v3', nama: 'Sinar Abadi', status: 'Draf', dibuat: '2026-10-20' },
        ],
        aktivitas: [
            { kejadian: 'Dokumen diperbarui', catatan: 'NIB diunggah', waktu: '2026-10-21T08:00:00', vendor_nama: 'Sinar Abadi' },
        ],
        transaksi: [
            { vendor_id: 'v1', nama: 'Sumber Rejeki', jumlah: 4, nilai: 18000000000, predikat: 'Sangat Baik', tren: [1, 2, 2, 4, 3, 6] },
        ],
        ...chartAdministrasiKosong(),
        populasi: 1253,
        dokumen_lengkap: [
            { label: 'NIB', lengkap: 1044, belum: 209 },
            { label: 'NPWP', lengkap: 1096, belum: 157 },
            { label: 'Akta', lengkap: 940, belum: 313 },
            { label: 'Rekening', lengkap: 861, belum: 392 },
            { label: 'KBLI', lengkap: 809, belum: 444 },
        ],
        bidang_usaha: [
            { label: 'Pekerjaan Konstruksi', jumlah: 434 },
            { label: 'Barang', jumlah: 337 },
            { label: 'Jasa Konsultansi', jumlah: 265 },
            { label: 'Jasa Lainnya', jumlah: 217 },
        ],
        badan_usaha: [
            { label: 'PT', jumlah: 523 },
            { label: 'CV', jumlah: 313 },
            { label: 'Koperasi', jumlah: 104 },
            { label: 'Firma', jumlah: 78 },
            { label: 'Perorangan', jumlah: 235 },
        ],
        kanal_daftar: [
            { label: 'Mandiri (Portal)', jumlah: 574 },
            { label: 'Usulan unit', jumlah: 209 },
            { label: 'Migrasi Data', jumlah: 157 },
            { label: 'Input Admin', jumlah: 313 },
        ],
        dokumen_jatuh_tempo: {
            seri: [
                { label: 'SBU / Sertifikat', data: [313, 235, 287] },
                { label: 'ISO / Standar', data: [157, 131, 104] },
                { label: 'Surat Dukungan', data: [209, 183, 157] },
                { label: 'Dok. Perizinan', data: [261, 209, 183] },
            ],
        },
        antrean_verifikasi: [
            { label: '0–2 hari', jumlah: 105 },
            { label: '3–5 hari', jumlah: 26 },
            { label: '6–10 hari', jumlah: 52 },
            { label: '>10 hari', jumlah: 26 },
        ],
        peringatan: { dokumen_habis: 2429, antrean: 209, perbaikan: 78 },
        opsi: {
            provinsi: ['DKI Jakarta', 'Jawa Barat', 'Jawa Timur', 'Jawa Tengah', 'Banten', 'Sumatera Utara', 'Sumatera Selatan', 'Bali', 'Kalimantan Timur', 'Sulawesi Selatan', 'Riau'],
            tahun: [2026, 2025],
        },
    };
}

/** Daftar demo. */
export function listVendorDummy(params: Record<string, unknown>) {
    return {
        rows: [
            { vendor_id: 'v1', kode: 'V-001', nama: 'Sumber Rejeki', status: 'Terverifikasi', tipe: 'badan', provinsi: 'DKI Jakarta', klasifikasi: 'Kecil', dibuat: '2026-10-18' },
            { vendor_id: 'v2', kode: 'V-002', nama: 'Mitra Karya', status: 'Terverifikasi', tipe: 'badan', provinsi: 'Jawa Barat', klasifikasi: 'Menengah', dibuat: '2026-09-03' },
        ],
        total: 1253,
        page: Number(params.page ?? 1) || 1,
        limit: Number(params.limit ?? 10) || 10,
        data_source: 'dummy' as const,
        is_dummy: true,
    };
}
