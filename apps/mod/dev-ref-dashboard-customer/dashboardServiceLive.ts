/**
 * Agregasi live dashboard dari ex_customers + ex_orders.
 */

import type { Knex } from 'knex';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import type { DashboardSummary } from './dashboardDummy.js';
import {
  defaultPeriodRange,
  formatPeriodLabelId,
  parseDateYmd,
  pctChange,
} from './helpers.js';

/** Ambil angka dari hasil count/sum Knex. */
function num(row: Record<string, unknown> | undefined, key = 'c'): number {
  return Number(row?.[key] ?? 0);
}

/** Pastikan tabel sample tersedia. */
async function assertTables(knex: Knex): Promise<void> {
  const hasC = await knex.schema.hasTable('ex_customers');
  const hasO = await knex.schema.hasTable('ex_orders');
  if (!hasC || !hasO) {
    throw errValidate('Data contoh pelanggan atau pesanan tidak tersedia.');
  }
}

/** Offset bulan dari tanggal YMD (negatif = mundur). */
function shiftMonthYmd(ymd: string, deltaMonths: number): { from: string; to: string } {
  const [y, m] = ymd.split('-').map((x) => Number(x));
  const base = new Date(y, m - 1 + deltaMonths, 1);
  const end = new Date(base.getFullYear(), base.getMonth() + 1, 0);
  /** Format Date ke YYYY-MM-DD. */
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { from: fmt(base), to: fmt(end) };
}

/** Label bulan singkat Indonesia. */
function monthShortId(ymd: string): string {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const m = Number(ymd.slice(5, 7));
  return months[m - 1] ?? ymd;
}

/** Warna donut status order. */
const STATUS_COLORS: Record<string, { label: string; color: string }> = {
  PENDING: { label: 'Pending', color: '#f59e0b' },
  DELIVERED: { label: 'Completed', color: '#22c55e' },
  SHIPPED: { label: 'Shipped', color: '#3b82f6' },
  CANCELLED: { label: 'Cancelled', color: '#ef4444' },
  PROCESSING: { label: 'Processing', color: '#64748b' },
  RETURNED: { label: 'Returned', color: '#94a3b8' },
};

/** Ikon & warna metode pembayaran. */
const PAYMENT_META: Record<string, { label: string; icon: string; color: string }> = {
  TRANSFER: { label: 'Transfer', icon: 'pi pi-building', color: '#3b82f6' },
  CREDIT_CARD: { label: 'Credit Card', icon: 'pi pi-credit-card', color: '#8b5cf6' },
  COD: { label: 'Cash', icon: 'pi pi-wallet', color: '#22c55e' },
  EWALLET: { label: 'E-Wallet', icon: 'pi pi-mobile', color: '#f59e0b' },
  QRIS: { label: 'QRIS', icon: 'pi pi-qrcode', color: '#06b6d4' },
};

