import type { Knex } from 'knex';
import type { DashboardSummary } from './dashboardModel.js';
import { normalizeHeatmapPoints, resolveDashboardPeriod } from './dashboardModel.js';

/** Warna dan label status pesanan pada ringkasan. */
const ORDER_STATUS_META: Record<string, { label: string; color: string }> = {
    DELIVERED: { label: 'Selesai', color: '#22a06b' },
    SHIPPED: { label: 'Dikirim', color: '#3b82f6' },
    PROCESSING: { label: 'Diproses', color: '#8b5cf6' },
    PENDING: { label: 'Menunggu', color: '#f59e0b' },
    RETURNED: { label: 'Dikembalikan', color: '#64748b' },
    CANCELLED: { label: 'Dibatalkan', color: '#ef4444' },
};

/** Nama bulan singkat untuk sumbu grafik. */
const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/** Ubah Date menjadi YYYY-MM-DD tanpa pergeseran zona waktu. */
function dateYmd(date: Date): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Buat batas awal dan akhir eksklusif suatu bulan. */
function monthBounds(base: Date, offset = 0): { from: string; toExclusive: string; label: string } {
    const from = new Date(base.getFullYear(), base.getMonth() + offset, 1);
    const to = new Date(from.getFullYear(), from.getMonth() + 1, 1);

    return {
        from: dateYmd(from),
        toExclusive: dateYmd(to),
        label: MONTH_LABELS[from.getMonth()] ?? '',
    };
}

/** Ambil angka dari hasil agregat Knex. */
function numericValue(row: Record<string, unknown> | undefined, key: string): number {
    return Number(row?.[key] ?? 0);
}

/** Profil ringan user untuk panel selamat datang. */
async function fetchProfile(knex: Knex, userId: string): Promise<DashboardSummary['profile']> {
    /** Baris profil publik milik user aktif. */
    const row = await knex('fw_users')
        .where({ user_id: userId })
        .select('username', 'nama', 'avatar', 'last_login')
        .first();
    /** Profil ternormalisasi agar nullable aman dibaca UI. */
    const user = (row ?? {}) as Record<string, unknown>;

    return {
        display_name: String(user.nama ?? user.username ?? 'Pengguna'),
        username: String(user.username ?? ''),
        avatar: user.avatar ? String(user.avatar) : null,
        last_login: (user.last_login as string | Date | null | undefined) ?? null,
    };
}

/** Bentuk agregat kosong saat tabel contoh customer/order belum tersedia. */
function emptyBusinessSummary(): Pick<DashboardSummary, 'kpi' | 'trend' | 'order_status' | 'recent_orders' | 'heatmap'> {
    return {
        kpi: {
            total_customers: 0,
            active_customers: 0,
            orders_this_month: 0,
            order_value_this_month: 0,
        },
        trend: { labels: [], customers: [], orders: [], revenue: [] },
        order_status: [],
        recent_orders: [],
        heatmap: {
            available: false,
            points: [],
            located_customers: 0,
            message: 'Data lokasi customer belum tersedia.',
        },
    };
}

/** Ambil titik customer PostGIS dan kembalikan fallback aman bila geom belum siap. */
async function fetchHeatmap(knex: Knex): Promise<DashboardSummary['heatmap']> {
    if (!(await knex.schema.hasColumn('ex_customers', 'geom'))) {
        return {
            available: false,
            points: [],
            located_customers: 0,
            message: 'Koordinat customer belum tersedia.',
        };
    }

    try {
        const rows = await knex('ex_customers')
            .whereNotNull('geom')
            .select('city')
            .select(knex.raw('ST_Y(geom::geometry) AS lat'))
            .select(knex.raw('ST_X(geom::geometry) AS lon'))
            .select(knex.raw('1::int AS customer_count'));
        const points = normalizeHeatmapPoints(rows as Record<string, unknown>[]);

        return {
            available: points.length > 0,
            points,
            located_customers: points.length,
            message: points.length ? '' : 'Belum ada customer Indonesia yang memiliki koordinat.',
        };
    } catch {
        return {
            available: false,
            points: [],
            located_customers: 0,
            message: 'Peta lokasi belum dapat ditampilkan.',
        };
    }
}

