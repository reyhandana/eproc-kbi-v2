import type { Knex } from 'knex';
import {
    berkasDelete,
    berkasUpload,
    presensiSet,
    presensiVerifikasi,
    sesiGet,
    sesiList,
    sesiUpsert,
    skorSet,
    type BcCtx,
} from '../_shared/eprocBeautyContestService.js';

/** Handler modul Beauty Contest — dispatch tipis ke layanan bersama di `_shared`. */
export async function handle(
    knex: Knex,
    ctx: BcCtx,
    option: string,
    action: string,
    params: Record<string, unknown> = {},
): Promise<unknown> {
    const key = `${option}_${action}`;
    // Bukti presensi diunggah penyedia (hak presensi); berkas sesi oleh panitia.
    const gate = key === 'berkas_upload' && String(params.untuk ?? '') === 'bukti' ? 'presensi_set' : key;
    await ctx.authorize(ctx.moduleId, gate);
    switch (key) {
        case 'data_list':
            return { ok: true };
        case 'sesi_list':
            return sesiList(knex, ctx, params);
        case 'sesi_get':
            return sesiGet(knex, ctx, params);
        case 'sesi_upsert':
            return sesiUpsert(knex, ctx, params);
        case 'presensi_set':
            return presensiSet(knex, ctx, params);
        case 'presensi_verifikasi':
            return presensiVerifikasi(knex, ctx, params);
        case 'skor_set':
            return skorSet(knex, ctx, params);
        case 'berkas_upload':
            return berkasUpload(knex, ctx, params);
        case 'berkas_delete':
            return berkasDelete(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
