/**
 * Helper modul sebaran customer Indonesia — kota, provinsi, format, periode.
 */

/** Status pelanggan filter. */
export const CUSTOMER_STATUSES = ['ACTIVE', 'INACTIVE', 'PROSPECT', 'BLOCKED'] as const;

/** Label negara tetap. */
export const INDONESIA_COUNTRY = 'Indonesia';

/** Jumlah provinsi Indonesia (KPI "dari N provinsi"). */
export const INDONESIA_PROVINCE_TOTAL = 34;

/** Bounding box kasar Indonesia (WGS84). */
export const INDONESIA_BBOX = {
  lonMin: 95.0,
  lonMax: 141.0,
  latMin: -11.0,
  latMax: 6.1,
} as const;

/** Pemetaan kota sample → provinsi (untuk filter wilayah). */
export const CITY_PROVINCE: Record<string, string> = {
  Ambon: 'Maluku',
  Balikpapan: 'Kalimantan Timur',
  Bandung: 'Jawa Barat',
  Banjarmasin: 'Kalimantan Selatan',
  Batam: 'Kepulauan Riau',
  Bekasi: 'Jawa Barat',
  Bogor: 'Jawa Barat',
  Cirebon: 'Jawa Barat',
  Denpasar: 'Bali',
  Depok: 'Jawa Barat',
  Jakarta: 'DKI Jakarta',
  Jambi: 'Jambi',
  Makassar: 'Sulawesi Selatan',
  Malang: 'Jawa Timur',
  Manado: 'Sulawesi Utara',
  Mataram: 'Nusa Tenggara Barat',
  Medan: 'Sumatera Utara',
  Palembang: 'Sumatera Selatan',
  Palu: 'Sulawesi Tengah',
  Pekanbaru: 'Riau',
  Pontianak: 'Kalimantan Barat',
  Semarang: 'Jawa Tengah',
  Sukabumi: 'Jawa Barat',
  Surabaya: 'Jawa Timur',
  Tangerang: 'Banten',
  Yogyakarta: 'DI Yogyakarta',
};

/** Daftar kota Indonesia yang didukung modul. */
export const INDONESIA_CITIES = Object.keys(CITY_PROVINCE).sort() as string[];

/** Provinsi unik (urut abjad). */
export const INDONESIA_PROVINCES = [...new Set(Object.values(CITY_PROVINCE))].sort();

/** Bucket ukuran marker sebaran (mirip legenda mockup). */
export const CLUSTER_SIZE_LEGEND = [
  { label: '1–3', min: 1, max: 3, px: 28 },
  { label: '4–6', min: 4, max: 6, px: 34 },
  { label: '7–10', min: 7, max: 10, px: 40 },
  { label: '11–20', min: 11, max: 20, px: 48 },
  { label: '>20', min: 21, max: 9999, px: 56 },
] as const;

/** Status order untuk donut. */
export const ORDER_STATUS_COLORS: Record<string, string> = {
  DELIVERED: '#22c55e',
  SHIPPED: '#3b82f6',
  PROCESSING: '#38bdf8',
  PENDING: '#f59e0b',
  CANCELLED: '#ef4444',
  RETURNED: '#a855f7',
};

/** Label status order di UI. */
export const ORDER_STATUS_LABEL: Record<string, string> = {
  DELIVERED: 'Delivered',
  SHIPPED: 'Shipped',
  PROCESSING: 'Processing',
  PENDING: 'Pending',
  CANCELLED: 'Cancelled',
  RETURNED: 'Returned',
};

/** Ambil provinsi dari nama kota. */
export function provinceOfCity(city: unknown): string {
  const key = String(city ?? '').trim();
  return CITY_PROVINCE[key] ?? '';
}

/** Kota-kota dalam satu Provinsi. */
export function citiesInProvince(province: unknown): string[] {
  const p = String(province ?? '').trim();
  if (!p) return [...INDONESIA_CITIES];
  return INDONESIA_CITIES.filter((c) => CITY_PROVINCE[c] === p);
}

/** Diameter marker (px) dari jumlah customer. */
export function clusterMarkerPx(count: number): number {
  const n = Number(count) || 0;
  for (const b of CLUSTER_SIZE_LEGEND) {
    if (n >= b.min && n <= b.max) return b.px;
  }
  return CLUSTER_SIZE_LEGEND[0].px;
}

/** Payload list: array langsung atau legacy terbungkus. */
export function unwrapList(data: unknown): unknown[] {
  return Array.isArray(data) ? data : ((data as { result?: unknown })?.result as unknown[]) ?? [];
}

/** Escape HTML untuk popup peta. */
export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Normalisasi status pelanggan (LEAD → PROSPECT). */
export function normalizeCustomerStatusInput(raw: unknown): string | null {
  if (raw == null || raw === '') return null;
  const s = String(raw).trim().toUpperCase();
  if (s === 'LEAD') return 'PROSPECT';
  if ((CUSTOMER_STATUSES as readonly string[]).includes(s)) return s;
  return null;
}

/** Parse boolean opsional. */
export function parseOptionalBoolean(raw: unknown): boolean | null {
  if (raw === true || raw === 1 || raw === '1' || raw === 'true') return true;
  if (raw === false || raw === 0 || raw === '0' || raw === 'false') return false;
  return null;
}

/** Tanggal YYYY-MM-DD. */
export function parseDateYmd(val: unknown): string {
  const raw = String(val ?? '');
  if (raw.includes('T')) return raw.slice(0, 10);
  return raw.slice(0, 10);
}

/** Persentase perubahan satu desimal. */
export function pctChange(current: number, previous: number): number {
  if (previous === 0) return current > 0 ? 100 : 0;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

/** Format Rupiah ringkas (Jt / M). */
export function formatCompactRp(amount: unknown): string {
  const n = Number(amount);
  if (!Number.isFinite(n)) return 'Rp 0';
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= 1_000_000_000) {
    const v = abs / 1_000_000_000;
    return `${sign}Rp ${v.toLocaleString('id-ID', { maximumFractionDigits: 2 })} M`;
  }
  if (abs >= 1_000_000) {
    const v = abs / 1_000_000;
    return `${sign}Rp ${v.toLocaleString('id-ID', { maximumFractionDigits: 2 })} Jt`;
  }
  return `${sign}Rp ${Math.round(abs).toLocaleString('id-ID')}`;
}

/** Label rentang tanggal Indonesia. */
export function formatPeriodLabelId(fromYmd: string, toYmd: string): string {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const fmt = (ymd: string) => {
    const [y, m, d] = ymd.split('-').map(Number);
    if (!y || !m || !d) return ymd;
    return `${d} ${months[m - 1]} ${y}`;
  };
  return `${fmt(fromYmd)} - ${fmt(toYmd)}`;
}

/** Default periode: 1 Jan – 31 Des tahun berjalan. */
export function defaultPeriodRange(ref = new Date()): { from: string; to: string } {
  const y = ref.getFullYear();
  return { from: `${y}-01-01`, to: `${y}-12-31` };
}

/** Tahun dari periode (untuk chart tren). */
export function yearFromPeriod(fromYmd: string): number {
  const y = Number.parseInt(String(fromYmd).slice(0, 4), 10);
  return Number.isFinite(y) ? y : new Date().getFullYear();
}
