import type { Knex } from 'knex';
import {
  applyKeywordIlike,
  escapeLikeFragment,
  listResponse,
  parsePageLimit,
} from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import {
  CUSTOMER_STATUSES,
  ORDER_STATUSES,
  PAYMENT_METHODS,
  emptyToNull,
  mergeShippingIntoNotes,
  splitShippingFromNotes,
  normalizeCustomerStatusInput,
  normalizeOrderStatusInput,
  normalizeRatingParam,
  parseDateYmd,
  parseOptionalBoolean,
  pctChange,
} from './helpers.js';

type Ctx = {
  moduleId: string;
  userId: string;
  user: Record<string, unknown>;
  authorize: (moduleId: string, actionId: string) => Promise<void>;
  verifyPassword: (plain: string) => Promise<boolean>;
  hashPassword: (plain: string) => Promise<string>;
};

/** Default avatar bila kosong. */
const DEFAULT_AVATAR = 'https://primevue.org/images/avatar/amyelsner.png';

/** Ambil angka dari hasil count Knex (string/number). */
function countNum(row: Record<string, unknown> | undefined, key = 'c'): number {
  return Number(row?.[key] ?? 0);
}

/** Pastikan tabel sample pelanggan tersedia. */
async function assertCustomersTable(knex: Knex): Promise<void> {
  const has = await knex.schema.hasTable('ex_customers');
  if (!has) {
    throw errValidate('Data contoh pelanggan tidak tersedia.');
  }
}

/** Pastikan tabel sample pesanan tersedia. */
async function assertOrdersTable(knex: Knex): Promise<void> {
  const has = await knex.schema.hasTable('ex_orders');
  if (!has) {
    throw errValidate('Data contoh pesanan tidak tersedia.');
  }
}

/** Map baris pelanggan ke objek API. */
function mapCustomer(row: Record<string, unknown>): Record<string, unknown> {
  return {
    id: Number(row.id),
    code: String(row.code ?? ''),
    name: String(row.name ?? ''),
    company: row.company != null ? String(row.company) : '',
    country: row.country != null ? String(row.country) : '',
    city: row.city != null ? String(row.city) : '',
    representative: row.representative != null ? String(row.representative) : '',
    email: row.email != null ? String(row.email) : '',
    phone: row.phone != null ? String(row.phone) : '',
    status: String(row.status ?? ''),
    verified: Boolean(row.verified),
    date_added: row.date_added != null ? parseDateYmd(row.date_added) : null,
    last_order_date: row.last_order_date != null ? parseDateYmd(row.last_order_date) : null,
    total_spent: row.total_spent != null ? Number(row.total_spent) : 0,
    avatar_url: row.avatar_url != null ? String(row.avatar_url) : '',
    notes: row.notes != null ? String(row.notes) : '',
    rating: row.rating != null && row.rating !== '' ? Number.parseInt(String(row.rating), 10) : null,
    created_at: row.created_at != null ? String(row.created_at) : null,
    updated_at: row.updated_at != null ? String(row.updated_at) : null,
  };
}

/** Map baris order ke objek API. */
function mapOrder(row: Record<string, unknown>): Record<string, unknown> {
  const split = splitShippingFromNotes(row.notes);
  return {
    id: Number(row.id),
    customer_id: Number(row.customer_id),
    order_number: String(row.order_number ?? ''),
    order_date: row.order_date != null ? parseDateYmd(row.order_date) : null,
    total_amount: row.total_amount != null ? Number(row.total_amount) : 0,
    status: String(row.status ?? ''),
    payment_method: String(row.payment_method ?? ''),
    shipping_city: row.shipping_city != null ? String(row.shipping_city) : '',
    shipping_country: row.shipping_country != null ? String(row.shipping_country) : '',
    shipping_address: split.shipping_address,
    notes: split.notes,
    created_at: row.created_at != null ? String(row.created_at) : null,
    updated_at: row.updated_at != null ? String(row.updated_at) : null,
  };
}

