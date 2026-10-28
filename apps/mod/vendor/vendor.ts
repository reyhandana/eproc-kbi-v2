import type { Knex } from 'knex';
import { listUserJabatanForRequest } from '../_shared/eprocRequestWorkContext.js';
import {
    dataList,
    vendorBlacklist,
    vendorBlastSend,
    vendorComplianceVerify,
    vendorDelete,
    vendorGet,
    vendorInsert,
    vendorList,
    vendorSkorSubmit,
    vendorSubmit,
    vendorTiketCreate,
    vendorTiketResolve,
    vendorUpdate,
    vendorVerify,
    type Ctx,
} from '../_shared/eprocVendorService.js';

/** Handler modul vendor. */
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
        case 'vendor_list':
            return vendorList(knex, ctx, params);
        case 'vendor_get':
            return vendorGet(knex, ctx, params);
        case 'vendor_insert':
            return vendorInsert(knex, ctx, params);
        case 'vendor_update':
            return vendorUpdate(knex, ctx, params);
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
        case 'vendor_blast_send':
            return vendorBlastSend(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };

/** Re-export helper untuk tes / konsumen modul. */
export { resolveVendorId, userHasGroup } from '../_shared/eprocVendorHelpers.js';
