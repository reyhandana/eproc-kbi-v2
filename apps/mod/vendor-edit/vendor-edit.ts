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
            return vendorAlamatSave(knex, ctx, params);
        case 'vendor_pic_insert':
            return vendorPicInsert(knex, ctx, params);
        case 'vendor_pic_update':
            return vendorPicUpdate(knex, ctx, params);
        case 'vendor_pic_delete':
            return vendorPicDelete(knex, ctx, params);
        case 'vendor_dokumen_insert':
            return vendorDokumenInsert(knex, ctx, params);
        case 'vendor_dokumen_update':
            return vendorDokumenUpdate(knex, ctx, params);
        case 'vendor_dokumen_delete':
            return vendorDokumenDelete(knex, ctx, params);
        case 'vendor_pengurus_insert':
            return vendorPengurusInsert(knex, ctx, params);
        case 'vendor_pengurus_update':
            return vendorPengurusUpdate(knex, ctx, params);
        case 'vendor_pengurus_delete':
            return vendorPengurusDelete(knex, ctx, params);
        case 'vendor_bank_insert':
            return vendorBankInsert(knex, ctx, params);
        case 'vendor_bank_update':
            return vendorBankUpdate(knex, ctx, params);
        case 'vendor_bank_delete':
            return vendorBankDelete(knex, ctx, params);
        case 'vendor_pengalaman_insert':
            return vendorPengalamanInsert(knex, ctx, params);
        case 'vendor_pengalaman_update':
            return vendorPengalamanUpdate(knex, ctx, params);
        case 'vendor_pengalaman_delete':
            return vendorPengalamanDelete(knex, ctx, params);
        case 'vendor_file_upload':
            return vendorFileUpload(knex, ctx, params);
        case 'vendor_kbli_picklist':
            return vendorKbliPicklist(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