/** Sinkron total_spent + last_order_date pelanggan dari agregat order. */
async function syncCustomerOrderAggregates(knex: Knex, customerId: number): Promise<void> {
  const sumRow = (await knex('ex_orders')
    .where({ customer_id: customerId })
    .sum({ s: 'total_amount' })
    .max({ last_d: 'order_date' })
    .first()) as { s?: unknown; last_d?: unknown } | undefined;

  await knex('ex_customers')
    .where({ id: customerId })
    .update({
      total_spent: Number(sumRow?.s ?? 0),
      last_order_date: sumRow?.last_d != null ? parseDateYmd(sumRow.last_d) : null,
      updated_at: knex.fn.now(),
    });
}

/** Validasi status pelanggan (terima alias LEAD). */
function requireCustomerStatus(raw: unknown): string {
  const status = normalizeCustomerStatusInput(raw) || 'ACTIVE';
  if (!(CUSTOMER_STATUSES as readonly string[]).includes(status)) {
    throw errValidate('Status pelanggan tidak valid.');
  }
  return status;
}

/** Validasi status order (terima alias COMPLETED). */
function requireOrderStatus(raw: unknown, fallback = 'PENDING'): string {
  const status = normalizeOrderStatusInput(raw || fallback) || fallback;
  if (!(ORDER_STATUSES as readonly string[]).includes(status)) {
    throw errValidate('Status pesanan tidak valid.');
  }
  return status;
}

/** Validasi metode pembayaran. */
function requirePaymentMethod(raw: unknown, fallback = 'TRANSFER'): string {
  const payment = String(raw ?? fallback)
    .trim()
    .toUpperCase() || fallback;
  if (!(PAYMENT_METHODS as readonly string[]).includes(payment)) {
    throw errValidate('Metode pembayaran tidak valid.');
  }
  return payment;
}

/** Terapkan filter list pelanggan ke query builder. */
function applyCustomerFilters(q: Knex.QueryBuilder, params: Record<string, unknown>): void {
  const keyword = String(params.keyword ?? '').trim();
  if (keyword !== '') {
    applyKeywordIlike(q, keyword, ['code', 'name', 'company', 'email', 'phone', 'city', 'country']);
  }

  const statusRaw = String(params.status ?? '').trim();
  if (statusRaw !== '' && statusRaw.toLowerCase() !== 'all') {
    const status = normalizeCustomerStatusInput(statusRaw);
    if ((CUSTOMER_STATUSES as readonly string[]).includes(status)) {
      void q.where('status', status);
    }
  }

  const verified = parseOptionalBoolean(params.verified);
  if (verified !== null) {
    void q.where('verified', verified);
  }

  const country = String(params.country ?? '').trim();
  if (country !== '' && country.toLowerCase() !== 'all') {
    void q.where('country', country);
  }

  if (params.rating !== undefined && params.rating !== null && params.rating !== '' && String(params.rating).toLowerCase() !== 'all') {
    const rating = normalizeRatingParam(params.rating);
    if (rating != null) {
      void q.where('rating', rating);
    }
  }
}

/** Daftar pelanggan paginasi (juga dipakai data.list). */
async function customerList(knex: Knex, params: Record<string, unknown>) {
  await assertCustomersTable(knex);
  const { page, limit, offset } = parsePageLimit(params, 10);

  const base = knex('ex_customers');
  applyCustomerFilters(base, params);

  const countRow = await base.clone().clearSelect().clearOrder().count('* as c').first();
  const total = countNum(countRow as Record<string, unknown> | undefined);

  const sortField = String(params.sortField ?? 'name');
  const sortOrderRaw = params.sortOrder;
  // PrimeVue: 1 / -1; juga terima 'asc' / 'desc'.
  const sortOrder =
    sortOrderRaw === -1
    || sortOrderRaw === '-1'
    || String(sortOrderRaw ?? '').toLowerCase() === 'desc'
      ? 'desc'
      : 'asc';
  const sortMap: Record<string, string> = {
    name: 'name',
    customer: 'name',
    code: 'code',
    company: 'company',
    status: 'status',
    verified: 'verified',
    total_spent: 'total_spent',
    rating: 'rating',
    last_order_date: 'last_order_date',
    date_added: 'date_added',
  };
  const orderCol = sortMap[sortField] ?? 'name';

  const rows = await base
    .clone()
    .select('*')
    .orderBy(orderCol, sortOrder)
    .orderBy('id', 'asc')
    .offset(offset)
    .limit(limit);

  const items = (rows as Record<string, unknown>[]).map(mapCustomer);
  return listResponse(items, total, page, limit);
}

