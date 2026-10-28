import type { Knex } from 'knex';
import { eprocNotify } from '../eprocNotify.js';
import { writeAudit } from '../eprocAudit.js';
import { resolveTenantFromUserInstansi } from '../eprocRequestWorkContext.js';
import { isVendorActor } from '../eprocTahapContext.js';
import { isVendorOwnDataActor, resolveVendorId, resolveVendorTenantId } from '../eprocVendorHelpers.js';
import { errValidate } from '../fwUserFacingErrors.js';
import { PP_MSG } from './helpers.js';

/** Context dispatcher modul (subset yang dipakai). */
export type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Pembuktian UUID sederhana. */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** tenant konfigurasi: staf lewat user_instansi; penyedia lewat vendor_user. */
export async function tenantOf(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}): Promise<string> {
    if (await isVendorActor(knex, ctx.userId)) {
        return resolveVendorTenantId(knex, ctx.userId, PP_MSG.TENANT);
    }
    try {
        return await resolveTenantFromUserInstansi(knex, ctx.userId, params);
    } catch (e) {
        if (e && typeof e === 'object' && 'code' in e) {
            throw e;
        }
        throw errValidate(PP_MSG.TENANT);
    }
}

/** UUID wajib. */
export function needUuid(v: unknown, message: string = PP_MSG.REQUIRED): string {
    const s = String(v ?? '').trim();
    if (!UUID_RE.test(s)) {
        throw errValidate(message);
    }
    return s;
}

/** Aktor: penyedia murni (vendor_id dari akun) atau developer (boleh memilih vendor_id untuk uji). */
export async function resolveActor(knex: Knex, ctx: Ctx, params: Record<string, unknown>, wajibVendor: boolean): Promise<{ vendorId: string | null; own: boolean }> {
    if (await isVendorOwnDataActor(knex, ctx.userId)) {
        const own = await resolveVendorId(knex, ctx.userId);
        if (!own) {
            throw errValidate(PP_MSG.VENDOR_MISSING);
        }
        // vendor_id dari klien sengaja diabaikan.
        return { vendorId: own, own: true };
    }
    const asked = String(params.vendor_id ?? '').trim();
    if (asked !== '') {
        return { vendorId: needUuid(asked, PP_MSG.VENDOR_REQUIRED), own: false };
    }
    if (wajibVendor) {
        throw errValidate(PP_MSG.VENDOR_REQUIRED);
    }
    return { vendorId: null, own: false };
}

/** Tanggal dari kolom DB → Date atau null. */
export function toDate(v: unknown): Date | null {
    if (!v) return null;
    const d = new Date(v as string | number | Date);
    return Number.isNaN(d.getTime()) ? null : d;
}


/** Jejak audit domain paket-pekerjaan. */
export async function auditPp(knex: Knex, ctx: Ctx, tenantId: string, entity: string, id: string, action: string, before: unknown, after: unknown): Promise<void> {
    await writeAudit(knex, { tenantId, entity, id, action, before: before ?? null, after: after ?? null, userId: ctx.userId });
}

/** Notifikasi non-kritis ke PIC paket (gagal diabaikan). */
export async function notifyPic(knex: Knex, ctx: Ctx, paketId: string, judul: string, pesan: string, entityType: string, entityId: string): Promise<void> {
    try {
        const pic = (await knex('paket').where({ paket_id: paketId }).first('paket_pic_user_id')) as { paket_pic_user_id?: string } | undefined;
        await eprocNotify(knex, { user_id: String(pic?.paket_pic_user_id ?? ctx.userId), jenis: 'info', judul, pesan: pesan.slice(0, 200), module_id: 'paket', entity_type: entityType, entity_id: entityId });
    } catch {
        /* notifikasi bukan jalur kritis */
    }
}
