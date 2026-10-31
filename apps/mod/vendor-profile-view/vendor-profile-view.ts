import type { Knex } from 'knex';
import {
    vendorBlacklist,
    vendorComplianceVerify,
    vendorDelete,
    vendorGet,
    vendorSkorSubmit,
    vendorSubmit,
    vendorTiketCreate,
    vendorTiketResolve,
    vendorVerify,
    type Ctx,
} from '../_shared/eprocVendorService.js';

/** Handler profil baca penyedia (tab terpisah dari daftar Manajemen Vendor). */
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
            return { ok: true };
        case 'vendor_get':
            return vendorGet(knex, ctx, params);
        case 'vendor_submit':
            return vendorSubmit(knex, ctx, params);
        case 'vendor_delete':
            return vendorDelete(knex, ctx, params);
        case 'vendor_verify':
            return vendorVerify(knex, ctx, params);
        case 'vendor_compliance_verify':
            return vendorComplianceVerify(knex, ctx, params);
        case 'vendor_blacklist':
            return vendorBlacklist(knex, ctx, params);
        case 'vendor_skor_submit':
            return vendorSkorSubmit(knex, ctx, params);
        case 'vendor_tiket_create':
            return vendorTiketCreate(knex, ctx, params);
        case 'vendor_tiket_resolve':
            return vendorTiketResolve(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
