import type { Knex } from 'knex';
import { escapeLikeFragment } from '../_shared/fwModuleHelpers.js';

type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
    verifyPassword: (plain: string) => Promise<boolean>;
    hashPassword: (plain: string) => Promise<string>;
};

const CUSTOMER_STATUSES = ['ACTIVE', 'INACTIVE', 'PROSPECT', 'BLOCKED'] as const;

function emptyToNull(v: string): string | null {
    return v === '' ? null : v;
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

function customerToArray(
    row: Record<string, unknown>,
    opts: { includeRating: boolean },
): Record<string, unknown> {
    const base: Record<string, unknown> = {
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
        verified: Boolean(Number(row.verified)),
        date_added: row.date_added != null ? parseDateYmd(row.date_added) : null,
        last_order_date: row.last_order_date != null ? parseDateYmd(row.last_order_date) : null,
        total_spent: row.total_spent != null ? Number(row.total_spent) : 0,
        avatar_url: row.avatar_url != null ? String(row.avatar_url) : '',
        notes: row.notes != null ? String(row.notes) : '',
        created_at: row.created_at != null ? String(row.created_at) : null,
        updated_at: row.updated_at != null ? String(row.updated_at) : null,
    };
    if (opts.includeRating) {
        base.rating = row.rating != null && row.rating !== '' ? Number.parseInt(String(row.rating), 10) : null;
    } else {
        base.rating = null;
    }
    return base;
}

function dataList(params: Record<string, unknown>) {
    const limit = Math.max(Number(params.limit ?? params.rows ?? 20) || 1, 1);
    return {
        result: [],
        total: 0,
        page: 1,
        limit,
        pages: 0,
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
        const kw = `%${escapeLikeFragment(keyword)}%`;
        q = q.where((b) => {
            void b.where('name', 'like', kw).orWhere('code', 'like', kw).orWhere('company', 'like', kw);
        });
    }
    const rows = await q.limit(limit);
    const items = rows.map((c: Record<string, unknown>) => {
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

async function customerGet(knex: Knex, params: Record<string, unknown>) {
    const has = await knex.schema.hasTable('ex_customers');
    if (!has) {
        throw new Error('ERR_VALIDATE_422: Data contoh pelanggan tidak tersedia');
    }
    const id = Number(params.id ?? 0);
    if (!Number.isFinite(id) || id <= 0) {
        throw new Error('ERR_VALIDATE_422: id pelanggan wajib diisi');
    }
    const hasRating = await knex.schema.hasColumn('ex_customers', 'rating');
    const row = await knex('ex_customers').where({ id }).first();
    if (row === undefined) {
        throw new Error('ERR_VALIDATE_422: Pelanggan tidak ditemukan');
    }
    return { result: customerToArray(row as Record<string, unknown>, { includeRating: hasRating }) };
}

async function customerInsert(knex: Knex, params: Record<string, unknown>) {
    const has = await knex.schema.hasTable('ex_customers');
    if (!has) {
        throw new Error('ERR_VALIDATE_422: Data contoh pelanggan tidak tersedia');
    }
    const hasRating = await knex.schema.hasColumn('ex_customers', 'rating');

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

    const insertRow: Record<string, unknown> = {
        code,
        name,
        company: emptyToNull(String(params.company ?? '').trim()),
        country: emptyToNull(String(params.country ?? '').trim()),
        city: emptyToNull(String(params.city ?? '').trim()),
        representative: emptyToNull(String(params.representative ?? '').trim()),
        email: emptyToNull(String(params.email ?? '').trim()),
        phone: emptyToNull(String(params.phone ?? '').trim()),
        status,
        verified: params.verified ? 1 : 0,
        date_added:
            params.date_added !== undefined && params.date_added !== '' && params.date_added !== null
                ? parseDateYmd(params.date_added)
                : new Date().toISOString().slice(0, 10),
        last_order_date:
            params.last_order_date !== undefined && params.last_order_date !== '' && params.last_order_date !== null
                ? parseDateYmd(params.last_order_date)
                : null,
        total_spent: params.total_spent !== undefined ? Number(params.total_spent) : 0,
        avatar_url: String(params.avatar_url ?? '').trim() || 'https://primevue.org/images/avatar/amyelsner.png',
        notes: emptyToNull(String(params.notes ?? '').trim()),
        created_at: knex.fn.now(),
        updated_at: knex.fn.now(),
    };
    if (hasRating) {
        insertRow.rating = normalizeRatingParam(params.rating);
    }

    const [newId] = await knex('ex_customers').insert(insertRow);
    const idNum = typeof newId === 'number' ? newId : Number(newId);
    return { id: idNum, code };
}

async function customerUpdate(knex: Knex, params: Record<string, unknown>) {
    const has = await knex.schema.hasTable('ex_customers');
    if (!has) {
        throw new Error('ERR_VALIDATE_422: Data contoh pelanggan tidak tersedia');
    }
    const hasRating = await knex.schema.hasColumn('ex_customers', 'rating');

    const id = Number(params.id ?? 0);
    if (!Number.isFinite(id) || id <= 0) {
        throw new Error('ERR_VALIDATE_422: id pelanggan wajib diisi');
    }

    const cur = await knex('ex_customers').where({ id }).first();
    if (cur === undefined) {
        throw new Error('ERR_VALIDATE_422: Pelanggan tidak ditemukan');
    }
    const current = cur as Record<string, unknown>;

    let status = String(params.status ?? current.status ?? 'ACTIVE').trim() || 'ACTIVE';
    if (!CUSTOMER_STATUSES.includes(status as (typeof CUSTOMER_STATUSES)[number])) {
        throw new Error('ERR_VALIDATE_422: Status pelanggan tidak valid');
    }

    const updateRow: Record<string, unknown> = {
        name: String(params.name ?? current.name ?? '').trim(),
        company: emptyToNull(String(params.company ?? (current.company ?? '')).trim()),
        country: emptyToNull(String(params.country ?? (current.country ?? '')).trim()),
        city: emptyToNull(String(params.city ?? (current.city ?? '')).trim()),
        representative: emptyToNull(String(params.representative ?? (current.representative ?? '')).trim()),
        email: emptyToNull(String(params.email ?? (current.email ?? '')).trim()),
        phone: emptyToNull(String(params.phone ?? (current.phone ?? '')).trim()),
        status,
        verified: Object.prototype.hasOwnProperty.call(params, 'verified')
            ? params.verified
                ? 1
                : 0
            : current.verified
              ? 1
              : 0,
        date_added:
            params.date_added !== undefined && params.date_added !== '' && params.date_added !== null
                ? parseDateYmd(params.date_added)
                : parseDateYmd(current.date_added),
        last_order_date: Object.prototype.hasOwnProperty.call(params, 'last_order_date')
            ? params.last_order_date === null || params.last_order_date === ''
                ? null
                : parseDateYmd(params.last_order_date)
            : current.last_order_date != null
              ? parseDateYmd(current.last_order_date)
              : null,
        total_spent: Object.prototype.hasOwnProperty.call(params, 'total_spent')
            ? Number(params.total_spent)
            : Number(current.total_spent ?? 0),
        avatar_url:
            String(params.avatar_url ?? current.avatar_url ?? '').trim() ||
            String(current.avatar_url ?? 'https://primevue.org/images/avatar/amyelsner.png'),
        notes: emptyToNull(String(params.notes ?? (current.notes ?? '')).trim()),
        updated_at: knex.fn.now(),
    };
    if (hasRating) {
        updateRow.rating = Object.prototype.hasOwnProperty.call(params, 'rating')
            ? normalizeRatingParam(params.rating)
            : current.rating != null && current.rating !== ''
              ? Number.parseInt(String(current.rating), 10)
              : null;
    }

    await knex('ex_customers').where({ id }).update(updateRow);
    return { id };
}

const devSampleCustomerModule = {
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        const key = `${option}.${action}`;
        switch (key) {
            case 'data.list':
                return dataList(params);
            case 'customer.list':
                return customerList(knex, params);
            case 'customer.get':
                return customerGet(knex, params);
            case 'customer.insert':
                return customerInsert(knex, params);
            case 'customer.update':
                return customerUpdate(knex, params);
            default:
                throw new Error(`ERR_ACTION_404: ${actionId}`);
        }
    },
};

export default devSampleCustomerModule;
