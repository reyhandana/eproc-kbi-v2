/**
 * Opsi kategori pengadaan (Barang / Jasa / Konstruksi / Konsultansi).
 * SSOT untuk form paket, procurement-request, request (Kategori Kebutuhan), vendor.
 */
export const EPROC_KATEGORI_OPTIONS = [
    'Barang',
    'Jasa Lainnya',
    'Pekerjaan Konstruksi',
    'Jasa Konsultansi',
] as const;

/** Tipe string nilai kategori dari daftar tetap. */
export type EprocKategori = (typeof EPROC_KATEGORI_OPTIONS)[number];
