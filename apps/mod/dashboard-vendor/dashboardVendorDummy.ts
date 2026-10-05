/**
 * Data contoh (demo) dashboard vendor — dipakai hanya saat data_source=dummy (non-production).
 */

/** Satu bagian kelengkapan profil (Identitas, PIC, dst). */
export type VendorDashCompletionSection = {
    key: string;
    title: string;
    percent: number;
    complete: boolean;
};

/** Satu baris "Perlu Tindakan". */
export type VendorDashAction = {
    key: string;
    title: string;
    desc: string;
    badge: string;
    severity: 'danger' | 'warn' | 'info';
};

/** Satu baris tabel tender & aanwijzing terbaru. */
export type VendorDashTenderRow = {
    paket_id: string;
    kode: string;
    judul: string;
    tahap: string;
    batas_waktu: string | null;
    status: string;
    status_severity: 'success' | 'info' | 'warn' | 'secondary';
    action_label: string;
};

/** Satu baris tabel dokumen & legalitas. */
export type VendorDashDokumenRow = {
    jenis: string;
    status: string;
    status_severity: 'success' | 'warn' | 'danger' | 'info' | 'secondary';
    berlaku_sampai: string | null;
};

/** Satu baris aktivitas terakhir. */
export type VendorDashActivityRow = {
    title: string;
    desc: string;
    waktu: string;
    severity: 'success' | 'info' | 'warn';
};

/** Payload lengkap dashboard vendor. */
export type VendorDashboardSummary = {
    data_source: 'live' | 'dummy';
    is_dummy: boolean;
    vendor: {
        vendor_id: string | null;
        nama: string;
        kode: string;
        status_label: string;
        status_severity: 'success' | 'warn' | 'danger' | 'info';
    };
    stats: {
        undangan_minggu_ini: number;
        undangan_total: number;
        tender_aktif: number;
        tender_aktif_segera: number;
        dokumen_kedaluwarsa: number;
        dokumen_kedaluwarsa_hari: number;
        kontrak_berjalan: number;
        kontrak_nilai_label: string;
    };
    completeness: {
        percent: number;
        sections: VendorDashCompletionSection[];
    };
    perlu_tindakan: VendorDashAction[];
    tender_terbaru: VendorDashTenderRow[];
    dokumen: VendorDashDokumenRow[];
    aktivitas: VendorDashActivityRow[];
};

/** Ringkasan dashboard vendor — data contoh statis (tanpa Knex). */
export function getDashboardVendorSummaryDummy(
    _params: Record<string, unknown>,
): VendorDashboardSummary {
    return {
        data_source: 'dummy',
        is_dummy: true,
        vendor: {
            vendor_id: 'dummy-vendor-0004',
            nama: 'PT Jaya Merdeka',
            kode: 'VND-0004',
            status_label: 'Perlu Dilengkapi',
            status_severity: 'warn',
        },
        stats: {
            undangan_minggu_ini: 2,
            undangan_total: 5,
            tender_aktif: 3,
            tender_aktif_segera: 2,
            dokumen_kedaluwarsa: 2,
            dokumen_kedaluwarsa_hari: 30,
            kontrak_berjalan: 4,
            kontrak_nilai_label: 'Rp3,45 M',
        },
        completeness: {
            percent: 62,
            sections: [
                { key: 'identitas', title: 'Identitas', percent: 100, complete: true },
                { key: 'pic', title: 'PIC', percent: 100, complete: true },
                { key: 'alamat', title: 'Alamat', percent: 100, complete: true },
                { key: 'nib', title: 'NIB & KBLI', percent: 75, complete: false },
                { key: 'izin', title: 'Izin & Dokumen', percent: 40, complete: false },
                { key: 'akta', title: 'Akta', percent: 60, complete: false },
                { key: 'manajerial', title: 'Manajerial', percent: 30, complete: false },
                { key: 'pembayaran', title: 'Pembayaran', percent: 0, complete: false },
            ],
        },
        perlu_tindakan: [
            {
                key: 'kategori',
                title: 'Lengkapi kategori & klasifikasi usaha',
                desc: 'Lengkapi data kategori dan klasifikasi usaha.',
                badge: 'Hari ini',
                severity: 'danger',
            },
            {
                key: 'npwp',
                title: 'Unggah NPWP perusahaan',
                desc: 'NPWP diperlukan untuk verifikasi.',
                badge: 'Wajib',
                severity: 'danger',
            },
            {
                key: 'izin-usaha',
                title: 'Perbarui izin usaha',
                desc: 'Izin usaha akan kedaluwarsa.',
                badge: '12 hari lagi',
                severity: 'warn',
            },
            {
                key: 'rekening',
                title: 'Tambahkan rekening pembayaran',
                desc: 'Lengkapi informasi rekening untuk pembayaran.',
                badge: 'Belum lengkap',
                severity: 'warn',
            },
        ],
        tender_terbaru: [
            {
                paket_id: 'dummy-1',
                kode: 'TND-2026-0108',
                judul: 'Pengadaan Perangkat Jaringan',
                tahap: 'Pemasukan Penawaran',
                batas_waktu: '08 Okt 2026, 14:00',
                status: 'Aktif',
                status_severity: 'success',
                action_label: 'Lihat',
            },
            {
                paket_id: 'dummy-2',
                kode: 'TND-2026-0105',
                judul: 'Jasa Pemeliharaan Gedung',
                tahap: 'Aanwijzing',
                batas_waktu: '06 Okt 2026, 10:00',
                status: 'Terjadwal',
                status_severity: 'info',
                action_label: 'Gabung',
            },
            {
                paket_id: 'dummy-3',
                kode: 'TND-2026-0097',
                judul: 'Pengadaan ATK Tahunan',
                tahap: 'Evaluasi',
                batas_waktu: '10 Okt 2026',
                status: 'Dalam Evaluasi',
                status_severity: 'warn',
                action_label: 'Detail',
            },
            {
                paket_id: 'dummy-4',
                kode: 'TND-2026-0091',
                judul: 'Renovasi Ruang Rapat',
                tahap: 'Pengumuman',
                batas_waktu: '12 Okt 2026',
                status: 'Diundang',
                status_severity: 'secondary',
                action_label: 'Lihat',
            },
        ],
        dokumen: [
            { jenis: 'NIB', status: 'Valid', status_severity: 'success', berlaku_sampai: '12 Des 2027' },
            { jenis: 'NPWP', status: 'Belum Diunggah', status_severity: 'secondary', berlaku_sampai: null },
            { jenis: 'Izin Usaha', status: 'Kedaluwarsa', status_severity: 'danger', berlaku_sampai: '17 hari lagi' },
            { jenis: 'Akta Perusahaan', status: 'Dalam Verifikasi', status_severity: 'info', berlaku_sampai: null },
        ],
        aktivitas: [
            {
                title: 'Penawaran berhasil dikirim',
                desc: 'TND-2026-0108 — Pengadaan Perangkat Jaringan',
                waktu: 'Hari ini, 10:24',
                severity: 'success',
            },
            {
                title: 'Undangan tender baru diterima',
                desc: 'TND-2026-0091 — Renovasi Ruang Rapat',
                waktu: 'Kemarin, 16:15',
                severity: 'info',
            },
            {
                title: 'Data PIC diperbarui',
                desc: 'Perubahan informasi kontak PIC',
                waktu: '02 Okt 2026, 09:12',
                severity: 'info',
            },
        ],
    };
}
