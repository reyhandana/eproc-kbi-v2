import type { Knex } from 'knex';
import {
    dokumenVerifikasi,
    hargaKoreksi,
    periksaGet,
    periksaSet,
    rincianSet,
    submissionBuka,
    tahapGet,
    tahapList,
    type PnwCtx,
} from '../_shared/eprocPenawaranService.js';

/** Handler modul Pemasukan SPH — dispatch tipis ke layanan bersama di `_shared`. */
export async function handle(
    knex: Knex,
    ctx: PnwCtx,
    option: string,
    action: string,
    params: Record<string, unknown> = {},
): Promise<unknown> {
    const key = `${option}_${action}`;
    await ctx.authorize(ctx.moduleId, key);
    switch (key) {
        case 'data_list':
            return { ok: true };
        case 'tahap_list':
            return tahapList(knex, ctx, params);
        case 'tahap_get':
            return tahapGet(knex, ctx, params);
        case 'submission_buka':
            return submissionBuka(knex, ctx, params);
        case 'periksa_get':
            return periksaGet(knex, ctx, params);
        case 'dokumen_verifikasi':
            return dokumenVerifikasi(knex, ctx, params);
        case 'rincian_set':
            return rincianSet(knex, ctx, params);
        case 'harga_koreksi':
            return hargaKoreksi(knex, ctx, params);
        case 'periksa_set':
            return periksaSet(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
