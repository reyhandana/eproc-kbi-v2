import type { Knex } from 'knex';
import {
    aanwijzingBatal,
    aanwijzingGet,
    aanwijzingList,
    aanwijzingUpsert,
    berkasDelete,
    berkasUpload,
    dataList,
    finalisasiSet,
    jawab,
    presensiSet,
    presensiVerifikasi,
    tanyaInsert,
} from '../_shared/eprocAanwijzingService.js';
import type { TahapCtx } from '../_shared/eprocTahapContext.js';

/** Handler modul aanwijzing: daftar per paket + jadwal, kehadiran, forum, finalisasi, berkas (panitia & penyedia). */
export async function handle(
    knex: Knex,
    ctx: TahapCtx,
    option: string,
    action: string,
    params: Record<string, unknown> = {},
): Promise<unknown> {
    const key = `${option}_${action}`;
    // RBAC wajib di setiap action; own-data penyedia ditegakkan di layanan (vendor_id dari vendor_user).
    await ctx.authorize(ctx.moduleId, key);

    switch (key) {
        case 'data_list':
            return dataList();
        case 'aanwijzing_list':
            return aanwijzingList(knex, ctx, params);
        case 'aanwijzing_get':
            return aanwijzingGet(knex, ctx, params);
        case 'aanwijzing_upsert':
            return aanwijzingUpsert(knex, ctx, params);
        case 'aanwijzing_batal':
            return aanwijzingBatal(knex, ctx, params);
        case 'aanwijzing_presensi_set':
            return presensiSet(knex, ctx, params);
        case 'aanwijzing_presensi_verifikasi':
            return presensiVerifikasi(knex, ctx, params);
        case 'aanwijzing_tanya_insert':
            return tanyaInsert(knex, ctx, params);
        case 'aanwijzing_jawab':
            return jawab(knex, ctx, params);
        case 'aanwijzing_finalisasi_set':
            return finalisasiSet(knex, ctx, params);
        case 'aanwijzing_berkas_upload':
            return berkasUpload(knex, ctx, params);
        case 'aanwijzing_berkas_delete':
            return berkasDelete(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