/** Rekap customer dan order dari tabel contoh bawaan aplikasi. */
async function fetchBusinessSummary(
    knex: Knex,
    now: Date,
): Promise<Pick<DashboardSummary, 'kpi' | 'trend' | 'order_status' | 'recent_orders' | 'heatmap'>> {
    /** Ketersediaan tabel contoh customer untuk agregasi live. */
    const hasCustomers = await knex.schema.hasTable('ex_customers');
    /** Ketersediaan tabel contoh order untuk agregasi live. */
    const hasOrders = await knex.schema.hasTable('ex_orders');
    if (!hasCustomers || !hasOrders) {
        return emptyBusinessSummary();
    }

    /** Rentang tanggal bulan berjalan dengan batas akhir eksklusif. */
    const currentMonth = monthBounds(now);
    /** Hasil query independen yang membentuk KPI, tabel, status, dan peta. */
    const [customerRow, activeRow, orderMonthRow, statusRows, recentRows, heatmap] = await Promise.all([
        knex('ex_customers').count('* as total').first(),
        knex('ex_customers').where({ status: 'ACTIVE' }).count('* as total').first(),
        knex('ex_orders')
            .where('order_date', '>=', currentMonth.from)
            .andWhere('order_date', '<', currentMonth.toExclusive)
            .select(knex.raw('COUNT(*)::int AS total'), knex.raw('COALESCE(SUM(total_amount), 0) AS amount'))
            .first(),
        knex('ex_orders').select('status').count('* as total').groupBy('status').orderBy('total', 'desc'),
        knex('ex_orders as o')
            .leftJoin('ex_customers as c', 'c.id', 'o.customer_id')
            .select('o.order_number', 'o.order_date', 'o.total_amount', 'o.status', 'c.name as customer_name')
            .orderBy('o.order_date', 'desc')
            .orderBy('o.id', 'desc')
            .limit(5),
        fetchHeatmap(knex),
    ]);

    /** Enam bucket bulanan untuk seri customer baru, order, dan revenue. */
    const monthlyRows = await Promise.all(
        Array.from({ length: 6 }, (_, index) => monthBounds(now, index - 5)).map(async (bounds) => {
            const [customers, orders] = await Promise.all([
                knex('ex_customers')
                    .where('date_added', '>=', bounds.from)
                    .andWhere('date_added', '<', bounds.toExclusive)
                    .count('* as total')
                    .first(),
                knex('ex_orders')
                    .where('order_date', '>=', bounds.from)
                    .andWhere('order_date', '<', bounds.toExclusive)
                    .select(knex.raw('COUNT(*)::int AS total'), knex.raw('COALESCE(SUM(total_amount), 0) AS amount'))
                    .first(),
            ]);

            return {
                label: bounds.label,
                customers: numericValue(customers as Record<string, unknown> | undefined, 'total'),
                orders: numericValue(orders as Record<string, unknown> | undefined, 'total'),
                revenue: numericValue(orders as Record<string, unknown> | undefined, 'amount'),
            };
        }),
    );

    /** Penyebut distribusi status order. */
    const statusTotal = (statusRows as Record<string, unknown>[]).reduce(
        (total, row) => total + numericValue(row, 'total'),
        0,
    );
    /** Distribusi status dengan label dan persentase siap tampil. */
    const orderStatus = (statusRows as Record<string, unknown>[]).map((row) => {
        const key = String(row.status ?? '');
        const count = numericValue(row, 'total');
        const meta = ORDER_STATUS_META[key] ?? { label: key || 'Lainnya', color: '#64748b' };

        return {
            key,
            label: meta.label,
            count,
            pct: statusTotal ? Math.round((count / statusTotal) * 1000) / 10 : 0,
            color: meta.color,
        };
    });

    return {
        kpi: {
            total_customers: numericValue(customerRow as Record<string, unknown> | undefined, 'total'),
            active_customers: numericValue(activeRow as Record<string, unknown> | undefined, 'total'),
            orders_this_month: numericValue(orderMonthRow as Record<string, unknown> | undefined, 'total'),
            order_value_this_month: numericValue(orderMonthRow as Record<string, unknown> | undefined, 'amount'),
        },
        trend: {
            labels: monthlyRows.map((row) => row.label),
            customers: monthlyRows.map((row) => row.customers),
            orders: monthlyRows.map((row) => row.orders),
            revenue: monthlyRows.map((row) => row.revenue),
        },
        order_status: orderStatus,
        recent_orders: (recentRows as Record<string, unknown>[]).map((row) => ({
            order_number: String(row.order_number ?? ''),
            customer_name: String(row.customer_name ?? '—'),
            order_date: row.order_date as string | Date,
            total_amount: Number(row.total_amount ?? 0),
            status: String(row.status ?? ''),
        })),
        heatmap,
    };
}

