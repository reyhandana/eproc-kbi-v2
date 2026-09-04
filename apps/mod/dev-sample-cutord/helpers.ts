/**
 * Helper label & normalisasi enum untuk modul dev-sample-cutord (API + Vue).
 * Mapping tampilan mockup ↔ nilai enum DB (tanpa mengubah tipe Postgres).
 */

/** Status pelanggan di DB. */
export const CUSTOMER_STATUSES = ['ACTIVE', 'INACTIVE', 'PROSPECT', 'BLOCKED'] as const;

/** Status order di DB. */
export const ORDER_STATUSES = [
  'PENDING',
  'PROCESSING',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
  'RETURNED',
] as const;

/** Metode pembayaran di DB. */
export const PAYMENT_METHODS = ['TRANSFER', 'COD', 'CREDIT_CARD', 'QRIS', 'EWALLET'] as const;

/** Label status pelanggan untuk UI (PROSPECT → LEAD). */
export const CUSTOMER_STATUS_LABEL: Record<string, string> = {
  ACTIVE: 'ACTIVE',
  INACTIVE: 'INACTIVE',
  PROSPECT: 'LEAD',
  BLOCKED: 'BLOCKED',
};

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
  TRANSFER: 'BANK TRANSFER',
  COD: 'CASH',
  CREDIT_CARD: 'CREDIT CARD',
  QRIS: 'QRIS',
  EWALLET: 'E-WALLET',
};

/** Ubah input UI / alias ke status pelanggan DB. */
export function normalizeCustomerStatusInput(raw: unknown): string {
  const s = String(raw ?? '')
    .trim()
    .toUpperCase();
  if (s === 'LEAD') return 'PROSPECT';
  return s;
}

/** Ubah input UI / alias ke status order DB. */
export function normalizeOrderStatusInput(raw: unknown): string {
  const s = String(raw ?? '')
    .trim()
    .toUpperCase();
  if (s === 'COMPLETED') return 'DELIVERED';
  return s;
}

/** Label tampilan status pelanggan. */
export function customerStatusLabel(status: unknown): string {
  const key = String(status ?? '');
  return CUSTOMER_STATUS_LABEL[key] ?? key;
}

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

/** String kosong → null untuk kolom opsional. */
export function emptyToNull(v: string): string | null {
  return v === '' ? null : v;
}

/** Ambil tanggal YYYY-MM-DD dari string/Date. */
export function parseDateYmd(val: unknown): string {
  const raw = String(val ?? '');
  if (raw.includes('T')) return raw.slice(0, 10);
  return raw.slice(0, 10);
}

/** Rating 1–5 atau null. */
export function normalizeRatingParam(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  return Math.max(1, Math.min(5, Number.parseInt(String(value), 10)));
}

/** Persentase perubahan (satu desimal); previous 0 → 100 jika current > 0. */
export function pctChange(current: number, previous: number): number {
  if (previous === 0) return current > 0 ? 100 : 0;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

/** Gabung alamat pengiriman ke notes (tanpa kolom shipping_address). */
export function mergeShippingIntoNotes(address: unknown, notes: unknown): string | null {
  const a = String(address ?? '').trim();
  const n = String(notes ?? '').trim();
  if (a === '' && n === '') return null;
  if (a === '') return n;
  if (n === '') return a;
  return `Addr: ${a}\n${n}`;
}

/** Pisah prefix Addr: dari notes untuk form edit. */
export function splitShippingFromNotes(notes: unknown): { shipping_address: string; notes: string } {
  const raw = String(notes ?? '');
  if (raw.startsWith('Addr: ')) {
    const nl = raw.indexOf('\n');
    if (nl >= 0) {
      return { shipping_address: raw.slice(6, nl).trim(), notes: raw.slice(nl + 1) };
    }
    return { shipping_address: raw.slice(6).trim(), notes: '' };
  }
  return { shipping_address: '', notes: raw };
}

/** Payload list: array langsung atau legacy terbungkus. */
export function unwrapList(data: unknown): unknown[] {
  return Array.isArray(data) ? data : ((data as { result?: unknown } | null)?.result as unknown[]) ?? [];
}

/** Parse boolean filter dari query/form. */
export function parseOptionalBoolean(value: unknown): boolean | null {
  if (value === null || value === undefined || value === '') return null;
  if (value === true || value === 1 || value === '1' || value === 'true' || value === 'yes') return true;
  if (value === false || value === 0 || value === '0' || value === 'false' || value === 'no') return false;
  return null;
}
