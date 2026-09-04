/**
 * Helper label & format tampilan untuk modul dev-ref-dashboard-customer.
 */

/** Label status order untuk UI (DELIVERED → COMPLETED). */
export const ORDER_STATUS_LABEL: Record<string, string> = {
  PENDING: 'PENDING',
  PROCESSING: 'PROCESSING',
  SHIPPED: 'SHIPPED',
  DELIVERED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
  RETURNED: 'RETURNED',
};

/** Label metode pembayaran untuk UI. */
export const PAYMENT_METHOD_LABEL: Record<string, string> = {
  TRANSFER: 'Transfer',
  COD: 'Cash',
  CREDIT_CARD: 'Credit Card',
  QRIS: 'QRIS',
  EWALLET: 'E-Wallet',
};

/** Label tampilan status order. */
export function orderStatusLabel(status: unknown): string {
  const key = String(status ?? '');
  return ORDER_STATUS_LABEL[key] ?? key;
}

/** Label tampilan metode pembayaran. */
export function paymentMethodLabel(method: unknown): string {
  const key = String(method ?? '');
  return PAYMENT_METHOD_LABEL[key] ?? key;
}

/** Ambil tanggal YYYY-MM-DD dari string/Date. */
export function parseDateYmd(val: unknown): string {
  const raw = String(val ?? '');
  if (raw.includes('T')) return raw.slice(0, 10);
  return raw.slice(0, 10);
}

/** Persentase perubahan (satu desimal); previous 0 → 100 jika current > 0. */
export function pctChange(current: number, previous: number): number {
  if (previous === 0) return current > 0 ? 100 : 0;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

/** Payload list: array langsung atau legacy terbungkus. */
export function unwrapList(data: unknown): unknown[] {
  return Array.isArray(data) ? data : ((data as { result?: unknown } | null)?.result as unknown[]) ?? [];
}

/**
 * Format Rupiah ringkas mirip mockup (sufiks M).
 * ≥1 miliar → nilai miliar; ≥1 juta → nilai juta.
 */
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
    return `${sign}Rp ${v.toLocaleString('id-ID', { maximumFractionDigits: 2 })} M`;
  }
  return `${sign}Rp ${Math.round(abs).toLocaleString('id-ID')}`;
}

/** Label rentang tanggal Indonesia (1 Mei – 31 Mei 2025). */
export function formatPeriodLabelId(fromYmd: string, toYmd: string): string {
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'Mei',
    'Jun',
    'Jul',
    'Agu',
    'Sep',
    'Okt',
    'Nov',
    'Des',
  ];
  /** Parse YMD ke komponen tanggal lokal. */
  function parts(ymd: string) {
    const [y, m, d] = ymd.split('-').map((x) => Number(x));
    return { y, m, d };
  }
  const a = parts(fromYmd);
  const b = parts(toYmd);
  const left = `${a.d} ${months[a.m - 1]}${a.y !== b.y ? ` ${a.y}` : ''}`;
  const right = `${b.d} ${months[b.m - 1]} ${b.y}`;
  return `${left} – ${right}`;
}

/** Default rentang: bulan berjalan (YYYY-MM-DD). */
export function defaultPeriodRange(ref = new Date()): { from: string; to: string } {
  const y = ref.getFullYear();
  const m = ref.getMonth();
  const from = new Date(y, m, 1);
  const to = new Date(y, m + 1, 0);
  /** Format Date ke YYYY-MM-DD. */
  const ymd = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { from: ymd(from), to: ymd(to) };
}
