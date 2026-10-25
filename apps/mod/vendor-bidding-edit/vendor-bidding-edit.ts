import type { Knex } from 'knex';
import {
    dataList,
    penawaranDokumenUpload,
    penawaranRincianImport,
    penawaranRincianTemplate,
    penawaranSubmit,
    tahapGet,
} from '../_shared/eprocPenawaranService.js';
import type { TahapCtx } from '../_shared/eprocTahapContext.js';

/** Handler form kirim/revisi penawaran vendor — tab dari paket-pekerjaan / kertas kerja vendor. */
export async function handle(
    knex: Knex,
    ctx: TahapCtx,
    option: string,
    action: string,
    params: Record<string, unknown> = {},
): Promise<unknown> {
    const key = `${option}_${action}`;
    await ctx.authorize(ctx.moduleId, key);

    switch (key) {
        case 'data_list':
            return dataList();
        case 'penawaran_get':
            return tahapGet(knex, ctx, params);
        case 'penawaran_submit':
            return penawaranSubmit(knex, ctx, params);
        case 'penawaran_dokumen_upload':
            return penawaranDokumenUpload(knex, ctx, params);
        case 'penawaran_rincian_import':
            return penawaranRincianImport(knex, ctx, params);
        case 'penawaran_rincian_template':
            return penawaranRincianTemplate(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
