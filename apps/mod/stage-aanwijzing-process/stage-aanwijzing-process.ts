import type { Knex } from 'knex';
import type { EprocCtx } from '../_shared/eprocTenant.js';
import { dataList, jawabDiRuang, pesanKirim, presencePing, prosesGet, sesiBuka, sesiTandaiSelesai, sesiTutup, tanyaDiRuang } from './process-service.js';

/** Context dispatcher modul. */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Handler ruang kerja E-Aanwijzing. */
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
        case 'data_list':
            return dataList();
        case 'proses_get':
            return prosesGet(knex, ctx as EprocCtx, params);
        case 'aanwijzing_tanya_insert':
            return tanyaDiRuang(knex, ctx as EprocCtx, params);
        case 'aanwijzing_jawab':
            return jawabDiRuang(knex, ctx as EprocCtx, params);
        case 'presence_ping':
            return presencePing(knex, ctx as EprocCtx, params);
        case 'pesan_kirim':
            return pesanKirim(knex, ctx as EprocCtx, params);
        case 'sesi_buka':
            return sesiBuka(knex, ctx as EprocCtx, params);
        case 'sesi_tutup':
            return sesiTutup(knex, ctx as EprocCtx, params);
        case 'sesi_tandai_selesai':
            return sesiTandaiSelesai(knex, ctx as EprocCtx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
