import type { Knex } from 'knex';
import {
    dataList,
    lampiranDelete,
    lampiranUpload,
    pengumumanGet,
    pengumumanSimpan,
    pengumumanTarik,
    pengumumanTerbitkan,
} from './pengumuman-edit-service.js';
import type { TahapCtx } from '../_shared/eprocTahapContext.js';

/** Handler form Pengumuman: baca konteks, simpan draf, terbitkan, tarik, lampiran. */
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
        case 'pengumuman_get':
            return pengumumanGet(knex, ctx, params);
        case 'pengumuman_save':
            return pengumumanSimpan(knex, ctx, params);
        case 'pengumuman_terbit':
            return pengumumanTerbitkan(knex, ctx, params);
        case 'pengumuman_tarik':
            return pengumumanTarik(knex, ctx, params);
        case 'pengumuman_lampiran_upload':
            return lampiranUpload(knex, ctx, params);
        case 'pengumuman_lampiran_delete':
            return lampiranDelete(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
