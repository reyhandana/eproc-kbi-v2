import type { Knex } from 'knex';
import {
    dataList,
    dokumenVerifikasi,
    hargaKoreksi,
    periksaGet,
    periksaSet,
    rincianSet,
} from '../_shared/eprocPenawaranService.js';
import type { TahapCtx } from '../_shared/eprocTahapContext.js';

/** Handler form pemeriksaan Bidding (panitia) — tab dari stage-bidding / kertas kerja. */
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
        case 'penawaran_periksa_get':
            return periksaGet(knex, ctx, params);
        case 'penawaran_dokumen_verifikasi':
            return dokumenVerifikasi(knex, ctx, params);
        case 'penawaran_rincian_set':
            return rincianSet(knex, ctx, params);
        case 'penawaran_harga_koreksi':
            return hargaKoreksi(knex, ctx, params);
        case 'penawaran_periksa_set':
            return periksaSet(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