/** Query berita/pengumuman aktif sesuai jendela publikasi. */
function publishedContentQuery(knex: Knex) {
    const now = knex.fn.now();

    return knex('fw_berita')
        .where({ status: 'published' })
        .where((builder) => {
            void builder.whereNull('publish_start').orWhere('publish_start', '<=', now);
        })
        .where((builder) => {
            void builder.whereNull('publish_end').orWhere('publish_end', '>=', now);
        });
}

/** Ambil tiga berita terbaru dan seluruh pengumuman yang masih berlaku. */
async function fetchPublicContent(
    knex: Knex,
): Promise<Pick<DashboardSummary, 'news' | 'announcements'>> {
    if (!(await knex.schema.hasTable('fw_berita'))) {
        return { news: [], announcements: [] };
    }

    try {
        const columns = [
            'id',
            'judul',
            'ringkasan',
            'isi',
            'gambar_url',
            'jenis',
            'published_at',
            'publish_start',
            'publish_end',
        ];
        const [news, announcements] = await Promise.all([
            publishedContentQuery(knex)
                .whereIn('jenis', ['berita', 'blog'])
                .orderBy('pinned', 'desc')
                .orderBy('publish_start', 'desc')
                .orderBy('published_at', 'desc')
                .limit(3)
                .select(columns),
            publishedContentQuery(knex)
                .andWhere({ jenis: 'pengumuman' })
                .orderBy('pinned', 'desc')
                .orderBy('publish_end', 'asc')
                .orderBy('publish_start', 'desc')
                .select(columns),
        ]);

        return {
            news: news as Record<string, unknown>[],
            announcements: announcements as Record<string, unknown>[],
        };
    } catch {
        return { news: [], announcements: [] };
    }
}

/** Susun payload dashboard live untuk halaman awal aplikasi. */
export async function getDashboardSummaryLive(
    knex: Knex,
    userId: string,
    params: Record<string, unknown> = {},
): Promise<DashboardSummary> {
    /** Waktu acuan opsional untuk test/demo deterministik. */
    const parsedNow = params.now ? new Date(String(params.now)) : new Date();
    /** Waktu valid yang dipakai seluruh agregasi dashboard. */
    const now = Number.isNaN(parsedNow.getTime()) ? new Date() : parsedNow;
    /** Tiga kelompok data independen yang dimuat paralel. */
    const [profile, business, content] = await Promise.all([
        fetchProfile(knex, userId),
        fetchBusinessSummary(knex, now),
        fetchPublicContent(knex),
    ]);

    return {
        profile,
        period: resolveDashboardPeriod(now),
        ...business,
        ...content,
        data_source: 'live',
        is_dummy: false,
    };
}
