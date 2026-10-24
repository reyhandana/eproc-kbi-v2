import type { Knex } from 'knex';
import {
    contractActivate,
    contractGet,
    contractPicPicklist,
    contractUnitPicklist,
    contractUpdateMeta,
    dataList,
    type Ctx,
} from '../_shared/eprocContractService.js';

/** Handler tipis form setup kontrak — otorisasi di modul ini, logika di service bersama. */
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
            return dataList(knex, ctx);
        case 'contract_get':
            return contractGet(knex, ctx, params);
        case 'contract_activate':
            return contractActivate(knex, ctx, params);
        case 'contract_update_meta':
            return contractUpdateMeta(knex, ctx, params);
        case 'contract_unit_picklist':
            return contractUnitPicklist(knex, ctx, params);
        case 'contract_pic_picklist':
            return contractPicPicklist(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
