import type { Knex } from 'knex';
import {
    dataList,
    penyediaProfil,
    vendorDokumenInsert,
    vendorDokumenUpdate,
    vendorFileUpload,
    vendorKbliPicklist,
    vendorSubmit,
    vendorTiketCreate,
    vendorUpdate,
    withVendorEditPolicy,
    type Ctx,
} from '../_shared/eprocVendorService.js';

/** Handler profil perusahaan penyedia — data milik akun + dialog NIB. */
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
            return dataList(knex, ctx);
        case 'profil_get':
            return penyediaProfil(knex, ctx);
        case 'profil_submit':
            return vendorSubmit(knex, ctx, params);
        case 'profil_tiket_create':
            return vendorTiketCreate(knex, ctx, params);
        case 'vendor_update':
            return vendorUpdate(knex, ctx, params);
        case 'vendor_dokumen_insert':
            return withVendorEditPolicy(knex, ctx, 'dokumen', params, () => vendorDokumenInsert(knex, ctx, params));
        case 'vendor_dokumen_update':
            return withVendorEditPolicy(knex, ctx, 'dokumen', params, () => vendorDokumenUpdate(knex, ctx, params));
        case 'vendor_file_upload':
            return withVendorEditPolicy(knex, ctx, 'file', params, () => vendorFileUpload(knex, ctx, params));
        case 'vendor_kbli_picklist':
            return vendorKbliPicklist(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
