/**
 * Service live — agregat KPI, cluster kota, status order, tren bulanan (Indonesia).
 */

import type { Knex } from 'knex';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import {
  CITY_PROVINCE,
  INDONESIA_BBOX,
  INDONESIA_CITIES,
  INDONESIA_COUNTRY,
  INDONESIA_PROVINCE_TOTAL,
  INDONESIA_PROVINCES,
  ORDER_STATUS_LABEL,
  citiesInProvince,
  defaultPeriodRange,
  formatPeriodLabelId,
  parseDateYmd,
  pctChange,
  provinceOfCity,
  yearFromPeriod,
} from './helpers.js';

/** Pastikan tabel & kolom geom tersedia. */
async function assertReady(knex: Knex): Promise<void> {
  if (!(await knex.schema.hasTable('ex_customers'))) {
    throw errValidate('Data contoh pelanggan tidak tersedia.');
  }
  if (!(await knex.schema.hasColumn('ex_customers', 'geom'))) {
    throw errValidate('Data lokasi pelanggan belum siap. Hubungi administrator.');
  }
  if (!(await knex.schema.hasTable('ex_orders'))) {
    throw errValidate('Data contoh pesanan tidak tersedia.');
  }
}

/** Parse periode dari params (default tahun berjalan). */
function resolvePeriod(params: Record<string, unknown>): { from: string; to: string } {
  const defaults = defaultPeriodRange();
  const from = params.period_from ? parseDateYmd(params.period_from) : defaults.from;
  const to = params.period_to ? parseDateYmd(params.period_to) : defaults.to;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
    throw errValidate('Rentang tanggal tidak valid.');
  }
  if (from > to) {
    throw errValidate('Tanggal awal tidak boleh setelah tanggal akhir.');
  }
  return { from, to };
}

/** Daftar kota yang lolos filter wilayah. */
function resolveCityFilter(params: Record<string, unknown>): string[] {
  const province = params.province != null ? String(params.province).trim() : '';
  const city = params.city != null ? String(params.city).trim() : '';

  if (city) {
    if (!INDONESIA_CITIES.includes(city)) {
      throw errValidate('Kota di luar wilayah Indonesia tidak didukung pada peta ini.');
    }
    if (province && provinceOfCity(city) !== province) {
      throw errValidate('Kota tidak sesuai dengan provinsi yang dipilih.');
    }
    return [city];
  }
  if (province) {
    if (!INDONESIA_PROVINCES.includes(province)) {
      throw errValidate('Provinsi tidak dikenali.');
    }
    return citiesInProvince(province);
  }
  return [...INDONESIA_CITIES];
}

/** Angka dari baris count/sum Knex. */
function num(row: Record<string, unknown> | undefined, key: string): number {
  return Number(row?.[key] ?? 0);
}

/** Query cluster per kota (centroid + jumlah customer/order/revenue). */
async function loadCityClusters(
  knex: Knex,
  cities: string[],
  period: { from: string; to: string },
) {
  if (cities.length === 0) return [];

  /** Agregat customer + centroid. */
  const custRows = (await knex('ex_customers as c')
    .select('c.city')
    .count('* as customer_count')
    .select(knex.raw('AVG(ST_Y(c.geom::geometry)) AS lat'))
    .select(knex.raw('AVG(ST_X(c.geom::geometry)) AS lon'))
    .whereNotNull('c.geom')
    .whereIn('c.city', cities)
    .whereRaw(
      'ST_X(c.geom::geometry) BETWEEN ? AND ? AND ST_Y(c.geom::geometry) BETWEEN ? AND ?',
      [INDONESIA_BBOX.lonMin, INDONESIA_BBOX.lonMax, INDONESIA_BBOX.latMin, INDONESIA_BBOX.latMax],
    )
    .groupBy('c.city')) as Record<string, unknown>[];

  /** Agregat order/revenue per kota di periode. */
  const orderRows = (await knex('ex_orders as o')
    .join('ex_customers as c', 'c.id', 'o.customer_id')
    .select('c.city')
    .count('* as order_count')
    .sum({ revenue: 'o.total_amount' })
    .whereNotNull('c.geom')
    .whereIn('c.city', cities)
    .whereBetween('o.order_date', [period.from, period.to])
    .groupBy('c.city')) as Record<string, unknown>[];

  const orderMap = new Map(
    orderRows.map((r) => [
      String(r.city),
      { order_count: Number(r.order_count ?? 0), revenue: Number(r.revenue ?? 0) },
    ]),
  );

  return custRows
    .map((r) => {
      const city = String(r.city ?? '');
      const o = orderMap.get(city) ?? { order_count: 0, revenue: 0 };
      return {
        city,
        province: provinceOfCity(city),
        customer_count: Number(r.customer_count ?? 0),
        order_count: o.order_count,
        revenue: o.revenue,
        lat: Number(r.lat),
        lon: Number(r.lon),
      };
    })
    .filter((c) => Number.isFinite(c.lat) && Number.isFinite(c.lon) && c.customer_count > 0)
    .sort((a, b) => b.customer_count - a.customer_count);
}

