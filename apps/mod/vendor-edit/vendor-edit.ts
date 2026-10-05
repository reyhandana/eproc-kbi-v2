import type { Knex } from 'knex';
import {
    dataList,
    vendorAlamatSave,
    vendorBankDelete,
    vendorBankInsert,
    vendorBankUpdate,
    vendorDokumenDelete,
    vendorDokumenInsert,
    vendorDokumenUpdate,
    vendorFileUpload,
    vendorGet,
    vendorInsert,
    vendorKbliPicklist,
    vendorPengalamanDelete,
    vendorPengalamanInsert,
    vendorPengalamanUpdate,
    vendorPengurusDelete,
    vendorPengurusInsert,
    vendorPengurusUpdate,
    vendorPicDelete,
    vendorPicInsert,
    vendorPicUpdate,
    vendorUpdate,
    withVendorEditPolicy,
    type Ctx,
} from '../_shared/eprocVendorService.js';

/** Handler form entry vendor bertab (satu tab penuh). */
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
        case 'vendor_get':
            return vendorGet(knex, ctx, params);
        case 'vendor_insert':
            return vendorInsert(knex, ctx, params);
        case 'vendor_update':
            return vendorUpdate(knex, ctx, params);
        case 'vendor_alamat_save':
            return withVendorEditPolicy(knex, ctx, 'alamat', params, () => vendorAlamatSave(knex, ctx, params));
        case 'vendor_pic_insert':
            return withVendorEditPolicy(knex, ctx, 'pic', params, () => vendorPicInsert(knex, ctx, params));
        case 'vendor_pic_update':
            return withVendorEditPolicy(knex, ctx, 'pic', params, () => vendorPicUpdate(knex, ctx, params));
        case 'vendor_pic_delete':
            return withVendorEditPolicy(knex, ctx, 'pic', params, () => vendorPicDelete(knex, ctx, params));
        case 'vendor_dokumen_insert':
            return withVendorEditPolicy(knex, ctx, 'dokumen', params, () => vendorDokumenInsert(knex, ctx, params));
        case 'vendor_dokumen_update':
            return withVendorEditPolicy(knex, ctx, 'dokumen', params, () => vendorDokumenUpdate(knex, ctx, params));
        case 'vendor_dokumen_delete':
            return withVendorEditPolicy(knex, ctx, 'dokumen', params, () => vendorDokumenDelete(knex, ctx, params));
        case 'vendor_pengurus_insert':
            return withVendorEditPolicy(knex, ctx, 'pengurus', params, () => vendorPengurusInsert(knex, ctx, params));
        case 'vendor_pengurus_update':
            return withVendorEditPolicy(knex, ctx, 'pengurus', params, () => vendorPengurusUpdate(knex, ctx, params));
        case 'vendor_pengurus_delete':
            return withVendorEditPolicy(knex, ctx, 'pengurus', params, () => vendorPengurusDelete(knex, ctx, params));
        case 'vendor_bank_insert':
            return withVendorEditPolicy(knex, ctx, 'bank', params, () => vendorBankInsert(knex, ctx, params));
        case 'vendor_bank_update':
            return withVendorEditPolicy(knex, ctx, 'bank', params, () => vendorBankUpdate(knex, ctx, params));
        case 'vendor_bank_delete':
            return withVendorEditPolicy(knex, ctx, 'bank', params, () => vendorBankDelete(knex, ctx, params));
        case 'vendor_pengalaman_insert':
            return withVendorEditPolicy(knex, ctx, 'pengalaman', params, () => vendorPengalamanInsert(knex, ctx, params));
        case 'vendor_pengalaman_update':
            return withVendorEditPolicy(knex, ctx, 'pengalaman', params, () => vendorPengalamanUpdate(knex, ctx, params));
        case 'vendor_pengalaman_delete':
            return withVendorEditPolicy(knex, ctx, 'pengalaman', params, () => vendorPengalamanDelete(knex, ctx, params));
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