/** KPI list + daftar negara untuk filter. */
async function customerStats(knex: Knex) {
  await assertCustomersTable(knex);

  const today = new Date();
  const d30 = new Date(today);
  d30.setDate(d30.getDate() - 30);
  const d60 = new Date(today);
  d60.setDate(d60.getDate() - 60);
  const iso30 = d30.toISOString().slice(0, 10);
  const iso60 = d60.toISOString().slice(0, 10);

  const total = countNum((await knex('ex_customers').count('* as c').first()) as Record<string, unknown>);
  const active = countNum(
    (await knex('ex_customers').where('status', 'ACTIVE').count('* as c').first()) as Record<string, unknown>,
  );
  const verified = countNum(
    (await knex('ex_customers').where('verified', true).count('* as c').first()) as Record<string, unknown>,
  );

  const spentRow = (await knex('ex_customers').sum({ s: 'total_spent' }).first()) as
    | { s?: unknown }
    | undefined;
  const totalRevenue = Number(spentRow?.s ?? 0);

  const addedRecent = countNum(
    (await knex('ex_customers').where('date_added', '>=', iso30).count('* as c').first()) as Record<
      string,
      unknown
    >,
  );
  const addedPrev = countNum(
    (await knex('ex_customers')
      .where('date_added', '>=', iso60)
      .andWhere('date_added', '<', iso30)
      .count('* as c')
      .first()) as Record<string, unknown>,
  );

  const activeRecent = countNum(
    (await knex('ex_customers')
      .where('status', 'ACTIVE')
      .where('date_added', '>=', iso30)
      .count('* as c')
      .first()) as Record<string, unknown>,
  );
  const activePrev = countNum(
    (await knex('ex_customers')
      .where('status', 'ACTIVE')
      .where('date_added', '>=', iso60)
      .andWhere('date_added', '<', iso30)
      .count('* as c')
      .first()) as Record<string, unknown>,
  );

  const verifiedRecent = countNum(
    (await knex('ex_customers')
      .where('verified', true)
      .where('date_added', '>=', iso30)
      .count('* as c')
      .first()) as Record<string, unknown>,
  );
  const verifiedPrev = countNum(
    (await knex('ex_customers')
      .where('verified', true)
      .where('date_added', '>=', iso60)
      .andWhere('date_added', '<', iso30)
      .count('* as c')
      .first()) as Record<string, unknown>,
  );

  let revenueRecent = 0;
  let revenuePrev = 0;
  const hasOrders = await knex.schema.hasTable('ex_orders');
  if (hasOrders) {
    const r1 = (await knex('ex_orders').where('order_date', '>=', iso30).sum({ s: 'total_amount' }).first()) as
      | { s?: unknown }
      | undefined;
    const r2 = (await knex('ex_orders')
      .where('order_date', '>=', iso60)
      .andWhere('order_date', '<', iso30)
      .sum({ s: 'total_amount' })
      .first()) as { s?: unknown } | undefined;
    revenueRecent = Number(r1?.s ?? 0);
    revenuePrev = Number(r2?.s ?? 0);
  }

  const countryRows = (await knex('ex_customers')
    .whereNotNull('country')
    .where('country', '!=', '')
    .distinct('country')
    .orderBy('country')) as { country: string }[];

  return {
    total_customers: total,
    total_customers_trend: pctChange(addedRecent, addedPrev),
    active_customers: active,
    active_customers_trend: pctChange(activeRecent, activePrev),
    verified_customers: verified,
    verified_customers_trend: pctChange(verifiedRecent, verifiedPrev),
    total_revenue: totalRevenue,
    total_revenue_trend: pctChange(revenueRecent, revenuePrev),
    countries: countryRows.map((r) => String(r.country)),
  };
}

