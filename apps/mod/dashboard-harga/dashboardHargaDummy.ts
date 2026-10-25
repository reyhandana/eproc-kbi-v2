/** Data demo dashboard harga dengan bentuk identik terhadap sumber live. */

import { CATATAN_SELISIH_KONTRAK, parseHargaFilter } from './helpers.js';

/** Baris demo penawaran lintas wilayah. */
const OFFERS = [
    { nama: 'Laptop Bisnis', satuan: 'unit', wilayah: 'Jakarta', harga: 14500000, vendor_nama: 'Mitra Digital', paket_judul: 'Pengadaan Laptop 2026' },
    { nama: 'Laptop Bisnis', satuan: 'unit', wilayah: 'Jakarta', harga: 15100000, vendor_nama: 'Sumber Teknologi', paket_judul: 'Pengadaan Laptop 2026' },
    { nama: 'Laptop Bisnis', satuan: 'unit', wilayah: 'Bandung', harga: 14200000, vendor_nama: 'Data Prima', paket_judul: 'Perangkat Kerja 2026' },
    { nama: 'Laptop Bisnis', satuan: 'paket', wilayah: 'Surabaya', harga: 28500000, vendor_nama: 'Nusa Komputer', paket_judul: 'Paket Perangkat 2026' },
    { nama: 'Kertas A4 80 gsm', satuan: 'rim', wilayah: 'Jakarta', harga: 67000, vendor_nama: 'Mitra ATK', paket_judul: 'ATK 2026' },
    { nama: 'Kertas A4 80 gsm', satuan: 'rim', wilayah: 'Bandung', harga: 64000, vendor_nama: 'Bandung Office', paket_judul: 'ATK 2026' },
];

/** Opsi filter demo. */
export function getHargaOptionsDummy() {
    return {
        tahun_options: [2026, 2025],
        wilayah: ['Bandung', 'Jakarta', 'Surabaya'],
        jenis_pengadaan: [{ jenis_pengadaan_id: 'barang', jenis_pengadaan_nama: 'Barang' }],
        available: true,
        data_source: 'dummy' as const,
        is_dummy: true,
    };
}

/** Ringkasan matriks dan kualitas demo. */
export function getHargaSummaryDummy(params: Record<string, unknown>) {
    const filter = parseHargaFilter(params);
    return {
        filter,
        kpi: { item: 3, wilayah: 3, baris_harga: OFFERS.length, cakupan_persen: 66.7 },
        matrix: [
            { item_key: 'laptop bisnis::unit', nama: 'Laptop Bisnis', satuan: 'unit', terendah: 14200000, wilayah_terendah: 'Bandung', rata_rata: 14600000, tertinggi: 15100000, wilayah_tertinggi: 'Jakarta' },
            { item_key: 'laptop bisnis::paket', nama: 'Laptop Bisnis', satuan: 'paket', terendah: 28500000, wilayah_terendah: 'Surabaya', rata_rata: 28500000, tertinggi: 28500000, wilayah_tertinggi: 'Surabaya' },
            { item_key: 'kertas a4 80 gsm::rim', nama: 'Kertas A4 80 gsm', satuan: 'rim', terendah: 64000, wilayah_terendah: 'Bandung', rata_rata: 65500, tertinggi: 67000, wilayah_tertinggi: 'Jakarta' },
        ].slice(0, filter.matrix_limit),
        kualitas: {
            harga_kosong: 2,
            satuan_kosong: 1,
            wilayah_kosong: 1,
            rows: [
                { nama: 'Jasa instalasi', paket: 'Perangkat Kerja 2026', vendor: 'Data Prima', masalah: 'Harga kosong atau nol' },
                { nama: 'Kabel jaringan', paket: 'Perangkat Kerja 2026', vendor: 'Data Prima', masalah: 'Satuan kosong' },
                { nama: 'Monitor', paket: 'Pengadaan Laptop 2026', vendor: 'Sumber Teknologi', masalah: 'Wilayah kosong' },
            ],
        },
        available: true,
        data_source: 'dummy' as const,
        is_dummy: true,
        disclaimer: CATATAN_SELISIH_KONTRAK,
    };
}

/** Perbandingan satu item demo per wilayah. */
export function getHargaCompareDummy(params: Record<string, unknown>) {
    const nama = String(params.nama ?? 'Laptop Bisnis');
    const satuan = String(params.satuan ?? 'unit');
    const rows = [
        { wilayah: 'Bandung', jumlah: 1, minimum: 14200000, rata_rata: 14200000, maksimum: 14200000, selisih_rata_rata: -400000 },
        { wilayah: 'Jakarta', jumlah: 2, minimum: 14500000, rata_rata: 14800000, maksimum: 15100000, selisih_rata_rata: 200000 },
    ];
    return { item: { nama, satuan }, rata_rata_semua: 14600000, rows, available: true, data_source: 'dummy' as const, is_dummy: true };
}

/** Detail satu item dan wilayah demo, termasuk contoh tanpa acuan kontrak. */
export function getHargaDetailDummy(params: Record<string, unknown>) {
    const wilayah = String(params.wilayah ?? 'Jakarta');
    const withoutReference = wilayah === 'Bandung';
    return {
        item: { nama: String(params.nama ?? 'Laptop Bisnis'), satuan: String(params.satuan ?? 'unit'), wilayah },
        statistik: { minimum: 14500000, median: 14800000, maksimum: 15100000, vendor_minimum: 'Mitra Digital', vendor_maksimum: 'Sumber Teknologi' },
        penawaran: OFFERS.filter((row) => row.satuan === 'unit' && row.wilayah === wilayah),
        contract_reference: withoutReference ? null : { rata_rata: 14750000, jumlah: 2 },
        contract_message: withoutReference ? 'Belum ada harga kontrak untuk item ini' : '',
        available: true,
        data_source: 'dummy' as const,
        is_dummy: true,
        disclaimer: CATATAN_SELISIH_KONTRAK,
        caution: 'Spesifikasi, jumlah, dan masa berlaku perlu diperiksa sebelum dipakai.',
    };
}