/** Titik heatmap: tiap customer berbobot jumlah order di periode. */
async function loadHeatPoints(
  knex: Knex,
  cities: string[],
  period: { from: string; to: string },
) {
  if (cities.length === 0) return [];

  const rows = (await knex('ex_customers as c')
    .select('c.id', 'c.name', 'c.code', 'c.city', 'c.company', 'c.status', 'c.email', 'c.phone')
    .select(knex.raw('ST_Y(c.geom::geometry) AS lat'))
    .select(knex.raw('ST_X(c.geom::geometry) AS lon'))
    .select(
      knex.raw(
        `COALESCE((
          SELECT COUNT(*)::int FROM ex_orders o
          WHERE o.customer_id = c.id AND o.order_date BETWEEN ? AND ?
        ), 0) AS order_count`,
        [period.from, period.to],
      ),
    )
    .select(
      knex.raw(
        `COALESCE((
          SELECT SUM(o.total_amount) FROM ex_orders o
          WHERE o.customer_id = c.id AND o.order_date BETWEEN ? AND ?
        ), 0) AS revenue`,
        [period.from, period.to],
      ),
    )
    .whereNotNull('c.geom')
    .whereIn('c.city', cities)
    .whereRaw(
      'ST_X(c.geom::geometry) BETWEEN ? AND ? AND ST_Y(c.geom::geometry) BETWEEN ? AND ?',
      [INDONESIA_BBOX.lonMin, INDONESIA_BBOX.lonMax, INDONESIA_BBOX.latMin, INDONESIA_BBOX.latMax],
    )
    .orderBy('c.name', 'asc')) as Record<string, unknown>[];

  return rows
    .map((r) => ({
      id: Number(r.id),
      name: String(r.name ?? ''),
      code: String(r.code ?? ''),
      city: String(r.city ?? ''),
      province: provinceOfCity(r.city),
      company: r.company != null ? String(r.company) : '',
      status: String(r.status ?? ''),
      email: r.email != null ? String(r.email) : '',
      phone: r.phone != null ? String(r.phone) : '',
      lat: Number(r.lat),
      lon: Number(r.lon),
      order_count: Number(r.order_count ?? 0),
      revenue: Number(r.revenue ?? 0),
    }))
    .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon));
}