/** Detail pelanggan + agregat order. */
async function customerGet(knex: Knex, params: Record<string, unknown>) {
  await assertCustomersTable(knex);
  const id = Number(params.id ?? 0);
  if (!Number.isFinite(id) || id <= 0) {
    throw errValidate('Pelanggan belum dipilih.');
  }

  const row = await knex('ex_customers').where({ id }).first();
  if (row === undefined) {
    throw errValidate('Pelanggan tidak ditemukan.');
  }

  const customer = mapCustomer(row as Record<string, unknown>);

  let order_count = 0;
  let total_spent_orders = Number(customer.total_spent ?? 0);
  let average_order_value = 0;
  let preferred_payment: string | null = null;
  let last_order_date = customer.last_order_date;

  const hasOrders = await knex.schema.hasTable('ex_orders');
  if (hasOrders) {
    const agg = (await knex('ex_orders')
      .where({ customer_id: id })
      .select(
        knex.raw('count(*)::int as order_count'),
        knex.raw('coalesce(sum(total_amount), 0) as total_spent_orders'),
        knex.raw('coalesce(avg(total_amount), 0) as avg_order'),
        knex.raw('max(order_date) as last_order_date'),
      )
      .first()) as Record<string, unknown> | undefined;

    order_count = Number(agg?.order_count ?? 0);
    total_spent_orders = Number(agg?.total_spent_orders ?? 0);
    average_order_value = order_count > 0 ? Number(agg?.avg_order ?? 0) : 0;
    if (agg?.last_order_date != null) {
      last_order_date = parseDateYmd(agg.last_order_date);
    }

    const pref = (await knex('ex_orders')
      .where({ customer_id: id })
      .select('payment_method')
      .count('* as c')
      .groupBy('payment_method')
      .orderBy('c', 'desc')
      .first()) as { payment_method?: string } | undefined;
    preferred_payment = pref?.payment_method != null ? String(pref.payment_method) : null;
  }

  return {
    ...customer,
    order_count,
    total_spent_orders,
    average_order_value,
    preferred_payment,
    last_order_date,
  };
}

/** Validasi payload insert/update pelanggan. */
function buildCustomerPayload(
  params: Record<string, unknown>,
  current: Record<string, unknown> | null,
): Record<string, unknown> {
  const name = String(params.name ?? current?.name ?? '').trim();
  if (name === '') {
    throw errValidate('Nama pelanggan wajib diisi.');
  }

  const status = requireCustomerStatus(params.status ?? current?.status ?? 'ACTIVE');

  const dateAddedRaw = params.date_added ?? current?.date_added;
  if (dateAddedRaw === undefined || dateAddedRaw === null || dateAddedRaw === '') {
    throw errValidate('Tanggal ditambahkan wajib diisi.');
  }

  const notes = String(params.notes ?? current?.notes ?? '').trim();
  if (notes.length > 500) {
    throw errValidate('Catatan maksimal 500 karakter.');
  }

  const avatarUrl =
    String(params.avatar_url ?? current?.avatar_url ?? '').trim() || DEFAULT_AVATAR;
  if (avatarUrl.length > 255) {
    throw errValidate('URL foto profil terlalu panjang. Gunakan tautan gambar singkat.');
  }

  const verified = Object.prototype.hasOwnProperty.call(params, 'verified')
    ? Boolean(params.verified)
    : current
      ? Boolean(current.verified)
      : false;

  return {
    name,
    company: emptyToNull(String(params.company ?? current?.company ?? '').trim()),
    country: emptyToNull(String(params.country ?? current?.country ?? '').trim()),
    city: emptyToNull(String(params.city ?? current?.city ?? '').trim()),
    representative: emptyToNull(String(params.representative ?? current?.representative ?? '').trim()),
    email: emptyToNull(String(params.email ?? current?.email ?? '').trim()),
    phone: emptyToNull(String(params.phone ?? current?.phone ?? '').trim()),
    status,
    verified,
    date_added: parseDateYmd(dateAddedRaw),
    last_order_date: Object.prototype.hasOwnProperty.call(params, 'last_order_date')
      ? params.last_order_date === null || params.last_order_date === ''
        ? null
        : parseDateYmd(params.last_order_date)
      : current?.last_order_date != null
        ? parseDateYmd(current.last_order_date)
        : null,
    avatar_url: avatarUrl,
    notes: emptyToNull(notes),
    rating: Object.prototype.hasOwnProperty.call(params, 'rating')
      ? normalizeRatingParam(params.rating)
      : current?.rating != null && current.rating !== ''
        ? Number.parseInt(String(current.rating), 10)
        : null,
  };
}

