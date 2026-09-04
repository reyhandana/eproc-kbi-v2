import type { DashboardSummary } from './dashboardModel.js';
import { resolveDashboardPeriod } from './dashboardModel.js';

/** Dataset demo lengkap untuk preview dashboard di lingkungan development. */
export function getDashboardSummaryDummy(params: Record<string, unknown> = {}): DashboardSummary {
    const user = (params.user ?? {}) as Record<string, unknown>;
    const period = resolveDashboardPeriod(params.now);

    return {
        profile: {
            display_name: String(user.nama ?? user.username ?? 'Pengguna'),
            username: String(user.username ?? ''),
            avatar: user.avatar ? String(user.avatar) : null,
            last_login: user.last_login ? String(user.last_login) : null,
        },
        period,
        kpi: {
            total_customers: 2458,
            active_customers: 1872,
            orders_this_month: 1362,
            order_value_this_month: 3_750_000_000,
        },
        trend: {
            labels: ['Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu'],
            customers: [168, 194, 207, 231, 224, 248],
            orders: [980, 1088, 1142, 1196, 1284, 1362],
            revenue: [2_180_000_000, 2_420_000_000, 2_690_000_000, 3_020_000_000, 3_310_000_000, 3_750_000_000],
        },
        order_status: [
            { key: 'DELIVERED', label: 'Selesai', count: 768, pct: 56.4, color: '#22a06b' },
            { key: 'SHIPPED', label: 'Dikirim', count: 296, pct: 21.7, color: '#3b82f6' },
            { key: 'PENDING', label: 'Menunggu', count: 214, pct: 15.7, color: '#f59e0b' },
            { key: 'CANCELLED', label: 'Dibatalkan', count: 84, pct: 6.2, color: '#ef4444' },
        ],
        recent_orders: [
            { order_number: 'ORD-2026-00821', customer_name: 'Budi Santoso', order_date: '2026-08-28', total_amount: 4_850_000, status: 'DELIVERED' },
            { order_number: 'ORD-2026-00820', customer_name: 'Siti Nurhaliza', order_date: '2026-08-28', total_amount: 2_150_000, status: 'SHIPPED' },
            { order_number: 'ORD-2026-00819', customer_name: 'Andi Wijaya', order_date: '2026-08-27', total_amount: 7_320_000, status: 'PENDING' },
            { order_number: 'ORD-2026-00818', customer_name: 'Dewi Lestari', order_date: '2026-08-27', total_amount: 1_890_000, status: 'DELIVERED' },
            { order_number: 'ORD-2026-00817', customer_name: 'Rudi Hartono', order_date: '2026-08-26', total_amount: 5_640_000, status: 'PROCESSING' },
        ],
        heatmap: {
            available: true,
            located_customers: 2148,
            message: '',
            points: [
                { lat: -6.208, lon: 106.845, city: 'Jakarta', customer_count: 24, intensity: 1 },
                { lat: -6.917, lon: 107.619, city: 'Bandung', customer_count: 18, intensity: 1 },
                { lat: -7.257, lon: 112.752, city: 'Surabaya', customer_count: 16, intensity: 1 },
                { lat: 3.595, lon: 98.672, city: 'Medan', customer_count: 11, intensity: 1 },
                { lat: -5.147, lon: 119.432, city: 'Makassar', customer_count: 10, intensity: 1 },
                { lat: -8.67, lon: 115.212, city: 'Denpasar', customer_count: 8, intensity: 1 },
            ],
        },
        news: [
            {
                id: 1,
                judul: 'Peningkatan layanan pelanggan kuartal ketiga',
                ringkasan: 'Tim layanan mencatat peningkatan waktu respons dan kepuasan pelanggan.',
                isi: '<p>Tim layanan menyelesaikan pembaruan SLA internal dan membuka kanal eskalasi baru untuk pelanggan prioritas.</p><p>Hasil awal menunjukkan waktu respons turun 18% dibanding kuartal sebelumnya.</p>',
                jenis: 'berita',
                publish_start: '2026-08-28T02:00:00.000Z',
            },
            {
                id: 2,
                judul: 'Pembaruan proses pemenuhan pesanan',
                ringkasan: 'Alur pemrosesan baru membantu pesanan bergerak lebih cepat dan transparan.',
                isi: '<p>Status pesanan kini diperbarui otomatis di setiap tahap pemenuhan sehingga tim operasional dapat memantau progres tanpa mengecek berkas manual.</p>',
                jenis: 'berita',
                publish_start: '2026-08-27T02:00:00.000Z',
            },
            {
                id: 3,
                judul: 'Program apresiasi pelanggan aktif',
                ringkasan: 'Program apresiasi baru tersedia bagi pelanggan dengan aktivitas terbaik.',
                isi: '<p>Program ini memberikan penghargaan berkala kepada pelanggan dengan frekuensi order tertinggi pada periode berjalan.</p>',
                jenis: 'blog',
                publish_start: '2026-08-26T02:00:00.000Z',
            },
        ],
        announcements: [
            {
                id: 11,
                judul: 'Pemeliharaan sistem terjadwal',
                ringkasan: 'Pemeliharaan singkat dilakukan Sabtu pukul 22.00 WIB.',
                isi: '<p>Layanan dapat mengalami gangguan singkat selama proses pemeliharaan. Mohon simpan pekerjaan penting sebelum jadwal dimulai.</p>',
                jenis: 'pengumuman',
                publish_start: '2026-08-27T00:00:00.000Z',
                publish_end: '2026-08-31T23:59:59.000Z',
            },
            {
                id: 12,
                judul: 'Validasi data customer',
                ringkasan: 'Mohon periksa kelengkapan profil customer sebelum akhir bulan.',
                isi: '<p>Pastikan alamat, kontak, dan status aktif customer sudah sesuai agar proses order dan pelaporan bulanan berjalan lancar.</p>',
                jenis: 'pengumuman',
                publish_start: '2026-08-25T00:00:00.000Z',
                publish_end: '2026-09-05T23:59:59.000Z',
            },
        ],
        data_source: 'dummy',
        is_dummy: true,
        _dummy_note: 'Dataset demo halaman awal aplikasi.',
    };
}
