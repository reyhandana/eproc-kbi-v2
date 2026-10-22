import type { Knex } from 'knex';
import {
    dataList,
    procReqAvailableItems,
    procReqGet,
    procReqItemPicklist,
    procReqDokumenDelete,
    procReqDokumenInsert,
    procReqFileUpload,
    procReqInsert,
    procReqJenisKontrakPicklist,
    procReqJenisPengadaanPicklist,
    procReqKbliPicklist,
    procReqMetodePicklist,
    procReqOrganisasiPicklist,
    procReqPersyaratanDefault,
    procReqPlanItemPicklist,
    procReqRequestItems,
    procReqRequestPicklist,
    procReqTahapDefault,
    procReqUpdate,
    procReqUserPicklist,
    procReqVendorPicklist,
    type Ctx,
} from '../_shared/eprocProcReqService.js';
import { insertMdItem } from '../_shared/eprocMdItemService.js';

/** Handler form buat/ubah Procurement Request (tab penuh). */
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
        case 'proc_req_get':
            return procReqGet(knex, ctx, params);
        case 'proc_req_insert':
            return procReqInsert(knex, ctx, params);
        case 'proc_req_update':
            return procReqUpdate(knex, ctx, params);
        case 'proc_req_request_picklist':
            return procReqRequestPicklist(knex, ctx, params);
        case 'proc_req_request_items':
            return procReqRequestItems(knex, ctx, params);
        case 'proc_req_available_items':
            return procReqAvailableItems(knex, ctx, params);
        case 'proc_req_plan_item_picklist':
            return procReqPlanItemPicklist(knex, ctx, params);
        case 'proc_req_metode_picklist':
            return procReqMetodePicklist(knex, ctx, params);
        case 'proc_req_jenis_pengadaan_picklist':
            return procReqJenisPengadaanPicklist(knex, ctx, params);
        case 'proc_req_jenis_kontrak_picklist':
            return procReqJenisKontrakPicklist(knex, ctx, params);
        case 'proc_req_kbli_picklist':
            return procReqKbliPicklist(knex, ctx, params);
        case 'proc_req_vendor_picklist':
            return procReqVendorPicklist(knex, ctx, params);
        case 'proc_req_user_picklist':
            return procReqUserPicklist(knex, ctx, params);
        case 'proc_req_organisasi_picklist':
            return procReqOrganisasiPicklist(knex, ctx);
        case 'proc_req_tahap_default':
            return procReqTahapDefault(knex, ctx, params);
        case 'proc_req_persyaratan_default':
            return procReqPersyaratanDefault(knex, ctx, params);
        case 'proc_req_file_upload':
            return procReqFileUpload(knex, ctx, params);
        case 'proc_req_dokumen_insert':
            return procReqDokumenInsert(knex, ctx, params);
        case 'proc_req_dokumen_delete':
            return procReqDokumenDelete(knex, ctx, params);
        case 'data_item_insert':
            return insertMdItem(knex, ctx, params);
        case 'data_item_picklist':
            return procReqItemPicklist(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