/** Tambah pelanggan. */
async function customerInsert(knex: Knex, params: Record<string, unknown>) {
  await assertCustomersTable(knex);

  let code = String(params.code ?? '').trim();
  if (code === '') {
    const last = await knex('ex_customers').max({ m: 'id' }).first();
    const next = Number((last as { m?: unknown } | undefined)?.m ?? 0) + 1;
    code = `CUST-${String(next).padStart(3, '0')}`;
  } else {
    const exists = await knex('ex_customers').where({ code }).first();
    if (exists !== undefined) {
      throw errValidate('Kode pelanggan sudah dipakai.');
    }
  }

  const payload = buildCustomerPayload(params, null);
  const insertRow = {
    code,
    ...payload,
    total_spent: 0,
    created_at: knex.fn.now(),
    updated_at: knex.fn.now(),
  };

  const inserted = (await knex('ex_customers').insert(insertRow).returning('id')) as { id: number }[];
  const id = Number(inserted[0]?.id ?? 0);
  return { result: { ok: true, id, code }, message: 'Pelanggan berhasil ditambahkan.' };
}

/** Ubah pelanggan. */
async function customerUpdate(knex: Knex, params: Record<string, unknown>) {
  await assertCustomersTable(knex);
  const id = Number(params.id ?? 0);
  if (!Number.isFinite(id) || id <= 0) {
    throw errValidate('Pelanggan belum dipilih.');
  }

  const cur = await knex('ex_customers').where({ id }).first();
  if (cur === undefined) {
    throw errValidate('Pelanggan tidak ditemukan.');
  }
  const current = cur as Record<string, unknown>;

  if (Object.prototype.hasOwnProperty.call(params, 'code')) {
    const code = String(params.code ?? '').trim();
    if (code !== '' && code !== String(current.code ?? '')) {
      const exists = await knex('ex_customers').where({ code }).whereNot({ id }).first();
      if (exists !== undefined) {
        throw errValidate('Kode pelanggan sudah dipakai.');
      }
      await knex('ex_customers')
        .where({ id })
        .update({
          code,
          ...buildCustomerPayload(params, current),
          updated_at: knex.fn.now(),
        });
      return { result: { ok: true, id }, message: 'Pelanggan berhasil diperbarui.' };
    }
  }

  await knex('ex_customers')
    .where({ id })
    .update({
      ...buildCustomerPayload(params, current),
      updated_at: knex.fn.now(),
    });
  return { result: { ok: true, id }, message: 'Pelanggan berhasil diperbarui.' };
}

/** Hapus pelanggan (order ikut cascade FK). */
async function customerDelete(knex: Knex, params: Record<string, unknown>) {
  await assertCustomersTable(knex);
  let raw: unknown = params.ids ?? params.id ?? [];
  if (!Array.isArray(raw)) {
    raw = [raw];
  }
  const ids = [
    ...new Set(
      (raw as unknown[])
        .map((x) => Number.parseInt(String(x), 10))
        .filter((n) => Number.isFinite(n) && n > 0),
    ),
  ];
  if (ids.length === 0) {
    throw errValidate('Pilih minimal satu pelanggan.');
  }
  const deleted = await knex('ex_customers').whereIn('id', ids).delete();
  return { result: { ok: true, deleted }, message: 'Pelanggan berhasil dihapus.' };
}

