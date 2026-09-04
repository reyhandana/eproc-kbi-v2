import type { Knex } from 'knex';
import { listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
import { publishFwRealtimeEvent } from '../_shared/fwRealtimePublish.js';

type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
    verifyPassword: (plain: string) => Promise<boolean>;
    hashPassword: (plain: string) => Promise<string>;
};

/** Angka aman dari parameter body/query. */
function numParam(v: unknown, def = 0): number {
    const n = Number(v);
    return Number.isFinite(n) ? n : def;
}

function isUnreadOnly(v: unknown): boolean {
    return v === true || v === 1 || v === '1' || String(v).toLowerCase() === 'true';
}

/** Pastikan baris notifikasi milik pengguna login. */
async function loadNotifikasiRow(knex: Knex, id: number, userId: string): Promise<Record<string, unknown>> {
    const row = await knex('fw_notifikasi').where({ id }).first();
    if (row === undefined) {
        throw new Error('ERR_VALIDATE_422: notifikasi tidak ditemukan');
    }
    const r = row as Record<string, unknown>;
    if (String(r.user_id ?? '') !== userId) {
        throw new Error('ERR_RBAC_403: Anda tidak dapat mengakses notifikasi ini');
    }
    return r;
}

/** Daftar notifikasi pengguna login (paginasi, opsional hanya belum dibaca). */
async function dataList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const { page, limit, offset } = parsePageLimit(params, 20);
    const unreadOnly = isUnreadOnly(params.unread_only);

    let q = knex('fw_notifikasi').where('user_id', ctx.userId);
    if (unreadOnly) {
        q = q.whereNull('read_at');
    }

    const countRow = await q.clone().clearSelect().clearOrder().count('* as c').first();
    const total = Number((countRow as Record<string, unknown> | undefined)?.c ?? 0);

    const rows = await q
        .clone()
        .orderBy('created_at', 'desc')
        .orderBy('id', 'desc')
        .limit(limit)
        .offset(offset)
        .select(
            'id',
            'jenis',
            'judul',
            'pesan',
            'read_at',
            'module_id',
            'entity_type',
            'entity_id',
            'meta',
            'created_at',
            'updated_at',
        );

    return listResponse(rows, total, page, limit);
}

/** Hitung jumlah notifikasi belum dibaca untuk satu user. */
async function countUnreadNotifikasi(knex: Knex, userId: string): Promise<number> {
    const countRow = await knex('fw_notifikasi')
        .where('user_id', userId)
        .whereNull('read_at')
        .count('* as c')
        .first();
    return Number((countRow as Record<string, unknown> | undefined)?.c ?? 0);
}

/** Push perubahan badge unread ke perangkat lain user yang sama. */
function publishNotifikasiUnreadChanged(userId: string, unread: number): void {
    publishFwRealtimeEvent(
        { userId, channel: 'notifikasi' },
        'notifikasi.unread_changed',
        { unread },
    );
}

async function dataUnreadCount(knex: Knex, ctx: Ctx) {
    const countRow = await knex('fw_notifikasi')
        .where('user_id', ctx.userId)
        .whereNull('read_at')
        .count('* as c')
        .first();
    const unread = Number((countRow as Record<string, unknown> | undefined)?.c ?? 0);
    return { unread };
}

/** Tandai satu notifikasi sebagai dibaca. */
async function dataMarkRead(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const id = numParam(params.id, 0);
    if (id <= 0) {
        throw new Error('ERR_VALIDATE_422: id wajib');
    }
    await loadNotifikasiRow(knex, id, ctx.userId);
    const now = new Date();
    await knex('fw_notifikasi')
        .where({ id, user_id: ctx.userId })
        .whereNull('read_at')
        .update({ read_at: now, updated_at: now });
    const unread = await countUnreadNotifikasi(knex, ctx.userId);
    publishNotifikasiUnreadChanged(ctx.userId, unread);
    return { ok: true };
}

/** Tandai semua notifikasi pengguna sebagai dibaca. */
async function dataMarkAllRead(knex: Knex, ctx: Ctx) {
    const now = new Date();
    const updated = await knex('fw_notifikasi')
        .where('user_id', ctx.userId)
        .whereNull('read_at')
        .update({ read_at: now, updated_at: now });
    publishNotifikasiUnreadChanged(ctx.userId, 0);
    return { ok: true, updated: Number(updated) };
}

const fwNotifikasiModule = {
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        const key = `${option}.${action}`;

        switch (key) {
            case 'data.list':
                return dataList(knex, ctx, params);
            case 'data.unread_count':
                return dataUnreadCount(knex, ctx);
            case 'data.mark_read':
                return dataMarkRead(knex, ctx, params);
            case 'data.mark_all_read':
                return dataMarkAllRead(knex, ctx);
            default:
                throw new Error(`ERR_ACTION_404: ${actionId}`);
        }
    },
};

export default fwNotifikasiModule;
