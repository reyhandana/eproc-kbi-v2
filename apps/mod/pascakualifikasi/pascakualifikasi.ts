import type { Knex } from 'knex';
import {
    dataList,
    dokumenDelete,
    dokumenUpload,
    keputusanSet,
    kualifikasiGet,
    kualifikasiList,
    kualifikasiUpsert,
    nilaiSet,
} from '../_shared/eprocKualifikasiService.js';
import type { TahapCtx } from '../_shared/eprocTahapContext.js';

/** Kode tahap yang dilayani modul ini. */
const KODE = 'pascakualifikasi' as const;

/** Handler modul pascakualifikasi: daftar per paket + pengaturan, penilaian, keputusan lolos/gugur, dokumen (panitia & penyedia). */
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
        case `${KODE}_list`:
            return kualifikasiList(knex, ctx, params, KODE);
        case `${KODE}_get`:
            return kualifikasiGet(knex, ctx, params, KODE);
        case `${KODE}_upsert`:
            return kualifikasiUpsert(knex, ctx, params, KODE);
        case `${KODE}_nilai_set`:
            return nilaiSet(knex, ctx, params, KODE);
        case `${KODE}_keputusan_set`:
            return keputusanSet(knex, ctx, params, KODE);
        case `${KODE}_dokumen_upload`:
            return dokumenUpload(knex, ctx, params, KODE);
        case `${KODE}_dokumen_delete`:
            return dokumenDelete(knex, ctx, params, KODE);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
