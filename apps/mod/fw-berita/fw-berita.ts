import type { Knex } from 'knex';
import { sanitizeRichHtml } from '../_shared/fwHtmlSanitize.js';
import { escapeLikeFragment } from '../_shared/fwModuleHelpers.js';

type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
    verifyPassword: (plain: string) => Promise<boolean>;
    hashPassword: (plain: string) => Promise<string>;
};

const JENIS = new Set(['berita', 'blog', 'pengumuman']);
const STATUS = new Set(['draft', 'published', 'archived']);

/** Normalisasi teks parameter request. */
function trim(s: unknown): string {
    return String(s ?? '').trim();
}

/** Angka aman dari parameter query/body. */
function numParam(v: unknown, def = 0): number {
    const n = Number(v);
    return Number.isFinite(n) ? n : def;
}

/** Meta paginasi list handler. */
function listMeta(page: number, limit: number, total: number) {
    return {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit) || 1,
    };
}

function normalizeJenis(v: unknown): string {
    const s = trim(v).toLowerCase();
    if (s === '' || !JENIS.has(s)) {
        return 'berita';
    }
    return s;
}

function normalizeStatus(v: unknown): string {
    const s = trim(v).toLowerCase();
    if (s === '' || !STATUS.has(s)) {
        return 'draft';
    }
    return s;
}

/** Parse parameter tanggal-waktu ISO ke Date atau null (string kosong). */
function parseIsoDateTime(v: unknown): Date | null {
    if (v === undefined || v === null || v === '') {
        return null;
    }
    if (v instanceof Date) {
        return Number.isNaN(v.getTime()) ? null : v;
    }
    const s = String(v).trim();
    if (s === '') {
        return null;
    }
    const d = new Date(s);
    if (Number.isNaN(d.getTime())) {
        throw new Error('ERR_VALIDATE_422: format tanggal/waktu tidak valid');
    }
    return d;
}

/** Terapkan publish_start / publish_end sesuai status tayang. */
function applyPublishWindow(
    patch: Record<string, unknown>,
    params: Record<string, unknown>,
    status: string,
): void {
    if (status !== 'published') {
        patch.publish_start = null;
        patch.publish_end = null;
        return;
    }

    const start = parseIsoDateTime(params.publish_start);
    if (start === null) {
        throw new Error('ERR_VALIDATE_422: publish_start wajib saat status tayang');
    }

    const end = parseIsoDateTime(params.publish_end);
    if (end !== null && end.getTime() < start.getTime()) {
        throw new Error('ERR_VALIDATE_422: publish_end tidak boleh lebih awal dari publish_start');
    }

    patch.publish_start = start;
    patch.publish_end = end;
}

function slugify(raw: unknown): string {
    const s = trim(raw)
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 200);
    return s || 'artikel';
}

/** Slug unik global di fw_berita. */
async function pickUniqueSlug(knex: Knex, base: string, excludeId: number | null): Promise<string> {
    let candidate = base;
    for (let n = 0; n < 50; n += 1) {
        const q = knex('fw_berita').where({ slug: candidate });
        if (excludeId !== null) {
            void q.whereNot('id', excludeId);
        }
        const exists = await q.first();
        if (exists === undefined) {
            return candidate;
        }
        candidate = `${base}-${n + 2}`;
    }
    return `${base}-${Date.now()}`;
}

function mapRow(r: Record<string, unknown>) {
    return {
        id: r.id,
        judul: r.judul ?? '',
        slug: r.slug ?? null,
        ringkasan: r.ringkasan ?? null,
        isi: sanitizeRichHtml(r.isi ?? ''),
        jenis: r.jenis ?? 'berita',
        status: r.status ?? 'draft',
        pinned: Number(r.pinned) === 1,
        gambar_url: r.gambar_url ?? null,
        published_at: r.published_at ?? null,
        publish_start: r.publish_start ?? null,
        publish_end: r.publish_end ?? null,
        created_by: r.created_by ?? '',
        updated_by: r.updated_by ?? null,
        created_at: r.created_at ?? null,
        updated_at: r.updated_at ?? null,
        pembuat_nama: r.pembuat_nama ?? null,
        pembuat_username: r.pembuat_username ?? null,
    };
}

