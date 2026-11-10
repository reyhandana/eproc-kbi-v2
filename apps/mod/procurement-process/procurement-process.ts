import type { Knex } from 'knex';
import { listUserJabatanForRequest } from '../_shared/eprocRequestWorkContext.js';
import type { EprocCtx } from '../_shared/eprocTenant.js';
import { aanwijzingBatal, sesiTandaiSelesai } from '../_shared/eprocAanwijzingService.js';
import { sesiBatal as beautyContestBatal } from '../_shared/eprocBeautyContestService.js';
import { aanwijzingRingkas } from './stages/aanwijzing.js';
import { beautyContestRingkas } from './stages/beauty_contest.js';
import { pengumumanPendaftarDokumen, pengumumanRingkas } from './stages/pengumuman.js';
import { penawaranBuka, penawaranRingkas, penawaranSimpan } from './stages/penawaran_harga.js';
import {
    dataList,
    prosesGet,
    tahapBuka,
    tahapKatalog,
    tahapKembali,
    tahapRingkas,
    tahapSisip,
    tahapSkip,
    tahapTutup,
    tahapUnskip,
} from './process-service.js';

/** Context dispatcher modul. */
type Ctx = {
    moduleId: string;
    userId: string;
    user: EprocCtx['user'];
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Handler kertas kerja pengadaan. */
export async function handle(
    knex: Knex,
    ctx: Ctx,
    option: string,
    action: string,
    params: Record<string, unknown> = {},
): Promise<unknown> {
    const key = `${option}_${action}`;
    await ctx.authorize(ctx.moduleId, key);

    switch (key) {
        case 'user_jabatan_list':
            return listUserJabatanForRequest(knex, { userId: ctx.userId }, params);
        case 'data_list':
            return dataList();
        case 'proses_get':
            return prosesGet(knex, ctx, params);
        case 'pengumuman_ringkas':
            return pengumumanRingkas(knex, ctx, params);
        case 'pengumuman_pendaftar_dokumen':
            return pengumumanPendaftarDokumen(knex, ctx, params);
        case 'aanwijzing_ringkas':
            return aanwijzingRingkas(knex, ctx, params);
        case 'aanwijzing_batal':
            return aanwijzingBatal(knex, ctx, params);
        case 'aanwijzing_tandai_selesai':
            return sesiTandaiSelesai(knex, ctx, params);
        case 'beauty_contest_ringkas':
            return beautyContestRingkas(knex, ctx, params);
        case 'beauty_contest_batal':
            return beautyContestBatal(knex, ctx, params);
        case 'penawaran_ringkas':
            return penawaranRingkas(knex, ctx, params);
        case 'penawaran_simpan':
            return penawaranSimpan(knex, ctx, params);
        case 'penawaran_buka':
            return penawaranBuka(knex, ctx, params);
        case 'tahap_ringkas':
            return tahapRingkas(knex, ctx, params);
        case 'tahap_buka':
            return tahapBuka(knex, ctx, params);
        case 'tahap_tutup':
            return tahapTutup(knex, ctx, params);
        case 'tahap_skip':
            return tahapSkip(knex, ctx, params);
        case 'tahap_unskip':
            return tahapUnskip(knex, ctx, params);
        case 'tahap_kembali':
            return tahapKembali(knex, ctx, params);
        case 'tahap_sisip':
            return tahapSisip(knex, ctx, params);
        case 'tahap_katalog':
            return tahapKatalog(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
