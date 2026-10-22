import type { Knex } from 'knex';
import {
    berkasDelete,
    berkasUpload,
    dataList,
    presensiSet,
    presensiVerifikasi,
    sesiGet,
    sesiTransisi,
    skorSet,
} from '../_shared/eprocBeautyContestService.js';
import type { TahapCtx } from '../_shared/eprocTahapContext.js';

/** Handler ruang kerja satu sesi Beauty Contest (mulai/selesai, kehadiran, penilaian, berkas). */
export async function handle(
    knex: Knex,
    ctx: TahapCtx,
    option: string,
    action: string,
    params: Record<string, unknown> = {},
): Promise<unknown> {
    const key = `${option}_${action}`;
    // RBAC wajib di setiap action.
    await ctx.authorize(ctx.moduleId, key);

    switch (key) {
        case 'data_list':
            return dataList();
        case 'beauty_contest_get':
            return sesiGet(knex, ctx, params);
        case 'beauty_contest_mulai':
            return sesiTransisi(knex, ctx, params, 'mulai');
        case 'beauty_contest_selesai':
            return sesiTransisi(knex, ctx, params, 'selesai');
        case 'beauty_contest_presensi_set':
            return presensiSet(knex, ctx, params);
        case 'beauty_contest_presensi_verifikasi':
            return presensiVerifikasi(knex, ctx, params);
        case 'beauty_contest_skor_set':
            return skorSet(knex, ctx, params);
        case 'beauty_contest_berkas_upload':
            return berkasUpload(knex, ctx, { ...params, jenis: params.jenis ?? 'lampiran' });
        case 'beauty_contest_berkas_delete':
            return berkasDelete(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
