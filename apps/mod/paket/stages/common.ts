import type { Knex } from 'knex';
import { writeAudit } from '../../_shared/eprocAudit.js';
import { eprocNotify } from '../../_shared/eprocNotify.js';
import { resolveActorInstansiId } from '../../_shared/eprocRequestWorkContext.js';
import { errValidate } from '../../_shared/fwUserFacingErrors.js';
import { AANWIJZING_MSG } from './aanwijzing/helpers.js';
import { requireUuid } from '../helpers.js';

/** Context dispatcher modul (subset yang dipakai). */
export type DispatchCtx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** `instansi_id` actor login (jabatan aktif / portal penyedia). */
export async function instansiOf(
    knex: Knex,
    ctx: DispatchCtx,
    params: Record<string, unknown> = {},
): Promise<string> {
    try {
        return await resolveActorInstansiId(knex, ctx.userId, params);
    } catch {
        throw errValidate(AANWIJZING_MSG.TENANT);
    }
}

/** User punya grup tertentu? */
async function hasGroup(knex: Knex, userId: string, groupId: string): Promise<boolean> {
    const row = await knex('fw_group_has_users').where({ user_id: userId, group_id: groupId }).first();
    return row !== undefined;
}

/** Aktor penyedia murni (own-data): grup vendor dan bukan staf internal. */
export async function isVendorActor(knex: Knex, userId: string): Promise<boolean> {
    if (!(await knex.schema.hasTable('fw_group_has_users')) || !(await hasGroup(knex, userId, 'vendor'))) {
        return false;
    }
    for (const g of ['developer', 'tim-pengadaan', 'executive', 'admin-master-data']) {
        if (await hasGroup(knex, userId, g)) {
            return false;
        }
    }
    return true;
}

/** vendor_id milik user penyedia (null bila tidak terhubung). */
export async function ownVendorId(knex: Knex, userId: string): Promise<string | null> {
    if (!(await knex.schema.hasTable('vendor_user'))) {
        return null;
    }
    const row = (await knex('vendor_user').where({ user_id: userId }).orderBy('created_at', 'asc').first()) as { vendor_id?: unknown } | undefined;
    const id = String(row?.vendor_id ?? '').trim();
    return id === '' ? null : id;
}

/** Tentukan vendor_id yang boleh dipakai: penyedia hanya miliknya; staf wajib menyebut vendor_id. */
export async function resolveActorVendor(knex: Knex, ctx: DispatchCtx, requested: unknown): Promise<string> {
    if (await isVendorActor(knex, ctx.userId)) {
        const own = await ownVendorId(knex, ctx.userId);
        if (!own) {
            throw errValidate(AANWIJZING_MSG.OWN_ONLY);
        }
        const asked = String(requested ?? '').trim();
        if (asked !== '' && asked !== own) {
            throw errValidate(AANWIJZING_MSG.OWN_ONLY);
        }
        return own;
    }
    return requireUuid(requested, AANWIJZING_MSG.VENDOR_REQUIRED);
}

/** Pastikan penyedia aktif di tenant ini. */
export async function assertVendorActive(knex: Knex, tenantId: string, vendorId: string): Promise<void> {
    const v = (await knex('vendor').where({ vendor_id: vendorId, instansi_id: tenantId }).first('vendor_status')) as { vendor_status?: string } | undefined;
    if (!v || String(v.vendor_status ?? '').toLowerCase() !== 'active') {
        throw errValidate(AANWIJZING_MSG.VENDOR_INACTIVE);
    }
}

/** Jejak audit bila tabel tersedia. */
export async function audit(knex: Knex, ctx: DispatchCtx, tenantId: string, entity: string, id: string, action: string, before: unknown, after: unknown): Promise<void> {
    if (!(await knex.schema.hasTable('audit_log'))) {
        return;
    }
    await writeAudit(knex, { tenantId, entity, id, action, before: before ?? null, after: after ?? null, userId: ctx.userId });
}

/** Notifikasi non-kritis ke PIC penyedia. */
export async function notifyVendor(knex: Knex, vendorId: string, judul: string, pesan: string, entityId: string): Promise<void> {
    try {
        if (!(await knex.schema.hasTable('vendor_user'))) {
            return;
        }
        const row = (await knex('vendor_user').where({ vendor_id: vendorId }).orderBy('created_at', 'asc').first()) as { user_id?: string } | undefined;
        if (!row?.user_id) {
            return;
        }
        await eprocNotify(knex, { user_id: row.user_id, jenis: 'info', judul, pesan: pesan.slice(0, 200), module_id: 'paket', entity_type: 'aanwijzing', entity_id: entityId });
    } catch {
        /* notifikasi bukan jalur kritis */
    }
}