/** Picklist pelanggan untuk form order. */
async function customerPicklist(knex: Knex, params: Record<string, unknown>) {
  await assertCustomersTable(knex);
  const keyword = String(params.keyword ?? '').trim();
  const limit = Math.min(Math.max(Number(params.limit ?? 50) || 50, 1), 200);

  let q = knex('ex_customers').select(
    'id',
    'code',
    'name',
    'company',
    'email',
    'phone',
    'city',
    'country',
    'avatar_url',
    'verified',
    'status',
    'rating',
    'last_order_date',
    'total_spent',
  );
  if (keyword !== '') {
    applyKeywordIlike(q, keyword, ['code', 'name', 'company']);
  }
  const rows = await q.orderBy('name').limit(limit);
  return (rows as Record<string, unknown>[]).map((c) => {
    const company = c.company != null ? String(c.company) : '';
    const code = String(c.code ?? '');
    const name = String(c.name ?? '');
    const label = company ? `${name} (${code}) - ${company}` : `${name} (${code})`;
    return {
      ...mapCustomer(c),
      label,
    };
  });
}

/** Daftar order per pelanggan. */
async function orderList(knex: Knex, params: Record<string, unknown>) {
  await assertOrdersTable(knex);
  const customerId = Number(params.customer_id ?? 0);
  if (!Number.isFinite(customerId) || customerId <= 0) {
    throw errValidate('Pelanggan belum dipilih.');
  }

  const { page, limit, offset } = parsePageLimit(params, 10);
  const base = knex('ex_orders').where({ customer_id: customerId });

  const keyword = String(params.keyword ?? '').trim();
  if (keyword !== '') {
    const kw = `%${escapeLikeFragment(keyword)}%`;
    void base.where((b) => {
      void b
        .where('order_number', 'ilike', kw)
        .orWhere('notes', 'ilike', kw)
        .orWhere('shipping_city', 'ilike', kw)
        .orWhere('shipping_country', 'ilike', kw)
        .orWhere('payment_method', 'ilike', kw)
        .orWhere('status', 'ilike', kw);
    });
  }

  const statusRaw = String(params.status ?? '').trim();
  if (statusRaw !== '' && statusRaw.toLowerCase() !== 'all') {
    const status = normalizeOrderStatusInput(statusRaw);
    if ((ORDER_STATUSES as readonly string[]).includes(status)) {
      void base.where('status', status);
    }
  }

  const paymentRaw = String(params.payment_method ?? '').trim();
  if (paymentRaw !== '' && paymentRaw.toLowerCase() !== 'all') {
    const payment = paymentRaw.toUpperCase();
    if ((PAYMENT_METHODS as readonly string[]).includes(payment)) {
      void base.where('payment_method', payment);
    }
  }

  const dateFrom = String(params.date_from ?? '').trim();
  const dateTo = String(params.date_to ?? '').trim();
  if (dateFrom !== '') {
    void base.where('order_date', '>=', parseDateYmd(dateFrom));
  }
  if (dateTo !== '') {
    void base.where('order_date', '<=', parseDateYmd(dateTo));
  }

  const countRow = await base.clone().clearSelect().clearOrder().count('* as c').first();
  const total = countNum(countRow as Record<string, unknown> | undefined);

  const rows = await base
    .clone()
    .select('*')
    .orderBy('order_date', 'desc')
    .orderBy('id', 'desc')
    .offset(offset)
    .limit(limit);

  return listResponse((rows as Record<string, unknown>[]).map(mapOrder), total, page, limit);
}

