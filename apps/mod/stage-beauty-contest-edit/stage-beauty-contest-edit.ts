import type { Knex } from 'knex';
import { berkasDelete, berkasUpload, dataList, setupGet, sesiUpsert } from '../_shared/eprocBeautyContestService.js';
import type { TahapCtx } from '../_shared/eprocTahapContext.js';

/** Handler form setup sesi Beauty Contest per penyedia (tambah/ubah jadwal + bahan). */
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
            return setupGet(knex, ctx, params);
        case 'beauty_contest_save':
            return sesiUpsert(knex, ctx, params);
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
