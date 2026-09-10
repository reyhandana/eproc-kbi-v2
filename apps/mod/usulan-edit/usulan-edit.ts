import type { Knex } from 'knex';
import {
    dataList,
    usulanDokumenDelete,
    usulanDokumenInsert,
    usulanDokumenList,
    usulanGet,
    usulanInsert,
    usulanJenisKontrakPicklist,
    usulanJenisPengadaanPicklist,
    usulanMetodePicklist,
    usulanOrganisasiPicklist,
    usulanRencanaItemPicklist,
    usulanSubmit,
    usulanTimSync,
    usulanUpdate,
    usulanVendorAdd,
    usulanVendorPicklist,
    usulanVendorRemove,
} from '../_shared/eprocUsulanService.js';

/** Context dispatcher modul (subset yang dipakai). */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Handler form buat/ubah usulan (wizard). */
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
        case 'usulan_get':
            return usulanGet(knex, ctx, params);
        case 'usulan_insert':
            return usulanInsert(knex, ctx, params);
        case 'usulan_update':
            return usulanUpdate(knex, ctx, params);
        case 'usulan_submit':
            return usulanSubmit(knex, ctx, params);
        case 'usulan_tim_sync':
            return usulanTimSync(knex, ctx, params);
        case 'usulan_vendor_add':
            return usulanVendorAdd(knex, ctx, params);
        case 'usulan_vendor_remove':
            return usulanVendorRemove(knex, ctx, params);
        case 'usulan_dokumen_list':
            return usulanDokumenList(knex, ctx, params);
        case 'usulan_dokumen_insert':
            return usulanDokumenInsert(knex, ctx, params);
        case 'usulan_dokumen_delete':
            return usulanDokumenDelete(knex, ctx, params);
        case 'usulan_metode_picklist':
            return usulanMetodePicklist(knex, ctx, params);
        case 'usulan_vendor_picklist':
            return usulanVendorPicklist(knex, ctx, params);
        case 'usulan_rencana_item_picklist':
            return usulanRencanaItemPicklist(knex, ctx, params);
        case 'usulan_jenis_pengadaan_picklist':
            return usulanJenisPengadaanPicklist(knex, ctx, params);
        case 'usulan_jenis_kontrak_picklist':
            return usulanJenisKontrakPicklist(knex, ctx, params);
        case 'usulan_organisasi_picklist':
            return usulanOrganisasiPicklist(knex, ctx);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