/** Nomor order berikutnya untuk tahun berjalan (atau tahun order_date). */
async function orderNextNumber(knex: Knex, params: Record<string, unknown>) {
  await assertOrdersTable(knex);
  const orderDate =
    params.order_date !== undefined && params.order_date !== '' && params.order_date !== null
      ? parseDateYmd(params.order_date)
      : new Date().toISOString().slice(0, 10);
  const year = new Date(`${orderDate}T12:00:00`).getFullYear();
  const cntRow = await knex('ex_orders')
    .whereRaw('EXTRACT(YEAR FROM order_date) = ?', [year])
    .count('* as c')
    .first();
  const seq = countNum(cntRow as Record<string, unknown> | undefined) + 1;
  const order_number = `ORD-${year}-${String(seq).padStart(4, '0')}`;
  return { order_number, year, seq };
}

/** Tambah order + sinkron last_order_date / total_spent pelanggan. */
async function orderInsert(knex: Knex, params: Record<string, unknown>) {
  await assertOrdersTable(knex);
  await assertCustomersTable(knex);

  const customerId = Number(params.customer_id ?? 0);
  if (!Number.isFinite(customerId) || customerId <= 0) {
    throw errValidate('Pelanggan wajib dipilih.');
  }
  const cust = await knex('ex_customers').where({ id: customerId }).first();
  if (cust === undefined) {
    throw errValidate('Pelanggan tidak ditemukan.');
  }

  const orderDate =
    params.order_date !== undefined && params.order_date !== '' && params.order_date !== null
      ? parseDateYmd(params.order_date)
      : new Date().toISOString().slice(0, 10);

  let orderNumber = String(params.order_number ?? '').trim();
  if (orderNumber === '') {
    const next = await orderNextNumber(knex, { order_date: orderDate });
    orderNumber = String(next.order_number);
  } else {
    const exists = await knex('ex_orders').where({ order_number: orderNumber }).first();
    if (exists !== undefined) {
      throw errValidate('Nomor pesanan sudah dipakai.');
    }
  }

  const status = requireOrderStatus(params.status ?? params.order_status, 'PENDING');
  const payment = requirePaymentMethod(params.payment_method, 'TRANSFER');
  const totalAmount = Number(params.total_amount ?? 0);
  if (!Number.isFinite(totalAmount) || totalAmount < 0) {
    throw errValidate('Total amount tidak valid.');
  }

  const notes = mergeShippingIntoNotes(params.shipping_address, params.notes);
  if (notes != null && notes.length > 500) {
    throw errValidate('Catatan pesanan maksimal 500 karakter.');
  }

  const inserted = (await knex('ex_orders')
    .insert({
      customer_id: customerId,
      order_number: orderNumber,
      order_date: orderDate,
      total_amount: totalAmount,
      status,
      payment_method: payment,
      shipping_city: String(params.shipping_city ?? '').trim() || null,
      shipping_country: String(params.shipping_country ?? '').trim() || null,
      notes,
      created_at: knex.fn.now(),
      updated_at: knex.fn.now(),
    })
    .returning('id')) as { id: number }[];

  const id = Number(inserted[0]?.id ?? 0);

  await syncCustomerOrderAggregates(knex, customerId);

  return {
    result: { ok: true, id, order_number: orderNumber },
    message: 'Pesanan berhasil ditambahkan.',
  };
}

/** Detail satu order. */
async function orderGet(knex: Knex, params: Record<string, unknown>) {
  await assertOrdersTable(knex);
  const id = Number(params.id ?? 0);
  if (!Number.isFinite(id) || id <= 0) {
    throw errValidate('Pesanan tidak ditemukan.');
  }
  const row = await knex('ex_orders').where({ id }).first();
  if (row === undefined) {
    throw errValidate('Pesanan tidak ditemukan.');
  }
  return mapOrder(row as Record<string, unknown>);
}

