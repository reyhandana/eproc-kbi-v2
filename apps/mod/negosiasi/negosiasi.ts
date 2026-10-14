import type { Knex } from 'knex';
import {
    dataList,
    negoBaAjukan,
    negoBaUpload,
    negoDetail,
    negoGet,
    negoList,
    negoSimpan,
} from '../_shared/eprocNegosiasiService.js';
import type { TahapCtx } from '../_shared/eprocTahapContext.js';

/** Handler modul negosiasi: daftar tahap per paket + negosiasi per penyedia/ronde, berita acara (unggah, ajukan). Khusus panitia. */
export async function handle(
    knex: Knex,
    ctx: TahapCtx,
    option: string,
    action: string,
    params: Record<string, unknown> = {},
): Promise<unknown> {
    const key = `${option}_${action}`;
    // RBAC wajib di setiap action; layanan menolak aktor penyedia.
    await ctx.authorize(ctx.moduleId, key);

    switch (key) {
        case 'data_list':
            return dataList();
        case 'negosiasi_list':
            return negoList(knex, ctx, params);
        case 'negosiasi_get':
            return negoGet(knex, ctx, params);
        case 'negosiasi_detail':
            return negoDetail(knex, ctx, params);
        case 'negosiasi_simpan':
            return negoSimpan(knex, ctx, params);
        case 'negosiasi_ba_upload':
            return negoBaUpload(knex, ctx, params);
        case 'negosiasi_ba_ajukan':
            return negoBaAjukan(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
