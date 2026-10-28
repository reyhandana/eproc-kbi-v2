import type { Knex } from 'knex';
import {
    dataList,
    requestDokumenDelete,
    requestDokumenInsert,
    requestDokumenList,
    requestFileUpload,
    requestGet,
    requestInsert,
    requestNomorPreview,
    requestJenisPengadaanPicklist,
    requestList,
    requestMetodePicklist,
    requestPlanItemPicklist,
    requestDelete,
    requestSubmit,
    requestTimSync,
    requestUpdate,
    requestVendorAdd,
    requestVendorPicklist,
    requestVendorRemove,
    userJabatanList,
} from '../_shared/eprocRequestService.js';

/** Context dispatcher modul (subset yang dipakai). */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Handler modul daftar request (mutasi tetap tersedia untuk kompatibilitas API). */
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
            return userJabatanList(knex, ctx, params);
        case 'request_list':
            return requestList(knex, ctx, params);
        case 'request_get':
            return requestGet(knex, ctx, params);
        case 'request_insert':
            return requestInsert(knex, ctx, params);
        case 'request_nomor_preview':
            return requestNomorPreview(knex, ctx, params);
        case 'request_update':
            return requestUpdate(knex, ctx, params);
        case 'request_delete':
            return requestDelete(knex, ctx, params);
        case 'request_submit':
            return requestSubmit(knex, ctx, params);
        case 'request_tim_sync':
            return requestTimSync(knex, ctx, params);
        case 'request_vendor_add':
            return requestVendorAdd(knex, ctx, params);
        case 'request_vendor_remove':
            return requestVendorRemove(knex, ctx, params);
        case 'request_dokumen_list':
            return requestDokumenList(knex, ctx, params);
        case 'request_dokumen_insert':
            return requestDokumenInsert(knex, ctx, params);
        case 'request_dokumen_delete':
            return requestDokumenDelete(knex, ctx, params);
        case 'request_file_upload':
            return requestFileUpload(knex, ctx, params);
        case 'request_metode_picklist':
            return requestMetodePicklist(knex, ctx, params);
        case 'request_vendor_picklist':
            return requestVendorPicklist(knex, ctx, params);
        case 'request_plan_item_picklist':
            return requestPlanItemPicklist(knex, ctx, params);
        case 'request_jenis_pengadaan_picklist':
            return requestJenisPengadaanPicklist(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
