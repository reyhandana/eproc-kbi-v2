import type { Knex } from 'knex';

type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
    verifyPassword: (plain: string) => Promise<boolean>;
    hashPassword: (plain: string) => Promise<string>;
};

const SORT_MAP: Record<string, string> = {
    id: 'ex_orders.id',
    order_number: 'ex_orders.order_number',
    order_date: 'ex_orders.order_date',
    total_amount: 'ex_orders.total_amount',
    order_status: 'ex_orders.status',
    payment_method: 'ex_orders.payment_method',
    shipping_city: 'ex_orders.shipping_city',
    customer_code: 'ex_customers.code',
    customer_name: 'ex_customers.name',
    customer_email: 'ex_customers.email',
    customer_company: 'ex_customers.company',
    customer_city: 'ex_customers.city',
    customer_country: 'ex_customers.country',
    customer_status: 'ex_customers.status',
};

const ORDER_STATUSES = ['PENDING', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURNED'] as const;
const CUSTOMER_STATUSES = ['ACTIVE', 'INACTIVE', 'PROSPECT', 'BLOCKED'] as const;
const PAYMENT_METHODS = ['TRANSFER', 'COD', 'CREDIT_CARD', 'QRIS', 'EWALLET'] as const;
const MAX_MULTI_SORT = 5;

function escapeLike(s: string): string {
    return s.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}

function parseDateYmd(val: unknown): string {
    const raw = String(val);
    return raw.includes('T') ? raw.slice(0, 10) : raw.slice(0, 10);
}

function normalizeRatingParam(value: unknown): number | null {
    if (value === null || value === '') {
        return null;
    }
    return Math.max(1, Math.min(5, Number.parseInt(String(value), 10)));
}

function baseJoin(knex: Knex): Knex.QueryBuilder {
    return knex('ex_orders')
        .join('ex_customers', 'ex_customers.id', 'ex_orders.customer_id')
        .select(
            'ex_orders.id',
            'ex_orders.customer_id',
            'ex_orders.order_number',
            'ex_orders.order_date',
            'ex_orders.total_amount',
            { order_status: 'ex_orders.status' },
            'ex_orders.payment_method',
            'ex_orders.shipping_city',
            'ex_orders.shipping_country',
            { customer_code: 'ex_customers.code' },
            { customer_name: 'ex_customers.name' },
            { customer_email: 'ex_customers.email' },
            { customer_company: 'ex_customers.company' },
            { customer_city: 'ex_customers.city' },
            { customer_country: 'ex_customers.country' },
            { customer_status: 'ex_customers.status' },
            { customer_verified: 'ex_customers.verified' },
            'ex_customers.avatar_url',
        );
}

function normalizeOrderStatusesParam(params: Record<string, unknown>): string[] {
    const out: string[] = [];
    const arr = params.order_statuses;
    if (Array.isArray(arr)) {
        for (const s of arr) {
            if (typeof s === 'string' && (ORDER_STATUSES as readonly string[]).includes(s)) {
                out.push(s);
            }
        }
    }
    if (out.length === 0 && params.order_status !== undefined) {
        const single = typeof params.order_status === 'string' ? params.order_status.trim() : '';
        if (single !== '' && (ORDER_STATUSES as readonly string[]).includes(single)) {
            out.push(single);
        }
    }
    return [...new Set(out)];
}

function applyColumnStringFilter(
    q: Knex.QueryBuilder,
    filters: Record<string, unknown>,
    key: string,
    column: string,
) {
    const f = filters[key];
    if (!f || typeof f !== 'object') {
        return;
    }
    const fv = f as Record<string, unknown>;
    const value = fv.value;
    if (value === null || value === '') {
        return;
    }
    const str = String(value).trim();
    if (str === '') {
        return;
    }
    const mode = String(fv.matchMode ?? 'contains');
    const esc = escapeLike(str);
    if (mode === 'startsWith') {
        void q.where(column, 'like', `${esc}%`);
    } else if (mode === 'endsWith') {
        void q.where(column, 'like', `%${esc}`);
    } else if (mode === 'equals') {
        void q.where(column, '=', str);
    } else {
        void q.where(column, 'like', `%${esc}%`);
    }
}

function applyIdFilter(q: Knex.QueryBuilder, filters: Record<string, unknown>) {
    const f = filters.id;
    if (!f || typeof f !== 'object') {
        return;
    }
    const value = (f as Record<string, unknown>).value;
    if (value === null || value === '') {
        return;
    }
    const id = Number.parseInt(String(value), 10);
    if (id < 1) {
        return;
    }
    void q.where('ex_orders.id', '=', id);
}

function applyOrderDateFilter(q: Knex.QueryBuilder, filters: Record<string, unknown>) {
    const f = filters.order_date;
    if (!f || typeof f !== 'object') {
        return;
    }
    const fv = f as Record<string, unknown>;
    const value = fv.value;
    if (value === null || value === '') {
        return;
    }
    const mode = String(fv.matchMode ?? 'dateIs');
    if (mode === 'dateIs' || mode === 'equals') {
        try {
            const d = parseDateYmd(value);
            void q.whereRaw('DATE(ex_orders.order_date) = ?', [d]);
        } catch {
            /* abaikan */
        }
    } else {
        const str = typeof value === 'string' ? value.trim() : JSON.stringify(value);
        if (str !== '') {
            void q.where('ex_orders.order_date', 'like', `%${escapeLike(str)}%`);
        }
    }
}

function applyTotalAmountFilter(q: Knex.QueryBuilder, filters: Record<string, unknown>) {
    const f = filters.total_amount;
    if (!f || typeof f !== 'object') {
        return;
    }
    const value = (f as Record<string, unknown>).value;
    if (value === null || value === '') {
        return;
    }
    void q.where('ex_orders.total_amount', '=', Number(value));
}

function applyEnumFilter(
    q: Knex.QueryBuilder,
    filters: Record<string, unknown>,
    key: string,
    column: string,
    allowed: readonly string[],
) {
    const f = filters[key];
    if (!f || typeof f !== 'object') {
        return;
    }
    const value = (f as Record<string, unknown>).value;
    if (value === null || value === '') {
        return;
    }
    const v = typeof value === 'string' ? value : String(value);
    if (!allowed.includes(v)) {
        return;
    }
    void q.where(column, '=', v);
}

function applyTableFilters(q: Knex.QueryBuilder, filters: Record<string, unknown>) {
    const global = filters.global;
    if (global && typeof global === 'object') {
        const gv = String((global as Record<string, unknown>).value ?? '').trim();
        if (gv !== '') {
            const kw = `%${escapeLike(gv)}%`;
            void q.where((b) => {
                void b
                    .where('ex_orders.order_number', 'like', kw)
                    .orWhere('ex_customers.name', 'like', kw)
                    .orWhere('ex_customers.company', 'like', kw)
                    .orWhere('ex_customers.code', 'like', kw)
                    .orWhere('ex_customers.email', 'like', kw)
                    .orWhere('ex_customers.city', 'like', kw)
                    .orWhere('ex_customers.country', 'like', kw)
                    .orWhere('ex_orders.status', 'like', kw)
                    .orWhere('ex_orders.payment_method', 'like', kw)
                    .orWhere('ex_orders.shipping_city', 'like', kw);
            });
        }
    }

    applyColumnStringFilter(q, filters, 'order_number', 'ex_orders.order_number');
    applyColumnStringFilter(q, filters, 'customer_name', 'ex_customers.name');
    applyColumnStringFilter(q, filters, 'customer_company', 'ex_customers.company');
    applyColumnStringFilter(q, filters, 'customer_city', 'ex_customers.city');
    applyColumnStringFilter(q, filters, 'customer_country', 'ex_customers.country');
    applyIdFilter(q, filters);
    applyOrderDateFilter(q, filters);
    applyTotalAmountFilter(q, filters);
    applyEnumFilter(q, filters, 'order_status', 'ex_orders.status', ORDER_STATUSES);
    applyEnumFilter(q, filters, 'customer_status', 'ex_customers.status', CUSTOMER_STATUSES);
    applyEnumFilter(q, filters, 'payment_method', 'ex_orders.payment_method', PAYMENT_METHODS);
}

function applyUserSort(q: Knex.QueryBuilder, params: Record<string, unknown>) {
    const multi = params.multi_sort_meta;
    if (Array.isArray(multi) && multi.length > 0) {
        let applied = 0;
        for (const meta of multi) {
            if (applied >= MAX_MULTI_SORT) {
                break;
            }
            if (!meta || typeof meta !== 'object') {
                continue;
            }
            const m = meta as Record<string, unknown>;
            const field = String(m.field ?? '').trim();
            if (field === '' || !SORT_MAP[field]) {
                continue;
            }
            const order = Number(m.order ?? 1);
            const dir = order >= 0 ? 'asc' : 'desc';
            void q.orderBy(SORT_MAP[field], dir);
            applied += 1;
        }
        if (applied > 0) {
            return;
        }
    }

    const sortField = String(params.sortField ?? 'order_date');
    const sortOrder = Number(params.sortOrder ?? -1);
    const dir = sortOrder >= 0 ? 'asc' : 'desc';
    const col = SORT_MAP[sortField] ?? 'ex_orders.order_date';
    void q.orderBy(col, dir);
}

function rowToJoinedArray(row: Record<string, unknown>): Record<string, unknown> {
    return {
        id: Number(row.id),
        customer_id: Number(row.customer_id),
        order_number: String(row.order_number ?? ''),
        order_date: row.order_date != null ? String(row.order_date) : null,
        total_amount: row.total_amount !== null && row.total_amount !== undefined ? Number(row.total_amount) : null,
        order_status: String(row.order_status ?? ''),
        payment_method: String(row.payment_method ?? ''),
        shipping_city: row.shipping_city != null ? String(row.shipping_city) : null,
        shipping_country: row.shipping_country != null ? String(row.shipping_country) : null,
        customer_code: String(row.customer_code ?? ''),
        customer_name: String(row.customer_name ?? ''),
        customer_email: row.customer_email != null ? String(row.customer_email) : null,
        customer_company: row.customer_company != null ? String(row.customer_company) : null,
        customer_city: row.customer_city != null ? String(row.customer_city) : null,
        customer_country: row.customer_country != null ? String(row.customer_country) : null,
        customer_status: String(row.customer_status ?? ''),
        customer_verified: Boolean(Number(row.customer_verified)),
        avatar_url: row.avatar_url != null ? String(row.avatar_url) : null,
    };
}

async function dataList(knex: Knex, params: Record<string, unknown>) {
    const hasO = await knex.schema.hasTable('ex_orders');
    const hasC = await knex.schema.hasTable('ex_customers');
    if (!hasO || !hasC) {
        return {
            result: [],
            total: 0,
            page: 1,
            limit: Math.max(Number(params.rows ?? params.limit ?? 20) || 1, 1),
            pages: 0,
        };
    }

    let rows = Math.max(Number(params.rows ?? params.limit ?? 20) || 1, 1);
    let first = Number(params.first ?? 0);
    if (first < 0) {
        first = 0;
    }
    if (params.page !== undefined) {
        const page = Math.max(Number(params.page ?? 1) || 1, 1);
        first = (page - 1) * rows;
    }

    const filters =
        params.filters != null && typeof params.filters === 'object'
            ? (params.filters as Record<string, unknown>)
            : {};

    const orderStatusesToolbar = normalizeOrderStatusesParam(params);

    let q = baseJoin(knex);
    applyTableFilters(q, filters);
    if (orderStatusesToolbar.length > 0) {
        void q.whereIn('ex_orders.status', orderStatusesToolbar);
    }

    const rowGroupBy = params.row_group_by != null ? String(params.row_group_by).trim() : '';
    if (rowGroupBy === 'customer_name') {
        void q.orderBy('ex_customers.name', 'asc');
    }

    // Hanya hitung baris join: bersihkan SELECT/ORDER agar tidak bentrok sql_mode=only_full_group_by (MySQL 8).
    const countRow = await q.clone().clearSelect().clearOrder().count('* as c').first();
    const total = Number((countRow as { c?: unknown } | undefined)?.c ?? 0);

    applyUserSort(q, params);
    void q.orderBy('ex_orders.id', 'asc');

    const items = (await q.offset(first).limit(rows)) as Record<string, unknown>[];
    const pageNum = Math.floor(first / rows) + 1;

    return {
        result: items.map((r) => rowToJoinedArray(r)),
        total,
        page: pageNum,
        limit: rows,
        pages: Math.ceil(total / Math.max(rows, 1)),
    };
}

async function customerList(knex: Knex, params: Record<string, unknown>) {
    const has = await knex.schema.hasTable('ex_customers');
    if (!has) {
        return { result: [] };
    }
    const keyword = String(params.keyword ?? '').trim();
    const limit = Math.min(Math.max(Number(params.limit ?? 200) || 1, 1), 500);

    let q = knex('ex_customers').select('id', 'code', 'name', 'company').orderBy('name');
    if (keyword !== '') {
        const kw = `%${escapeLike(keyword)}%`;
        void q.where((b) => {
            void b.where('name', 'like', kw).orWhere('code', 'like', kw).orWhere('company', 'like', kw);
        });
    }
    const rows = await q.limit(limit);
    const items = (rows as Record<string, unknown>[]).map((c) => {
        const company = c.company != null ? String(c.company) : '';
        const code = String(c.code ?? '');
        const name = String(c.name ?? '');
        const label = company ? `${code} — ${name} (${company})` : `${code} — ${name}`;
        return {
            id: Number(c.id),
            code,
            name,
            company,
            label,
        };
    });
    return { result: items };
}

function customerEntityToArray(c: Record<string, unknown>): Record<string, unknown> {
    return {
        id: Number(c.id),
        code: String(c.code ?? ''),
        name: String(c.name ?? ''),
        company: c.company != null ? String(c.company) : '',
        country: c.country != null ? String(c.country) : '',
        city: c.city != null ? String(c.city) : '',
        representative: c.representative != null ? String(c.representative) : '',
        email: c.email != null ? String(c.email) : '',
        phone: c.phone != null ? String(c.phone) : '',
        status: String(c.status ?? ''),
        verified: Boolean(Number(c.verified)),
        date_added: c.date_added != null ? parseDateYmd(c.date_added) : null,
        last_order_date: c.last_order_date != null ? parseDateYmd(c.last_order_date) : null,
        total_spent: c.total_spent != null ? Number(c.total_spent) : 0,
        avatar_url: c.avatar_url != null ? String(c.avatar_url) : '',
        notes: c.notes != null ? String(c.notes) : '',
        rating: c.rating != null && c.rating !== '' ? Number.parseInt(String(c.rating), 10) : null,
    };
}

async function customerGet(knex: Knex, params: Record<string, unknown>) {
    const has = await knex.schema.hasTable('ex_customers');
    if (!has) {
        throw new Error('ERR_VALIDATE_422: Data contoh pelanggan tidak tersedia');
    }
    const id = Number(params.id ?? 0);
    if (!Number.isFinite(id) || id <= 0) {
        throw new Error('ERR_VALIDATE_422: id pelanggan wajib diisi');
    }
    const c = await knex('ex_customers').where({ id }).first();
    if (c === undefined) {
        throw new Error('ERR_VALIDATE_422: Pelanggan tidak ditemukan');
    }
    return { result: customerEntityToArray(c as Record<string, unknown>) };
}

async function customerInsert(knex: Knex, params: Record<string, unknown>) {
    const has = await knex.schema.hasTable('ex_customers');
    if (!has) {
        throw new Error('ERR_VALIDATE_422: Data contoh pelanggan tidak tersedia');
    }

    let code = String(params.code ?? '').trim();
    const name = String(params.name ?? '').trim();
    if (name === '') {
        throw new Error('ERR_VALIDATE_422: Nama pelanggan wajib diisi');
    }

    if (code === '') {
        const last = await knex('ex_customers').max('id as m').first();
        const next = Number((last as { m?: unknown } | undefined)?.m ?? 0) + 1;
        code = `C${String(next).padStart(5, '0')}`;
    } else {
        const exists = await knex('ex_customers').where({ code }).first();
        if (exists !== undefined) {
            throw new Error('ERR_VALIDATE_422: Kode pelanggan sudah dipakai');
        }
    }

    let status = String(params.status ?? 'ACTIVE').trim() || 'ACTIVE';
    if (!CUSTOMER_STATUSES.includes(status as (typeof CUSTOMER_STATUSES)[number])) {
        throw new Error('ERR_VALIDATE_422: Status pelanggan tidak valid');
    }

    const [newId] = await knex('ex_customers').insert({
        code,
        name,
        company: String(params.company ?? '').trim(),
        country: String(params.country ?? '').trim(),
        city: String(params.city ?? '').trim(),
        representative: String(params.representative ?? '').trim(),
        email: String(params.email ?? '').trim(),
        phone: String(params.phone ?? '').trim(),
        status,
        verified: params.verified ? 1 : 0,
        date_added:
            params.date_added !== undefined && params.date_added !== ''
                ? parseDateYmd(params.date_added)
                : new Date().toISOString().slice(0, 10),
        avatar_url:
            String(params.avatar_url ?? '').trim() || 'https://primevue.org/images/avatar/amyelsner.png',
        notes: String(params.notes ?? '').trim(),
        rating: normalizeRatingParam(params.rating),
        created_at: knex.fn.now(),
        updated_at: knex.fn.now(),
    });
    const idNum = typeof newId === 'number' ? newId : Number(newId);
    return { id: idNum, code };
}

async function customerUpdate(knex: Knex, params: Record<string, unknown>) {
    const has = await knex.schema.hasTable('ex_customers');
    if (!has) {
        throw new Error('ERR_VALIDATE_422: Data contoh pelanggan tidak tersedia');
    }
    const id = Number(params.id ?? 0);
    if (!Number.isFinite(id) || id <= 0) {
        throw new Error('ERR_VALIDATE_422: id pelanggan wajib diisi');
    }
    const cur = await knex('ex_customers').where({ id }).first();
    if (cur === undefined) {
        throw new Error('ERR_VALIDATE_422: Pelanggan tidak ditemukan');
    }
    const customer = cur as Record<string, unknown>;

    let status = String(params.status ?? customer.status ?? 'ACTIVE').trim() || 'ACTIVE';
    if (!CUSTOMER_STATUSES.includes(status as (typeof CUSTOMER_STATUSES)[number])) {
        throw new Error('ERR_VALIDATE_422: Status pelanggan tidak valid');
    }

    await knex('ex_customers')
        .where({ id })
        .update({
            name: String(params.name ?? customer.name ?? '').trim(),
            company: String(params.company ?? customer.company ?? '').trim(),
            country: String(params.country ?? customer.country ?? '').trim(),
            city: String(params.city ?? customer.city ?? '').trim(),
            representative: String(params.representative ?? customer.representative ?? '').trim(),
            email: String(params.email ?? customer.email ?? '').trim(),
            phone: String(params.phone ?? customer.phone ?? '').trim(),
            status,
            verified: Object.prototype.hasOwnProperty.call(params, 'verified')
                ? params.verified
                    ? 1
                    : 0
                : customer.verified
                  ? 1
                  : 0,
            date_added:
                params.date_added !== undefined && params.date_added !== ''
                    ? parseDateYmd(params.date_added)
                    : parseDateYmd(customer.date_added),
            avatar_url:
                String(params.avatar_url ?? customer.avatar_url ?? '').trim() || String(customer.avatar_url ?? ''),
            notes: String(params.notes ?? customer.notes ?? '').trim(),
            rating: Object.prototype.hasOwnProperty.call(params, 'rating')
                ? normalizeRatingParam(params.rating)
                : customer.rating != null && customer.rating !== ''
                  ? Number.parseInt(String(customer.rating), 10)
                  : null,
            updated_at: knex.fn.now(),
        });
    return { id };
}

async function customerDelete(knex: Knex, params: Record<string, unknown>) {
    const has = await knex.schema.hasTable('ex_customers');
    if (!has) {
        throw new Error('ERR_VALIDATE_422: Data contoh pelanggan tidak tersedia');
    }
    let raw = params.ids ?? params.id ?? [];
    if (!Array.isArray(raw)) {
        raw = [raw];
    }
    const ids = [...new Set((raw as unknown[]).map((x) => Number.parseInt(String(x), 10)).filter((n) => n > 0))];
    if (ids.length === 0) {
        throw new Error('ERR_VALIDATE_422: Pilih minimal satu pelanggan');
    }
    const deleted = await knex('ex_customers').whereIn('id', ids).delete();
    return { deleted };
}

async function orderInsert(knex: Knex, params: Record<string, unknown>) {
    const hasO = await knex.schema.hasTable('ex_orders');
    const hasC = await knex.schema.hasTable('ex_customers');
    if (!hasO || !hasC) {
        throw new Error('ERR_VALIDATE_422: Tabel tidak tersedia');
    }

    const customerId = Number(params.customer_id ?? 0);
    if (!Number.isFinite(customerId) || customerId <= 0) {
        throw new Error('ERR_VALIDATE_422: Pelanggan wajib dipilih');
    }
    const cust = await knex('ex_customers').where({ id: customerId }).first();
    if (cust === undefined) {
        throw new Error('ERR_VALIDATE_422: Pelanggan tidak ditemukan');
    }

    const orderDate =
        params.order_date !== undefined && params.order_date !== ''
            ? parseDateYmd(params.order_date)
            : new Date().toISOString().slice(0, 10);
    const year = new Date(`${orderDate}T12:00:00`).getFullYear();
    const cntRow = await knex('ex_orders').whereRaw('YEAR(order_date) = ?', [year]).count('* as c').first();
    const seq = Number((cntRow as { c?: unknown } | undefined)?.c ?? 0) + 1;
    const orderNumber = `ORD-${year}-${String(seq).padStart(6, '0')}`;

    let status = String(params.status ?? params.order_status ?? 'PENDING').trim() || 'PENDING';
    if (!ORDER_STATUSES.includes(status as (typeof ORDER_STATUSES)[number])) {
        throw new Error('ERR_VALIDATE_422: Status order tidak valid');
    }

    let payment = String(params.payment_method ?? 'TRANSFER').trim() || 'TRANSFER';
    if (!PAYMENT_METHODS.includes(payment as (typeof PAYMENT_METHODS)[number])) {
        throw new Error('ERR_VALIDATE_422: Metode pembayaran tidak valid');
    }

    const [newId] = await knex('ex_orders').insert({
        customer_id: customerId,
        order_number: orderNumber,
        order_date: orderDate,
        total_amount: Number(params.total_amount ?? 0),
        status,
        payment_method: payment,
        shipping_city: String(params.shipping_city ?? '').trim(),
        shipping_country: String(params.shipping_country ?? '').trim(),
        notes: String(params.notes ?? '').trim(),
        created_at: knex.fn.now(),
        updated_at: knex.fn.now(),
    });
    const idNum = typeof newId === 'number' ? newId : Number(newId);
    return { id: idNum, order_number: orderNumber };
}

async function orderUpdate(knex: Knex, params: Record<string, unknown>) {
    const has = await knex.schema.hasTable('ex_orders');
    if (!has) {
        throw new Error('ERR_VALIDATE_422: Data contoh pesanan tidak tersedia');
    }
    const id = Number(params.id ?? 0);
    if (!Number.isFinite(id) || id <= 0) {
        throw new Error('ERR_VALIDATE_422: id order wajib diisi');
    }
    const row = await knex('ex_orders').where({ id }).first();
    if (row === undefined) {
        throw new Error('ERR_VALIDATE_422: Order tidak ditemukan');
    }
    const order = row as Record<string, unknown>;

    let status = String(params.status ?? params.order_status ?? order.status ?? '').trim() || String(order.status);
    if (!ORDER_STATUSES.includes(status as (typeof ORDER_STATUSES)[number])) {
        throw new Error('ERR_VALIDATE_422: Status order tidak valid');
    }

    let payment = String(params.payment_method ?? order.payment_method ?? '').trim() || String(order.payment_method);
    if (!PAYMENT_METHODS.includes(payment as (typeof PAYMENT_METHODS)[number])) {
        throw new Error('ERR_VALIDATE_422: Metode pembayaran tidak valid');
    }

    await knex('ex_orders')
        .where({ id })
        .update({
            order_date:
                params.order_date !== undefined && params.order_date !== ''
                    ? parseDateYmd(params.order_date)
                    : parseDateYmd(order.order_date),
            total_amount: Object.prototype.hasOwnProperty.call(params, 'total_amount')
                ? Number(params.total_amount)
                : Number(order.total_amount),
            status,
            payment_method: payment,
            shipping_city: Object.prototype.hasOwnProperty.call(params, 'shipping_city')
                ? String(params.shipping_city ?? '').trim()
                : order.shipping_city,
            shipping_country: Object.prototype.hasOwnProperty.call(params, 'shipping_country')
                ? String(params.shipping_country ?? '').trim()
                : order.shipping_country,
            notes: Object.prototype.hasOwnProperty.call(params, 'notes') ? String(params.notes ?? '').trim() : order.notes,
            updated_at: knex.fn.now(),
        });
    return { id };
}

async function orderDelete(knex: Knex, params: Record<string, unknown>) {
    const has = await knex.schema.hasTable('ex_orders');
    if (!has) {
        throw new Error('ERR_VALIDATE_422: Data contoh pesanan tidak tersedia');
    }
    let raw: unknown = params.ids ?? null;
    if (!Array.isArray(raw)) {
        const id = Number(params.id ?? 0);
        raw = id > 0 ? [id] : [];
    }
    const ids = [...new Set((raw as unknown[]).map((x) => Number.parseInt(String(x), 10)).filter((n) => n > 0))];
    if (ids.length === 0) {
        throw new Error('ERR_VALIDATE_422: Pilih minimal satu order');
    }
    const deleted = await knex('ex_orders').whereIn('id', ids).delete();
    return { deleted };
}

const devSampleCutordCoreModule = {
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        const key = `${option}.${action}`;
        switch (key) {
            case 'data.list':
                return dataList(knex, params);
            case 'customer.list':
                return customerList(knex, params);
            case 'customer.get':
                return customerGet(knex, params);
            case 'customer.insert':
                return customerInsert(knex, params);
            case 'customer.update':
                return customerUpdate(knex, params);
            case 'customer.delete':
                return customerDelete(knex, params);
            case 'order.insert':
                return orderInsert(knex, params);
            case 'order.update':
                return orderUpdate(knex, params);
            case 'order.delete':
                return orderDelete(knex, params);
            default:
                throw new Error(`ERR_ACTION_404: ${actionId}`);
        }
    },
};

export default devSampleCutordCoreModule;
