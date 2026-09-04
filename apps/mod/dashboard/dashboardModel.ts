/** Titik kepadatan customer untuk heatmap Indonesia. */
export type DashboardHeatmapPoint = {
    lat: number;
    lon: number;
    city: string;
    customer_count: number;
    intensity: number;
};

/** Kontrak tunggal payload halaman awal dashboard. */
export type DashboardSummary = {
    profile: {
        display_name: string;
        username: string;
        avatar: string | null;
        last_login: string | Date | null;
    };
    period: {
        month: string;
        label: string;
    };
    kpi: {
        total_customers: number;
        active_customers: number;
        orders_this_month: number;
        order_value_this_month: number;
    };
    trend: {
        labels: string[];
        customers: number[];
        orders: number[];
        revenue: number[];
    };
    order_status: {
        key: string;
        label: string;
        count: number;
        pct: number;
        color: string;
    }[];
    recent_orders: {
        order_number: string;
        customer_name: string;
        order_date: string | Date;
        total_amount: number;
        status: string;
    }[];
    heatmap: {
        available: boolean;
        points: DashboardHeatmapPoint[];
        located_customers: number;
        message: string;
    };
    news: Record<string, unknown>[];
    announcements: Record<string, unknown>[];
    data_source: 'live' | 'dummy';
    is_dummy: boolean;
    _dummy_note?: string;
};

/** Ubah tanggal acuan menjadi identitas dan label bulan Indonesia. */
export function resolveDashboardPeriod(nowInput: unknown = new Date()): DashboardSummary['period'] {
    const parsed = nowInput instanceof Date ? nowInput : new Date(String(nowInput));
    const now = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
    const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const label = new Intl.DateTimeFormat('id-ID', {
        month: 'long',
        year: 'numeric',
    }).format(now);

    return { month, label };
}

/** Normalisasi koordinat valid yang masih berada dalam batas Indonesia. */
export function normalizeHeatmapPoints(rows: Record<string, unknown>[]): DashboardHeatmapPoint[] {
    return rows.flatMap((row) => {
        const lat = Number(row.lat);
        const lon = Number(row.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
            return [];
        }
        if (lat < -11.5 || lat > 6.5 || lon < 94.5 || lon > 141.5) {
            return [];
        }
        const customerCount = Math.max(1, Number(row.customer_count) || 1);

        return [{
            lat,
            lon,
            city: String(row.city ?? 'Indonesia'),
            customer_count: customerCount,
            intensity: Math.min(1, customerCount / 4),
        }];
    });
}
