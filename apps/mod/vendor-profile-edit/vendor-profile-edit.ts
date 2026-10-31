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
    vendorSubmit,
    vendorUpdate,
    withVendorEditPolicy,
    type Ctx,
} from '../_shared/eprocVendorService.js';

/** Mode simpan: action penyedia vs action tim pengadaan. */
type SaveMode = 'workflow' | 'langsung';

/** Salin payload dan kunci mode di server (bukan dari klien). */
function withSaveMode(params: Record<string, unknown>, mode: SaveMode): Record<string, unknown> {
    const next = { ...params };
    delete next.save_mode;
    next.save_mode = mode;
    return next;
}

/** Handler form vendor-profile-edit. */
export async function handle(
    knex: Knex,
    ctx: Ctx,
    option: string,
    action: string,
    params: Record<string, unknown> = {},
): Promise<unknown> {
    const key = `${option}_${action}`;
    await ctx.authorize(ctx.moduleId, key);

    const workflow = (area: Parameters<typeof withVendorEditPolicy>[2], fn: () => Promise<unknown>) =>
        withVendorEditPolicy(knex, ctx, area, withSaveMode(params, 'workflow'), fn);
    const pWorkflow = withSaveMode(params, 'workflow');
    const pLangsung = withSaveMode(params, 'langsung');

    switch (key) {
        case 'data_list':
            return dataList(knex, ctx);
        case 'vendor_get':
            return vendorGet(knex, ctx, params);
        case 'vendor_kbli_picklist':
            return vendorKbliPicklist(knex, ctx, params);

        case 'vendor_insert':
            return vendorInsert(knex, ctx, pWorkflow);
        case 'vendor_update':
            return vendorUpdate(knex, ctx, pWorkflow);
        case 'vendor_alamat_save':
            return workflow('alamat', () => vendorAlamatSave(knex, ctx, pWorkflow));
        case 'vendor_pic_insert':
            return workflow('pic', () => vendorPicInsert(knex, ctx, pWorkflow));
        case 'vendor_pic_update':
            return workflow('pic', () => vendorPicUpdate(knex, ctx, pWorkflow));
        case 'vendor_pic_delete':
            return workflow('pic', () => vendorPicDelete(knex, ctx, pWorkflow));
        case 'vendor_dokumen_insert':
            return workflow('dokumen', () => vendorDokumenInsert(knex, ctx, pWorkflow));
        case 'vendor_dokumen_update':
            return workflow('dokumen', () => vendorDokumenUpdate(knex, ctx, pWorkflow));
        case 'vendor_dokumen_delete':
            return workflow('dokumen', () => vendorDokumenDelete(knex, ctx, pWorkflow));
        case 'vendor_pengurus_insert':
            return workflow('pengurus', () => vendorPengurusInsert(knex, ctx, pWorkflow));
        case 'vendor_pengurus_update':
            return workflow('pengurus', () => vendorPengurusUpdate(knex, ctx, pWorkflow));
        case 'vendor_pengurus_delete':
            return workflow('pengurus', () => vendorPengurusDelete(knex, ctx, pWorkflow));
        case 'vendor_bank_insert':
            return workflow('bank', () => vendorBankInsert(knex, ctx, pWorkflow));
        case 'vendor_bank_update':
            return workflow('bank', () => vendorBankUpdate(knex, ctx, pWorkflow));
        case 'vendor_bank_delete':
            return workflow('bank', () => vendorBankDelete(knex, ctx, pWorkflow));
        case 'vendor_pengalaman_insert':
            return workflow('pengalaman', () => vendorPengalamanInsert(knex, ctx, pWorkflow));
        case 'vendor_pengalaman_update':
            return workflow('pengalaman', () => vendorPengalamanUpdate(knex, ctx, pWorkflow));
        case 'vendor_pengalaman_delete':
            return workflow('pengalaman', () => vendorPengalamanDelete(knex, ctx, pWorkflow));
        case 'vendor_file_upload':
            return workflow('file', () => vendorFileUpload(knex, ctx, pWorkflow));
        case 'vendor_submit':
            return vendorSubmit(knex, ctx, params);

        case 'staff_insert':
            return vendorInsert(knex, ctx, pLangsung);
        case 'staff_update':
            return vendorUpdate(knex, ctx, pLangsung);
        case 'staff_alamat_save':
            return vendorAlamatSave(knex, ctx, pLangsung);
        case 'staff_pic_insert':
            return vendorPicInsert(knex, ctx, pLangsung);
        case 'staff_pic_update':
            return vendorPicUpdate(knex, ctx, pLangsung);
        case 'staff_pic_delete':
            return vendorPicDelete(knex, ctx, pLangsung);
        case 'staff_dokumen_insert':
            return vendorDokumenInsert(knex, ctx, pLangsung);
        case 'staff_dokumen_update':
            return vendorDokumenUpdate(knex, ctx, pLangsung);
        case 'staff_dokumen_delete':
            return vendorDokumenDelete(knex, ctx, pLangsung);
        case 'staff_pengurus_insert':
            return vendorPengurusInsert(knex, ctx, pLangsung);
        case 'staff_pengurus_update':
            return vendorPengurusUpdate(knex, ctx, pLangsung);
        case 'staff_pengurus_delete':
            return vendorPengurusDelete(knex, ctx, pLangsung);
        case 'staff_bank_insert':
            return vendorBankInsert(knex, ctx, pLangsung);
        case 'staff_bank_update':
            return vendorBankUpdate(knex, ctx, pLangsung);
        case 'staff_bank_delete':
            return vendorBankDelete(knex, ctx, pLangsung);
        case 'staff_pengalaman_insert':
            return vendorPengalamanInsert(knex, ctx, pLangsung);
        case 'staff_pengalaman_update':
            return vendorPengalamanUpdate(knex, ctx, pLangsung);
        case 'staff_pengalaman_delete':
            return vendorPengalamanDelete(knex, ctx, pLangsung);
        case 'staff_file_upload':
            return vendorFileUpload(knex, ctx, pLangsung);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
