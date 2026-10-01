import type { Knex } from 'knex';
import {
    paketEvaluasiPicklist,
    paketGetForEdit,
    paketInsertFromProcReq,
    paketJenisKontrakPicklist,
    paketJenisPengadaanPicklist,
    paketKbliPicklist,
    paketMetodePicklist,
    paketOrganisasiPicklist,
    paketPersyaratanDefault,
    paketProcReqPicklist,
    paketTahapDefault,
    paketUpdateDraft,
    paketUserPicklist,
    paketVendorPicklist,
    type Ctx,
} from '../_shared/eprocPaketService.js';

/** Handler form bentuk/ubah paket pengadaan (satu tab penuh). */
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
        case 'paket_get':
            return paketGetForEdit(knex, ctx, params);
        case 'paket_insert':
            return paketInsertFromProcReq(knex, ctx, params);
        case 'paket_update':
            return paketUpdateDraft(knex, ctx, params);
        case 'paket_proc_req_picklist':
            return paketProcReqPicklist(knex, ctx, params);
        case 'paket_metode_picklist':
            return paketMetodePicklist(knex, ctx, params);
        case 'paket_evaluasi_metode_picklist':
            return paketEvaluasiPicklist(knex, ctx);
        case 'paket_jenis_pengadaan_picklist':
            return paketJenisPengadaanPicklist(knex, ctx, params);
        case 'paket_jenis_kontrak_picklist':
            return paketJenisKontrakPicklist(knex, ctx, params);
        case 'paket_kbli_picklist':
            return paketKbliPicklist(knex, ctx, params);
        case 'paket_vendor_picklist':
            return paketVendorPicklist(knex, ctx, params);
        case 'paket_user_picklist':
            return paketUserPicklist(knex, ctx, params);
        case 'paket_organisasi_picklist':
            return paketOrganisasiPicklist(knex, ctx);
        case 'paket_tahap_default':
            return paketTahapDefault(knex, ctx, params);
        case 'paket_persyaratan_default':
            return paketPersyaratanDefault(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