async function dataList(knex: Knex, _ctx: Ctx, params: Record<string, unknown>) {
    const page = Math.max(numParam(params.page, 1), 1);
    const limit = Math.min(Math.max(numParam(params.limit, 20), 1), 100);
    const keyword = trim(params.keyword);
    const jenis = trim(params.jenis).toLowerCase();
    const status = trim(params.status).toLowerCase();
    const publishedFrom = trim(params.published_from);
    const publishedTo = trim(params.published_to);
    const pinnedRaw = params.pinned;

    let q = knex('fw_berita as b').leftJoin('fw_users as u', 'u.user_id', 'b.created_by');

    if (jenis !== '' && JENIS.has(jenis)) {
        q = q.andWhere('b.jenis', jenis);
    }
    if (status !== '' && STATUS.has(status)) {
        q = q.andWhere('b.status', status);
    }
    if (pinnedRaw === 1 || pinnedRaw === '1' || pinnedRaw === true) {
        q = q.andWhere('b.pinned', 1);
    } else if (pinnedRaw === 0 || pinnedRaw === '0' || pinnedRaw === false) {
        q = q.andWhere('b.pinned', 0);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(publishedFrom)) {
        q = q.andWhere('b.published_at', '>=', `${publishedFrom} 00:00:00`);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(publishedTo)) {
        q = q.andWhere('b.published_at', '<=', `${publishedTo} 23:59:59`);
    }
    if (keyword !== '') {
        const like = `%${escapeLikeFragment(keyword)}%`;
        q = q.andWhere((b0) => {
            void b0
                .where('b.judul', 'like', like)
                .orWhere('b.ringkasan', 'like', like)
                .orWhere('b.isi', 'like', like);
        });
    }

    const countRow = await q.clone().clearSelect().clearOrder().countDistinct('b.id as c').first();
    const total = Number((countRow as Record<string, unknown> | undefined)?.c ?? 0);

    const rawRows = await q
        .clone()
        .orderBy('b.pinned', 'desc')
        .orderBy('b.published_at', 'desc')
        .orderBy('b.created_at', 'desc')
        .limit(limit)
        .offset((page - 1) * limit)
        .select(
            'b.id',
            'b.judul',
            'b.slug',
            'b.ringkasan',
            'b.jenis',
            'b.status',
            'b.pinned',
            'b.gambar_url',
            'b.published_at',
            'b.publish_start',
            'b.publish_end',
            'b.created_at',
            'b.updated_at',
            'b.created_by',
            'u.nama as pembuat_nama',
            'u.username as pembuat_username',
        );

    const result = (rawRows as Record<string, unknown>[]).map((r) => mapRow(r));

    return { result, ...listMeta(page, limit, total) };
}

async function dataGet(knex: Knex, _ctx: Ctx, params: Record<string, unknown>) {
    const id = numParam(params.id, 0);
    if (id <= 0) {
        throw new Error('ERR_VALIDATE_422: id wajib');
    }

    const row = await knex('fw_berita as b')
        .leftJoin('fw_users as u', 'u.user_id', 'b.created_by')
        .where('b.id', id)
        .select(
            'b.id',
            'b.judul',
            'b.slug',
            'b.ringkasan',
            'b.isi',
            'b.jenis',
            'b.status',
            'b.pinned',
            'b.gambar_url',
            'b.published_at',
            'b.publish_start',
            'b.publish_end',
            'b.meta',
            'b.created_at',
            'b.updated_at',
            'b.created_by',
            'b.updated_by',
            'u.nama as pembuat_nama',
            'u.username as pembuat_username',
        )
        .first();

    if (row === undefined) {
        throw new Error('ERR_VALIDATE_422: artikel tidak ditemukan');
    }

    return mapRow(row as Record<string, unknown>);
}

