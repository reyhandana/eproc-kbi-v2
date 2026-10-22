import type { Knex } from 'knex';
import {
    dataList,
    sanggahAjukan,
    sanggahCatat,
    sanggahDetail,
    sanggahDokumenDelete,
    sanggahDokumenUpload,
    sanggahGet,
    sanggahList,
    sanggahPutuskan,
} from '../_shared/eprocSanggahService.js';
import type { TahapCtx } from '../_shared/eprocTahapContext.js';

/** Handler modul masa-sanggah: daftar masa sanggah per paket + pencatatan/pengajuan, dokumen, dan keputusan sanggah (panitia & penyedia). */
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
        case 'masa_sanggah_list':
            return sanggahList(knex, ctx, params);
        case 'masa_sanggah_get':
            return sanggahGet(knex, ctx, params);
        case 'masa_sanggah_detail':
            return sanggahDetail(knex, ctx, params);
        case 'masa_sanggah_catat':
            return sanggahCatat(knex, ctx, params);
        case 'masa_sanggah_ajukan':
            return sanggahAjukan(knex, ctx, params);
        case 'masa_sanggah_dokumen_upload':
            return sanggahDokumenUpload(knex, ctx, params);
        case 'masa_sanggah_dokumen_delete':
            return sanggahDokumenDelete(knex, ctx, params);
        case 'masa_sanggah_putuskan':
            return sanggahPutuskan(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
