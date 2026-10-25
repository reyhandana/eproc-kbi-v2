import type { Knex } from 'knex';
import type { Ctx as TahapCtx } from '../_shared/eprocPaketPekerjaan/common.js';
import { tahapAct, tahapGet, tahapList } from '../_shared/eprocPaketPekerjaan/tahap-service.js';
import type { Ctx } from './process-vendor-service.js';
import { dataList, prosesGet } from './process-vendor-service.js';

/** Handler kertas kerja pengadaan sisi penyedia. */
export async function handle(
    knex: Knex,
    ctx: Ctx,
    option: string,
    action: string,
    params: Record<string, unknown> = {},
): Promise<unknown> {
    const key = `${option}_${action}`;
    // tahap.get/act: gerbang dispatcher sudah dicek; hak per kode tahap dicek di tahap-service.
    if (!(option === 'tahap' && (action === 'get' || action === 'act'))) {
        await ctx.authorize(ctx.moduleId, key);
    }

    switch (key) {
        case 'data_list':
            return dataList();
        case 'proses_get':
            return prosesGet(knex, ctx, params);
        case 'tahap_list':
            return tahapList(knex, ctx as TahapCtx, params);
        case 'tahap_get':
            return tahapGet(knex, ctx as TahapCtx, params);
        case 'tahap_act':
            return tahapAct(knex, ctx as TahapCtx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