async function dataInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const judul = trim(params.judul);
    if (judul === '') {
        throw new Error('ERR_VALIDATE_422: judul wajib');
    }

    const jenis = normalizeJenis(params.jenis);
    const status = normalizeStatus(params.status);
    const isi =
        params.isi !== undefined && params.isi !== null ? sanitizeRichHtml(String(params.isi)) : '';
    const ringkasanRaw = trim(params.ringkasan);
    const ringkasan = ringkasanRaw === '' ? null : ringkasanRaw.slice(0, 1024);
    const gambarRaw = trim(params.gambar_url);
    const gambar_url = gambarRaw === '' ? null : gambarRaw.slice(0, 512);
    const pinned = numParam(params.pinned, 0) === 1 ? 1 : 0;

    let slugIn = trim(params.slug);
    if (slugIn === '') {
        slugIn = slugify(judul);
    } else {
        slugIn = slugify(slugIn);
    }
    const slug = await pickUniqueSlug(knex, slugIn, null);

    const ins: Record<string, unknown> = {
        judul,
        slug,
        ringkasan,
        isi,
        jenis,
        status,
        pinned,
        gambar_url,
        created_by: ctx.userId,
        updated_by: ctx.userId,
        created_at: knex.fn.now(),
        updated_at: knex.fn.now(),
    };
    applyPublishWindow(ins, params, status);

    if (status === 'published') {
        ins.published_at = knex.fn.now();
    }

    const insRes = await knex('fw_berita').insert(ins);
    const insertId = Array.isArray(insRes) ? insRes[0] : insRes;
    const id = numParam(insertId, 0);

    return { result: { id } };
}

async function dataUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const id = numParam(params.id, 0);
    if (id <= 0) {
        throw new Error('ERR_VALIDATE_422: id wajib');
    }

    const existing = await knex('fw_berita').where({ id }).first();
    if (existing === undefined) {
        throw new Error('ERR_VALIDATE_422: artikel tidak ditemukan');
    }

    const ex = existing as Record<string, unknown>;
    const patch: Record<string, unknown> = {
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };

    if (params.judul !== undefined) {
        const judul = trim(params.judul);
        if (judul === '') {
            throw new Error('ERR_VALIDATE_422: judul tidak boleh kosong');
        }
        patch.judul = judul;
    }

    if (params.isi !== undefined) {
        patch.isi = sanitizeRichHtml(String(params.isi ?? ''));
    }

    if (params.ringkasan !== undefined) {
        const r = trim(params.ringkasan);
        patch.ringkasan = r === '' ? null : r.slice(0, 1024);
    }

    if (params.jenis !== undefined) {
        patch.jenis = normalizeJenis(params.jenis);
    }

    if (params.status !== undefined) {
        patch.status = normalizeStatus(params.status);
    }

    if (params.pinned !== undefined) {
        patch.pinned = numParam(params.pinned, 0) === 1 ? 1 : 0;
    }

    if (params.gambar_url !== undefined) {
        const g = trim(params.gambar_url);
        patch.gambar_url = g === '' ? null : g.slice(0, 512);
    }

    if (params.slug !== undefined) {
        let s = trim(params.slug);
        if (s === '') {
            s = slugify(patch.judul ?? ex.judul);
        } else {
            s = slugify(s);
        }
        patch.slug = await pickUniqueSlug(knex, s, id);
    }

    const newStatus = (patch.status as string | undefined) ?? String(ex.status ?? 'draft');
    const oldStatus = String(ex.status ?? 'draft');

    const hasPublishParams = params.publish_start !== undefined || params.publish_end !== undefined;
    if (hasPublishParams || newStatus !== oldStatus) {
        const publishParams =
            hasPublishParams
                ? params
                : {
                      publish_start: ex.publish_start,
                      publish_end: ex.publish_end,
                  };
        applyPublishWindow(patch, publishParams, newStatus);
    }

    if (newStatus === 'published' && oldStatus !== 'published') {
        patch.published_at = knex.fn.now();
    } else if (newStatus !== 'published') {
        patch.published_at = null;
    }

    await knex('fw_berita').where({ id }).update(patch);

    return { result: { id } };
}

async function dataDelete(knex: Knex, _ctx: Ctx, params: Record<string, unknown>) {
    const id = numParam(params.id, 0);
    if (id <= 0) {
        throw new Error('ERR_VALIDATE_422: id wajib');
    }

    const n = await knex('fw_berita').where({ id }).delete();
    if (n === 0) {
        throw new Error('ERR_VALIDATE_422: artikel tidak ditemukan');
    }

    return { result: { ok: true } };
}

const fwBeritaModule = {
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        const key = `${option}.${action}`;

        switch (key) {
            case 'data.list':
                return dataList(knex, ctx, params);
            case 'data.get':
                return dataGet(knex, ctx, params);
            case 'data.insert':
                return dataInsert(knex, ctx, params);
            case 'data.update':
                return dataUpdate(knex, ctx, params);
            case 'data.delete':
                return dataDelete(knex, ctx, params);
            default:
                throw new Error(`ERR_ACTION_404: ${actionId}`);
        }
    },
};

export default fwBeritaModule;