/** Ringkasan live dari database. */
export async function getDashboardSummaryLive(
  knex: Knex,
  params: Record<string, unknown>,
): Promise<DashboardSummary> {
  await assertTables(knex);

  const defaults = defaultPeriodRange();
  const from = params.period_from ? parseDateYmd(params.period_from) : defaults.from;
  const to = params.period_to ? parseDateYmd(params.period_to) : defaults.to;
  const prev = shiftMonthYmd(from, -1);
  const compareLabel = `vs ${monthShortId(prev.from)} ${prev.from.slice(0, 4)}`;

  // ── KPI customers ──
  const totalCustomers = num((await knex('ex_customers').count('* as c').first()) as Record<string, unknown>);
  const activeCustomers = num(
    (await knex('ex_customers').where('status', 'ACTIVE').count('* as c').first()) as Record<string, unknown>,
  );
  const verifiedCount = num(
    (await knex('ex_customers').where('verified', true).count('* as c').first()) as Record<string, unknown>,
  );
  const unverifiedCount = Math.max(0, totalCustomers - verifiedCount);

  const newCustNow = num(
    (await knex('ex_customers')
      .where('date_added', '>=', from)
      .andWhere('date_added', '<=', to)
      .count('* as c')
      .first()) as Record<string, unknown>,
  );
  const newCustPrev = num(
    (await knex('ex_customers')
      .where('date_added', '>=', prev.from)
      .andWhere('date_added', '<=', prev.to)
      .count('* as c')
      .first()) as Record<string, unknown>,
  );

  // Active with order in last 12 months
  const active12 = new Date();
  active12.setMonth(active12.getMonth() - 12);
  const active12Ymd = active12.toISOString().slice(0, 10);
  const activeWithOrders = num(
    (await knex('ex_customers')
      .where('status', 'ACTIVE')
      .andWhere(function activeScope() {
        this.where('last_order_date', '>=', active12Ymd).orWhereNull('last_order_date');
      })
      .count('* as c')
      .first()) as Record<string, unknown>,
  );

  // ── KPI orders / revenue (period) ──
  const ordersNow = (await knex('ex_orders')
    .where('order_date', '>=', from)
    .andWhere('order_date', '<=', to)
    .select(knex.raw('COUNT(*)::int as c'), knex.raw('COALESCE(SUM(total_amount), 0) as s'))
    .first()) as Record<string, unknown> | undefined;
  const ordersPrev = (await knex('ex_orders')
    .where('order_date', '>=', prev.from)
    .andWhere('order_date', '<=', prev.to)
    .select(knex.raw('COUNT(*)::int as c'), knex.raw('COALESCE(SUM(total_amount), 0) as s'))
    .first()) as Record<string, unknown> | undefined;

  const totalOrdersAll = num((await knex('ex_orders').count('* as c').first()) as Record<string, unknown>);
  const revenueAllRow = (await knex('ex_orders')
    .select(knex.raw('COALESCE(SUM(total_amount), 0) as s'))
    .first()) as Record<string, unknown> | undefined;
  const totalRevenueAll = Number(revenueAllRow?.s ?? 0);

  const ordersPeriod = num(ordersNow, 'c');
  const revenuePeriod = Number(ordersNow?.s ?? 0);
  const ordersPrevN = num(ordersPrev, 'c');
  const revenuePrevN = Number(ordersPrev?.s ?? 0);
  const aov = ordersPeriod > 0 ? revenuePeriod / ordersPeriod : 0;
  const aovPrev = ordersPrevN > 0 ? revenuePrevN / ordersPrevN : 0;

  // Customer change: compare counts by date_added buckets roughly via newCust MoM as proxy for KPI delta
  const custChange = pctChange(totalCustomers, Math.max(totalCustomers - newCustNow, 1));
  const activeChange = pctChange(activeWithOrders || activeCustomers, Math.max((activeWithOrders || activeCustomers) - newCustNow, 1));

  // ── Revenue trend 12 months ending at period `to` ──
  const trendEnd = new Date(`${to}T00:00:00`);
  const trendLabels: string[] = [];
  const trendValues: number[] = [];
  for (let i = 11; i >= 0; i -= 1) {
    const d = new Date(trendEnd.getFullYear(), trendEnd.getMonth() - i, 1);
    const end = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    const fmt = (x: Date) =>
      `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
    const mf = fmt(d);
    const mt = fmt(end);
    const row = (await knex('ex_orders')
      .where('order_date', '>=', mf)
      .andWhere('order_date', '<=', mt)
      .select(knex.raw('COALESCE(SUM(total_amount), 0) as s'))
      .first()) as Record<string, unknown> | undefined;
    trendLabels.push(monthShortId(mf));
    trendValues.push(Number(row?.s ?? 0));
  }

  // ── Order status distribution (all time for donut scale like mockup) ──
  const statusRows = (await knex('ex_orders')
    .select('status')
    .count('* as c')
    .groupBy('status')) as { status: string; c: unknown }[];
  const statusTotal = statusRows.reduce((acc, r) => acc + Number(r.c), 0) || 1;
  const orderStatus = statusRows
    .map((r) => {
      const meta = STATUS_COLORS[r.status] ?? { label: r.status, color: '#64748b' };
      const count = Number(r.c);
      return {
        key: r.status,
        label: meta.label,
        count,
        pct: Math.round((count / statusTotal) * 1000) / 10,
        color: meta.color,
      };
    })
    .sort((a, b) => b.count - a.count);

  // ── Top cities ──
  const cityRows = (await knex('ex_orders')
    .whereNotNull('shipping_city')
    .andWhere('shipping_city', '!=', '')
    .select('shipping_city as city')
    .count('* as c')
    .groupBy('shipping_city')
    .orderBy('c', 'desc')
    .limit(8)) as { city: string; c: unknown }[];
  const topCities = cityRows.map((r) => ({ city: String(r.city), orders: Number(r.c) }));

  // ── Payment methods ──
  const payRows = (await knex('ex_orders')
    .select('payment_method')
    .count('* as c')
    .groupBy('payment_method')) as { payment_method: string; c: unknown }[];
  const payTotal = payRows.reduce((acc, r) => acc + Number(r.c), 0) || 1;
  const paymentMethods = payRows
    .map((r) => {
      const meta = PAYMENT_META[r.payment_method] ?? {
        label: r.payment_method,
        icon: 'pi pi-money-bill',
        color: '#64748b',
      };
      return {
        key: r.payment_method,
        label: meta.label,
        pct: Math.round((Number(r.c) / payTotal) * 1000) / 10,
        icon: meta.icon,
        color: meta.color,
      };
    })
    .sort((a, b) => b.pct - a.pct);

  // ── Sparklines (last 7 days in period window) ──
  const sparkRevenue: number[] = [];
  const sparkOrders: number[] = [];
  const sparkCust: number[] = [];
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(`${to}T00:00:00`);
    d.setDate(d.getDate() - i);
    const ymd = d.toISOString().slice(0, 10);
    const oRow = (await knex('ex_orders')
      .where('order_date', ymd)
      .select(knex.raw('COUNT(*)::int as c'), knex.raw('COALESCE(SUM(total_amount), 0) as s'))
      .first()) as Record<string, unknown> | undefined;
    const cRow = (await knex('ex_customers').where('date_added', ymd).count('* as c').first()) as
      | Record<string, unknown>
      | undefined;
    sparkOrders.push(num(oRow, 'c'));
    sparkRevenue.push(Number(oRow?.s ?? 0) / 1_000_000);
    sparkCust.push(num(cRow, 'c'));
  }

  // ── Recent orders ──
  const recentRows = await knex('ex_orders as o')
    .leftJoin('ex_customers as c', 'c.id', 'o.customer_id')
    .select(
      'o.order_number',
      'o.order_date',
      'o.total_amount',
      'o.status',
      'o.payment_method',
      'c.name as customer_name',
    )
    .orderBy('o.order_date', 'desc')
    .orderBy('o.id', 'desc')
    .limit(8);

  const recentOrders = recentRows.map((r) => ({
    order_number: String(r.order_number ?? ''),
    customer_name: String(r.customer_name ?? '—'),
    order_date: r.order_date != null ? parseDateYmd(r.order_date) : '',
    total_amount: Number(r.total_amount ?? 0),
    status: String(r.status ?? ''),
    payment_method: String(r.payment_method ?? ''),
  }));

  // ── Top customers ──
  const topCustRows = await knex('ex_customers')
    .select('name', 'company', 'city', 'total_spent', 'rating', 'avatar_url')
    .orderBy('total_spent', 'desc')
    .limit(8);

  const topCustomers = topCustRows.map((r) => ({
    name: String(r.name ?? ''),
    company: r.company != null ? String(r.company) : '',
    city: r.city != null ? String(r.city) : '',
    total_spent: Number(r.total_spent ?? 0),
    rating: r.rating != null ? Number(r.rating) : 0,
    avatar_url: r.avatar_url != null ? String(r.avatar_url) : '',
  }));

  // ── Follow-ups (derived: pending orders + unverified) ──
  const pendingFollow = await knex('ex_orders as o')
    .leftJoin('ex_customers as c', 'c.id', 'o.customer_id')
    .whereIn('o.status', ['PENDING', 'PROCESSING'])
    .select('o.order_number', 'o.order_date', 'c.name', 'c.company', 'o.status')
    .orderBy('o.order_date', 'asc')
    .limit(6);

  const followUps = pendingFollow.map((r, idx) => {
    const tones = ['blue', 'green', 'purple', 'orange'];
    const icons = ['pi pi-building', 'pi pi-phone', 'pi pi-desktop', 'pi pi-envelope'];
    const due = new Date();
    due.setDate(due.getDate() + idx + 1);
    const dueYmd = due.toISOString().slice(0, 10);
    const rel = idx === 0 ? 'Besok' : `${idx + 1} hari`;
    return {
      title: String(r.company || r.name || r.order_number || 'Follow-up'),
      description: `Tindak lanjut order ${r.order_number} (${r.status})`,
      due_date: dueYmd,
      due_relative: rel,
      tone: tones[idx % tones.length],
      icon: icons[idx % icons.length],
    };
  });

  // ── Orders by weekday (Postgres DOW: 0=Min … 6=Sab → urut Sen–Min) ──
  const weekdayRows = (await knex('ex_orders')
    .whereBetween('order_date', [from, to])
    .select(knex.raw('EXTRACT(DOW FROM order_date::date)::int as dow'))
    .count('* as c')
    .groupByRaw('EXTRACT(DOW FROM order_date::date)')) as { dow: number; c: unknown }[];
  const weekdayMap = new Map(weekdayRows.map((r) => [Number(r.dow), Number(r.c)]));
  /** Urutan tampilan: Senin (1) … Sabtu (6), Minggu (0). */
  const weekdayOrder = [1, 2, 3, 4, 5, 6, 0];
  const weekdayLabels = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
  const ordersByWeekday = {
    labels: weekdayLabels,
    values: weekdayOrder.map((dow) => weekdayMap.get(dow) ?? 0),
  };

  // ── Period goals (target ≈ 115% periode banding) ──
  const deliveredPeriod = num(
    (await knex('ex_orders')
      .whereBetween('order_date', [from, to])
      .whereIn('status', ['DELIVERED', 'SHIPPED'])
      .count('* as c')
      .first()) as Record<string, unknown> | undefined,
  );
  const deliveredPrev = num(
    (await knex('ex_orders')
      .whereBetween('order_date', [prev.from, prev.to])
      .whereIn('status', ['DELIVERED', 'SHIPPED'])
      .count('* as c')
      .first()) as Record<string, unknown> | undefined,
  );
  /** Hitung % capaian terhadap target (cap 100 untuk progress bar). */
  const goalPct = (current: number, target: number) =>
    target > 0 ? Math.min(100, Math.round((current / target) * 1000) / 10) : 0;
  /** Target = max(banding × 1.15, current × 1.05) agar ada ruang growth. */
  const goalTarget = (current: number, prevVal: number) =>
    Math.max(Math.round(prevVal * 1.15) || 1, Math.round(current * 1.05) || 1);
  const periodGoals = [
    {
      key: 'revenue',
      label: 'Revenue',
      current: revenuePeriod,
      target: goalTarget(revenuePeriod, revenuePrevN),
      pct: 0,
      unit: 'currency' as const,
      color: '#7c3aed',
    },
    {
      key: 'orders',
      label: 'Orders',
      current: ordersPeriod,
      target: goalTarget(ordersPeriod, ordersPrevN),
      pct: 0,
      unit: 'number' as const,
      color: '#2563eb',
    },
    {
      key: 'new_customers',
      label: 'New Customers',
      current: newCustNow,
      target: goalTarget(newCustNow, newCustPrev),
      pct: 0,
      unit: 'number' as const,
      color: '#16a34a',
    },
    {
      key: 'fulfillment',
      label: 'On-time Delivery',
      current: deliveredPeriod,
      target: goalTarget(deliveredPeriod, deliveredPrev),
      pct: 0,
      unit: 'number' as const,
      color: '#0d9488',
    },
  ].map((g) => ({ ...g, pct: goalPct(g.current, g.target) }));

  // ── Rating distribution ──
  const ratingRows = (await knex('ex_customers')
    .whereNotNull('rating')
    .select('rating')
    .count('* as c')
    .groupBy('rating')) as { rating: number; c: unknown }[];
  const ratingTotal = ratingRows.reduce((acc, r) => acc + Number(r.c), 0) || 1;
  const ratingMap = new Map(ratingRows.map((r) => [Number(r.rating), Number(r.c)]));
  const ratingDistribution = [5, 4, 3, 2, 1].map((stars) => {
    const count = ratingMap.get(stars) ?? 0;
    return {
      stars,
      count,
      pct: Math.round((count / ratingTotal) * 1000) / 10,
    };
  });

  const monthNames = [
    'Januari',
    'Februari',
    'Maret',
    'April',
    'Mei',
    'Juni',
    'Juli',
    'Agustus',
    'September',
    'Oktober',
    'November',
    'Desember',
  ];
  const perfMonth = `${monthNames[Number(from.slice(5, 7)) - 1]} ${from.slice(0, 4)}`;

  return {
    period: {
      from,
      to,
      label: formatPeriodLabelId(from, to),
      compare_label: compareLabel,
    },
    kpi: {
      total_customers: totalCustomers,
      total_customers_caption: 'Total terdaftar',
      total_customers_change_pct: custChange,
      active_customers: activeWithOrders || activeCustomers,
      active_customers_caption: 'Aktif (12 bulan terakhir)',
      active_customers_change_pct: activeChange,
      total_orders: totalOrdersAll,
      total_orders_caption: 'Total pesanan',
      total_orders_change_pct: pctChange(ordersPeriod, ordersPrevN),
      total_revenue: totalRevenueAll,
      total_revenue_caption: 'Total pendapatan',
      total_revenue_change_pct: pctChange(revenuePeriod, revenuePrevN),
      avg_order_value: aov,
      avg_order_value_caption: 'Rata-rata per pesanan',
      avg_order_value_change_pct: pctChange(aov, aovPrev),
    },
    revenue_trend: { labels: trendLabels, values: trendValues },
    order_status: orderStatus,
    order_status_total: statusTotal,
    top_cities: topCities,
    verified: {
      verified: verifiedCount,
      unverified: unverifiedCount,
      verified_pct: totalCustomers
        ? Math.round((verifiedCount / totalCustomers) * 1000) / 10
        : 0,
      unverified_pct: totalCustomers
        ? Math.round((unverifiedCount / totalCustomers) * 1000) / 10
        : 0,
    },
    payment_methods: paymentMethods,
    performance: {
      month_label: perfMonth,
      revenue: revenuePeriod,
      revenue_change_pct: pctChange(revenuePeriod, revenuePrevN),
      orders: ordersPeriod,
      orders_change_pct: pctChange(ordersPeriod, ordersPrevN),
      new_customers: newCustNow,
      new_customers_change_pct: pctChange(newCustNow, newCustPrev),
      sparklines: {
        revenue: sparkRevenue,
        orders: sparkOrders,
        new_customers: sparkCust,
      },
    },
    recent_orders: recentOrders,
    recent_orders_meta: { shown: recentOrders.length, total_in_period: ordersPeriod },
    top_customers: topCustomers,
    follow_ups: followUps,
    orders_by_weekday: ordersByWeekday,
    period_goals: periodGoals,
    rating_distribution: ratingDistribution,
    data_source: 'live',
    is_dummy: false,
  };
}
