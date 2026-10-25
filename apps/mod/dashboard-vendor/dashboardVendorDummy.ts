/**
 * Data demo populasi penyedia. Bentuk field sama dengan query live.
 */

import { parsePopulasiFilter, type PopulasiSummary } from './helpers.js';

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/** Ringkasan demo untuk meninjau tata letak. */
export function getPopulasiSummaryDummy(params: Record<string, unknown>): PopulasiSummary {
    const filter = parsePopulasiFilter(params);
    return {
        data_source: 'dummy',
        is_dummy: true,
        filter,
        kartu: {
            total: 48,
            terverifikasi: 30,
            dalam_verifikasi: 8,
            nonaktif: 6,
            blacklist: 4,
            persen: { terverifikasi: 63, dalam_verifikasi: 17, nonaktif: 13, blacklist: 8 },
        },
        insight: [
            '30 dari 48 penyedia sudah terverifikasi (63%).',
            '8 penyedia masih dalam proses verifikasi.',
            'Kelompok usaha terbanyak adalah Kecil (22 penyedia).',
        ],
        donut_klasifikasi: [
            { label: 'Kecil', jumlah: 22 },
            { label: 'Menengah', jumlah: 14 },
            { label: 'Besar', jumlah: 8 },
            { label: 'Lainnya', jumlah: 4 },
        ],
        donut_status: [
            { label: 'Terverifikasi', jumlah: 30 },
            { label: 'Draf', jumlah: 5 },
            { label: 'Menunggu', jumlah: 3 },
            { label: 'Nonaktif', jumlah: 6 },
            { label: 'Daftar hitam', jumlah: 4 },
        ],
        tren_daftar: BULAN.map((bulan, i) => ({ bulan, jumlah: [2, 3, 4, 6, 5, 8, 4, 3, 5, 2, 4, 2][i] ?? 0 })),
        tren_puncak: { bulan: 'Jun', jumlah: 8 },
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
            tanpa_koordinat: 12,
            titik: [
                { vendor_id: 'v1', nama: 'Sumber Rejeki', tipe: 'badan', klasifikasi: 'Kecil', jumlah_kontrak: 4, predikat: 'Sangat Baik', lat: -6.2, lng: 106.8 },
                { vendor_id: 'v2', nama: 'Mitra Karya', tipe: 'badan', klasifikasi: 'Menengah', jumlah_kontrak: 2, predikat: 'Baik', lat: -7.8, lng: 110.4 },
            ],
        },
        provinsi: [
            { label: 'DKI Jakarta', jumlah: 18 },
            { label: 'Jawa Barat', jumlah: 11 },
            { label: 'Provinsi belum diisi', jumlah: 3 },
        ],
        kbli: {
            rows: [
                { kode: '41011', nama: 'Konstruksi gedung hunian', jumlah: 9 },
                { kode: '43211', nama: 'Instalasi listrik', jumlah: 6 },
            ],
            total: 2,
            page: 1,
            limit: 8,
        },
        terbaru: [
            { vendor_id: 'v3', nama: 'Sinar Abadi', status: 'Draf', dibuat: '2026-10-20' },
        ],
        aktivitas: [
            { kejadian: 'Dokumen diperbarui', catatan: 'NIB diunggah', waktu: '2026-10-21T08:00:00', vendor_nama: 'Sinar Abadi' },
        ],
        transaksi: [
            { vendor_id: 'v1', nama: 'Sumber Rejeki', jumlah: 4, nilai: 18000000000, predikat: 'Sangat Baik', tren: [1, 2, 2, 4, 3, 6] },
        ],
        opsi: { provinsi: ['DKI Jakarta', 'Jawa Barat'], tahun: [2026, 2025] },
    };
}

/** Daftar demo. */
export function listVendorDummy(params: Record<string, unknown>) {
    return {
        rows: [
            { vendor_id: 'v1', kode: 'V-001', nama: 'Sumber Rejeki', status: 'Terverifikasi', tipe: 'badan', provinsi: 'DKI Jakarta', klasifikasi: 'Kecil', dibuat: '2026-10-18' },
            { vendor_id: 'v2', kode: 'V-002', nama: 'Mitra Karya', status: 'Terverifikasi', tipe: 'badan', provinsi: 'Jawa Barat', klasifikasi: 'Menengah', dibuat: '2026-09-03' },
        ],
        total: 2,
        page: Number(params.page ?? 1) || 1,
        limit: Number(params.limit ?? 10) || 10,
        data_source: 'dummy' as const,
        is_dummy: true,
    };
}
