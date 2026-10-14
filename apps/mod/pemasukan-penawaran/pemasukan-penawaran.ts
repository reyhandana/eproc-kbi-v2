import type { Knex } from 'knex';
import {
    dataList,
    dokumenVerifikasi,
    hargaKoreksi,
    penawaranDokumenUpload,
    penawaranRincianImport,
    penawaranRincianTemplate,
    penawaranSubmit,
    periksaGet,
    periksaSet,
    rincianSet,
    submissionBuka,
    tahapGet,
    tahapList,
} from '../_shared/eprocPenawaranService.js';
import type { TahapCtx } from '../_shared/eprocTahapContext.js';

/** Handler modul pemasukan-penawaran: daftar tahap SPH per paket + buka penawaran, pemeriksaan (panitia) dan pengiriman penawaran (penyedia). */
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
        case 'penawaran_list':
            return tahapList(knex, ctx, params);
        case 'penawaran_get':
            return tahapGet(knex, ctx, params);
        case 'penawaran_submission_buka':
            return submissionBuka(knex, ctx, params);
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
