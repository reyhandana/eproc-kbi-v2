/**
 * Handler modul customer — master mitra/pelanggan non-vendor.
 */

import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { writeAudit } from '../_shared/eprocAudit.js';
import { loadFlags } from '../_shared/eprocFlags.js';
import {
    listUserJabatanForRequest,
    resolveActorInstansiId,
} from '../_shared/eprocRequestWorkContext.js';
import { getActorJabatanContext } from '../_shared/eprocStruktur.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import { assertCustomerEnabled, CUSTOMER_MSG, requireText, requireUuid } from './helpers.js';

/** Context dispatcher modul. */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** `instansi_id` actor login (jabatan aktif / portal penyedia). */
async function instansiOf(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}): Promise<string> {
    try {
        const requested = String(params.user_jabatan_id ?? '').trim();
        if (requested) {
            return await resolveActorInstansiId(knex, ctx.userId, params);
        }
        const primary = await getActorJabatanContext(knex, ctx.userId, { flag: 'primary' });
        if (!primary.user_jabatan_id) {
            throw errValidate(CUSTOMER_MSG.TENANT);
        }
        return await resolveActorInstansiId(knex, ctx.userId, { user_jabatan_id: primary.user_jabatan_id });
    } catch (e) {
        if (e && typeof e === 'object' && 'code' in e) throw e;
        throw errValidate(CUSTOMER_MSG.TENANT);
    }
}

/** Pastikan tabel domain ada. */
async function assertTable(knex: Knex, table: string): Promise<void> {
    const has = await knex.schema.hasTable(table);
    if (!has) {
        throw errValidate(CUSTOMER_MSG.NOT_AVAILABLE);
    }
}

/** Tulis jejak audit bila tabel tersedia. */
async function audit(
    knex: Knex,
    ctx: Ctx,
    tenantId: string,
    entity: string,
    id: string,
    action: string,
    before?: unknown,
    after?: unknown,
): Promise<void> {
    if (!(await knex.schema.hasTable('audit_log'))) {
        return;
    }
    await writeAudit(knex, {
        tenantId,
        entity,
        id,
        action,
        before: before ?? null,
        after: after ?? null,
        userId: ctx.userId,
    });
}

/** Akses modul + flag. */
async function dataList(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}) {
    const tenantId = await instansiOf(knex, ctx, params);
    const flags = await loadFlags(knex, tenantId);
    return { customer_enabled: flags.customer_enabled };
}

/** Daftar mitra. */
async function customerList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'customer');
    const tenantId = await instansiOf(knex, ctx, params);
    const flags = await loadFlags(knex, tenantId);
    assertCustomerEnabled(flags);
    const { page, limit, offset } = parsePageLimit(params);
    const q = knex('customer').where({ instansi_id: tenantId });
    applyKeywordIlike(q, String(params.keyword ?? ''), ['customer_nama', 'customer_kontak', 'customer_alamat']);
    const totalRow = await q.clone().count({ c: '*' }).first();
    const rows = await q.clone().orderBy('customer_nama', 'asc').limit(limit).offset(offset);
    return listResponse(rows, Number(totalRow?.c ?? 0), page, limit);
}

/** Detail mitra. */
async function customerGet(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'customer');
    const tenantId = await instansiOf(knex, ctx, params);
    const flags = await loadFlags(knex, tenantId);
    assertCustomerEnabled(flags);
    const id = requireUuid(params.customer_id, CUSTOMER_MSG.NOT_FOUND);
    const row = await knex('customer').where({ instansi_id: tenantId, customer_id: id }).first();
    if (!row) {
        throw errValidate(CUSTOMER_MSG.NOT_FOUND);
    }
    return row;
}

/** Tambah mitra. */
async function customerInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'customer');
    const tenantId = await instansiOf(knex, ctx, params);
    const flags = await loadFlags(knex, tenantId);
    assertCustomerEnabled(flags);
    const id = randomUUID();
    const row = {
        customer_id: id,
        instansi_id: tenantId,
        customer_nama: requireText(params.customer_nama, CUSTOMER_MSG.NAMA_REQUIRED),
        customer_alamat: String(params.customer_alamat ?? '').trim() || null,
        customer_kontak: String(params.customer_kontak ?? '').trim() || null,
        created_by: ctx.userId,
        updated_by: ctx.userId,
    };
    await knex('customer').insert(row);
    await audit(knex, ctx, tenantId, 'customer', id, 'insert', null, row);
    return { result: { ok: true, customer_id: id }, message: 'Mitra ditambahkan.' };
}

/** Ubah mitra. */
async function customerUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'customer');
    const tenantId = await instansiOf(knex, ctx, params);
    const flags = await loadFlags(knex, tenantId);
    assertCustomerEnabled(flags);
    const id = requireUuid(params.customer_id, CUSTOMER_MSG.NOT_FOUND);
    const before = await knex('customer').where({ instansi_id: tenantId, customer_id: id }).first();
    if (!before) {
        throw errValidate(CUSTOMER_MSG.NOT_FOUND);
    }
    const patch = {
        customer_nama: requireText(params.customer_nama, CUSTOMER_MSG.NAMA_REQUIRED),
        customer_alamat: String(params.customer_alamat ?? '').trim() || null,
        customer_kontak: String(params.customer_kontak ?? '').trim() || null,
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };
    await knex('customer').where({ customer_id: id }).update(patch);
    const after = await knex('customer').where({ customer_id: id }).first();
    await audit(knex, ctx, tenantId, 'customer', id, 'update', before, after);
    return { result: { ok: true, customer_id: id }, message: 'Mitra diperbarui.' };
}

/** Hapus mitra. */
async function customerDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'customer');
    const tenantId = await instansiOf(knex, ctx, params);
    const flags = await loadFlags(knex, tenantId);
    assertCustomerEnabled(flags);
    const id = requireUuid(params.customer_id, CUSTOMER_MSG.NOT_FOUND);
    const before = await knex('customer').where({ instansi_id: tenantId, customer_id: id }).first();
    if (!before) {
        throw errValidate(CUSTOMER_MSG.NOT_FOUND);
    }
    await knex('customer').where({ customer_id: id }).del();
    await audit(knex, ctx, tenantId, 'customer', id, 'delete', before, null);
    return { result: { ok: true, customer_id: id }, message: 'Mitra dihapus.' };
}

/** Handler modul customer. */
export async function handle(
    knex: Knex,
    ctx: Ctx,
    option: string,
    action: string,
    params: Record<string, unknown> = {},
): Promise<unknown> {
    const key = `${option}_${action}`;
    await ctx.authorize(ctx.moduleId, key);

    switch (key) {
        case 'data_list':
            return dataList(knex, ctx, params);
        case 'user_jabatan_list':
            return listUserJabatanForRequest(knex, { userId: ctx.userId }, params);
        case 'customer_list':
            return customerList(knex, ctx, params);
        case 'customer_get':
            return customerGet(knex, ctx, params);
        case 'customer_insert':
            return customerInsert(knex, ctx, params);
        case 'customer_update':
            return customerUpdate(knex, ctx, params);
        case 'customer_delete':
            return customerDelete(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
