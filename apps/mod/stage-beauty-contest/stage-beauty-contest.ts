import type { Knex } from 'knex';
import {
    berkasDelete,
    berkasUpload,
    dataList,
    presensiSet,
    presensiVerifikasi,
    sesiGet,
    sesiList,
    sesiUpsert,
    skorSet,
} from '../_shared/eprocBeautyContestService.js';
import type { TahapCtx } from '../_shared/eprocTahapContext.js';

/** Handler modul beauty-contest: daftar sesi per paket + jadwal, kehadiran, penilaian, berita acara (panitia & penyedia). */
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
        case 'beauty_contest_list':
            return sesiList(knex, ctx, params);
        case 'beauty_contest_get':
            return sesiGet(knex, ctx, params);
        case 'beauty_contest_upsert':
            return sesiUpsert(knex, ctx, params);
        case 'beauty_contest_presensi_set':
            return presensiSet(knex, ctx, params);
        case 'beauty_contest_presensi_verifikasi':
            return presensiVerifikasi(knex, ctx, params);
        case 'beauty_contest_skor_set':
            return skorSet(knex, ctx, params);
        case 'beauty_contest_berkas_upload':
            return berkasUpload(knex, ctx, params);
        case 'beauty_contest_berkas_delete':
            return berkasDelete(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
