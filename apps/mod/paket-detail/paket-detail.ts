import type { Knex } from 'knex';
import { prosesGet, publishPaket, tahapGet } from '../_shared/eprocPaketProsesService.js';
import { handleStage } from '../_shared/eprocPaketStageService.js';

/** Context dispatcher modul (subset yang dipakai). */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Handler modul Detail Paket — ringkasan proses per tahap + aksi tahap (stage engine bersama di `_shared`). */
export async function handle(
    knex: Knex,
    ctx: Ctx,
    option: string,
    action: string,
    params: Record<string, unknown> = {},
): Promise<unknown> {
    const key = `${option}.${action}`;
    switch (key) {
        case 'data.list':
            await ctx.authorize(ctx.moduleId, 'data_list');
            return { ok: true };
        case 'proses.get':
            await ctx.authorize(ctx.moduleId, 'proses_get');
            return prosesGet(knex, ctx, params);
        case 'tahap.get':
            await ctx.authorize(ctx.moduleId, 'tahap_get');
            return tahapGet(knex, ctx, params);
        case 'paket.publish':
            await ctx.authorize(ctx.moduleId, 'paket_publish');
            return publishPaket(knex, ctx, params);
        // Aksi tahap: otorisasi granular stage_{kode}_{aksi} dilakukan di handleStage.
        case 'stage.open':
            return handleStage(knex, ctx, 'open', params);
        case 'stage.close':
            return handleStage(knex, ctx, 'close', params);
        case 'stage.submit':
            return handleStage(knex, ctx, 'submit', params);
        case 'stage.summary':
            return handleStage(knex, ctx, 'summary', params);
        default:
            throw new Error(`ERR_ACTION_404: ${option}_${action}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