/** Ubah order + sinkron agregat pelanggan. */
async function orderUpdate(knex: Knex, params: Record<string, unknown>) {
  await assertOrdersTable(knex);
  await assertCustomersTable(knex);

  const id = Number(params.id ?? 0);
  if (!Number.isFinite(id) || id <= 0) {
    throw errValidate('Pesanan tidak ditemukan.');
  }
  const existing = await knex('ex_orders').where({ id }).first();
  if (existing === undefined) {
    throw errValidate('Pesanan tidak ditemukan.');
  }

  const prevCustomerId = Number((existing as Record<string, unknown>).customer_id);
  const customerId = Number(params.customer_id ?? prevCustomerId);
  if (!Number.isFinite(customerId) || customerId <= 0) {
    throw errValidate('Pelanggan wajib dipilih.');
  }
  const cust = await knex('ex_customers').where({ id: customerId }).first();
  if (cust === undefined) {
    throw errValidate('Pelanggan tidak ditemukan.');
  }

  const orderDate =
    params.order_date !== undefined && params.order_date !== '' && params.order_date !== null
      ? parseDateYmd(params.order_date)
      : parseDateYmd((existing as Record<string, unknown>).order_date);

  const orderNumber = String(
    params.order_number ?? (existing as Record<string, unknown>).order_number ?? '',
  ).trim();
  if (orderNumber === '') {
    throw errValidate('Nomor pesanan wajib diisi.');
  }
  const dup = await knex('ex_orders').where({ order_number: orderNumber }).whereNot({ id }).first();
  if (dup !== undefined) {
    throw errValidate('Nomor pesanan sudah dipakai.');
  }

  const status = requireOrderStatus(
    params.status ?? params.order_status ?? (existing as Record<string, unknown>).status,
    'PENDING',
  );
  const payment = requirePaymentMethod(
    params.payment_method ?? (existing as Record<string, unknown>).payment_method,
    'TRANSFER',
  );
  const totalAmount = Number(
    params.total_amount ?? (existing as Record<string, unknown>).total_amount ?? 0,
  );
  if (!Number.isFinite(totalAmount) || totalAmount < 0) {
    throw errValidate('Total amount tidak valid.');
  }

  const notes = mergeShippingIntoNotes(params.shipping_address, params.notes);
  if (notes != null && notes.length > 500) {
    throw errValidate('Catatan pesanan maksimal 500 karakter.');
  }

  await knex('ex_orders')
    .where({ id })
    .update({
      customer_id: customerId,
      order_number: orderNumber,
      order_date: orderDate,
      total_amount: totalAmount,
      status,
      payment_method: payment,
      shipping_city: String(params.shipping_city ?? '').trim() || null,
      shipping_country: String(params.shipping_country ?? '').trim() || null,
      notes,
      updated_at: knex.fn.now(),
    });

  await syncCustomerOrderAggregates(knex, customerId);
  if (prevCustomerId !== customerId) {
    await syncCustomerOrderAggregates(knex, prevCustomerId);
  }

  return {
    result: { ok: true, id, order_number: orderNumber, customer_id: customerId },
    message: 'Pesanan berhasil diperbarui.',
  };
}

const devRefCustomerModule = {
  async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
    const actionId = `${option}_${action}`;
    await ctx.authorize(ctx.moduleId, actionId);
    const key = `${option}.${action}`;

    switch (key) {
      case 'data.list':
        return customerList(knex, params);
      case 'customer.list':
        return customerList(knex, params);
      case 'customer.stats':
        return customerStats(knex);
      case 'customer.get':
        return customerGet(knex, params);
      case 'customer.insert':
        return customerInsert(knex, params);
      case 'customer.update':
        return customerUpdate(knex, params);
      case 'customer.delete':
        return customerDelete(knex, params);
      case 'customer.picklist':
        return customerPicklist(knex, params);
      case 'order.list':
        return orderList(knex, params);
      case 'order.insert':
        return orderInsert(knex, params);
      case 'order.get':
        return orderGet(knex, params);
      case 'order.update':
        return orderUpdate(knex, params);
      case 'order.next_number':
        return orderNextNumber(knex, params);
      default:
        throw new Error(`ERR_ACTION_404: ${actionId}`);
    }
  },
};

export default devRefCustomerModule;