/** Ringkasan dashboard + data peta. */
export async function getSebaranSummary(knex: Knex, params: Record<string, unknown> = {}) {
  await assertReady(knex);

  const period = resolvePeriod(params);
  const cities = resolveCityFilter(params);
  const year = yearFromPeriod(period.from);

  /** Cluster & titik untuk peta. */
  const [clusters, points] = await Promise.all([
    loadCityClusters(knex, cities, period),
    loadHeatPoints(knex, cities, period),
  ]);

  /** Total customer di filter. */
  const totalCustomers = clusters.reduce((s, c) => s + c.customer_count, 0);

  /** Order & revenue periode. */
  const orderAgg = (await knex('ex_orders as o')
    .join('ex_customers as c', 'c.id', 'o.customer_id')
    .whereIn('c.city', cities)
    .whereNotNull('c.geom')
    .whereBetween('o.order_date', [period.from, period.to])
    .select(
      knex.raw('COUNT(*)::int AS order_count'),
      knex.raw('COALESCE(SUM(o.total_amount), 0) AS revenue'),
    )
    .first()) as Record<string, unknown> | undefined;

  const totalOrders = num(orderAgg, 'order_count');
  const totalRevenue = num(orderAgg, 'revenue');
  const aov = totalOrders > 0 ? totalRevenue / totalOrders : 0;

  /** Periode sebelumnya (sama panjang) untuk % change. */
  const fromDate = new Date(`${period.from}T00:00:00`);
  const toDate = new Date(`${period.to}T00:00:00`);
  const days = Math.max(1, Math.round((toDate.getTime() - fromDate.getTime()) / 86400000) + 1);
  const prevTo = new Date(fromDate);
  prevTo.setDate(prevTo.getDate() - 1);
  const prevFrom = new Date(prevTo);
  prevFrom.setDate(prevFrom.getDate() - (days - 1));
  const prevFromYmd = prevFrom.toISOString().slice(0, 10);
  const prevToYmd = prevTo.toISOString().slice(0, 10);

  const prevAgg = (await knex('ex_orders as o')
    .join('ex_customers as c', 'c.id', 'o.customer_id')
    .whereIn('c.city', cities)
    .whereNotNull('c.geom')
    .whereBetween('o.order_date', [prevFromYmd, prevToYmd])
    .select(
      knex.raw('COUNT(*)::int AS order_count'),
      knex.raw('COALESCE(SUM(o.total_amount), 0) AS revenue'),
    )
    .first()) as Record<string, unknown> | undefined;

  const prevOrders = num(prevAgg, 'order_count');
  const prevRevenue = num(prevAgg, 'revenue');
  const prevAov = prevOrders > 0 ? prevRevenue / prevOrders : 0;

  /** Provinsi tercakup dari cluster. */
  const provincesCovered = new Set(clusters.map((c) => c.province).filter(Boolean)).size;

  /** Order terakhir. */
  const lastOrder = (await knex('ex_orders as o')
    .join('ex_customers as c', 'c.id', 'o.customer_id')
    .whereIn('c.city', cities)
    .whereNotNull('c.geom')
    .orderBy('o.order_date', 'desc')
    .orderBy('o.id', 'desc')
    .select('o.order_date', 'o.created_at')
    .first()) as { order_date?: unknown; created_at?: unknown } | undefined;

  const lastOrderDate = lastOrder?.order_date ? parseDateYmd(lastOrder.order_date) : null;
  const lastOrderAt = lastOrder?.created_at != null ? String(lastOrder.created_at) : null;

  /** Status order breakdown. */
  const statusRows = (await knex('ex_orders as o')
    .join('ex_customers as c', 'c.id', 'o.customer_id')
    .whereIn('c.city', cities)
    .whereNotNull('c.geom')
    .whereBetween('o.order_date', [period.from, period.to])
    .select('o.status')
    .select(knex.raw('COUNT(*)::int AS c'))
    .groupBy('o.status')) as { status: string; c: number }[];

  const orderByStatus = statusRows.map((r) => {
    const count = Number(r.c ?? 0);
    return {
      status: String(r.status),
      label: ORDER_STATUS_LABEL[String(r.status)] ?? String(r.status),
      count,
      pct: totalOrders > 0 ? Math.round((count / totalOrders) * 1000) / 10 : 0,
    };
  });

  /** Tren bulanan tahun periode. */
  const monthRows = (await knex('ex_orders as o')
    .join('ex_customers as c', 'c.id', 'o.customer_id')
    .whereIn('c.city', cities)
    .whereNotNull('c.geom')
    .whereRaw('EXTRACT(YEAR FROM o.order_date) = ?', [year])
    .select(knex.raw('EXTRACT(MONTH FROM o.order_date)::int AS month'))
    .select(knex.raw('COUNT(*)::int AS c'))
    .groupByRaw('EXTRACT(MONTH FROM o.order_date)')
    .orderBy('month', 'asc')) as { month: number; c: number }[];

  const monthMap = new Map(monthRows.map((r) => [Number(r.month), Number(r.c)]));
  const monthlyTrend = Array.from({ length: 12 }, (_, i) => ({
    month: i + 1,
    label: ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'][i],
    orders: monthMap.get(i + 1) ?? 0,
  }));

  /** Top 5 kota by customer / revenue. */
  const topCitiesByCustomers = [...clusters]
    .sort((a, b) => b.customer_count - a.customer_count)
    .slice(0, 5)
    .map((c) => ({ city: c.city, value: c.customer_count }));

  const topCitiesByRevenue = [...clusters]
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 5)
    .map((c) => ({ city: c.city, value: c.revenue }));

  return {
    country: INDONESIA_COUNTRY,
    period: {
      from: period.from,
      to: period.to,
      label: formatPeriodLabelId(period.from, period.to),
      year,
    },
    kpi: {
      total_customers: totalCustomers,
      total_customers_change_pct: 100,
      total_orders: totalOrders,
      total_orders_change_pct: pctChange(totalOrders, prevOrders),
      total_revenue: totalRevenue,
      total_revenue_change_pct: pctChange(totalRevenue, prevRevenue),
      avg_order_value: aov,
      avg_order_value_change_pct: pctChange(aov, prevAov),
      cities_covered: clusters.length,
      provinces_covered: provincesCovered,
      provinces_total: INDONESIA_PROVINCE_TOTAL,
      last_order_date: lastOrderDate,
      last_order_at: lastOrderAt,
    },
    clusters,
    points,
    top_cities_customers: topCitiesByCustomers,
    top_cities_revenue: topCitiesByRevenue,
    order_by_status: orderByStatus,
    monthly_trend: monthlyTrend,
    updated_at: new Date().toISOString(),
  };
}

/** Opsi filter wilayah Indonesia. */
export async function getSebaranOptions(knex: Knex) {
  await assertReady(knex);

  const cityRows = (await knex('ex_customers')
    .distinct('city')
    .whereNotNull('geom')
    .whereIn('city', INDONESIA_CITIES)
    .orderBy('city', 'asc')) as { city: string }[];

  const cities = cityRows.map((r) => {
    const city = String(r.city);
    return { label: city, value: city, province: CITY_PROVINCE[city] ?? '' };
  });

  const provinces = INDONESIA_PROVINCES.filter((p) => cities.some((c) => c.province === p)).map(
    (p) => ({ label: p, value: p }),
  );

  return {
    country: INDONESIA_COUNTRY,
    provinces,
    cities,
  };
}
