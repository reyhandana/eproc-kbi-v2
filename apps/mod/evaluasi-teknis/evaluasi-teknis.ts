import type { Knex } from 'knex';
import {
    dataList,
    penilaianBuka,
    penilaianFinal,
    penilaianGet,
    penilaianList,
    penilaianSimpan,
} from '../_shared/eprocEvaluasiTeknisService.js';
import type { TahapCtx } from '../_shared/eprocTahapContext.js';

/** Handler modul evaluasi-teknis: daftar tahap per paket + matriks penilaian teknis (simpan draf, finalisasi, buka kembali). Khusus panitia. */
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
        case 'evaluasi_teknis_list':
            return penilaianList(knex, ctx, params);
        case 'evaluasi_teknis_get':
            return penilaianGet(knex, ctx, params);
        case 'evaluasi_teknis_simpan':
            return penilaianSimpan(knex, ctx, params);
        case 'evaluasi_teknis_final':
            return penilaianFinal(knex, ctx, params);
        case 'evaluasi_teknis_buka':
            return penilaianBuka(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
