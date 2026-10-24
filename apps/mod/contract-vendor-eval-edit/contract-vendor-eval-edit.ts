import type { Knex } from 'knex';
import {
    criterionList,
    dataList,
    reviewGet,
    reviewUpsert,
    type VendorEvalCtx,
} from '../_shared/eprocContractVendorEvalService.js';

/** Context dispatcher modul form skor. */
type Ctx = VendorEvalCtx & {
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Handler tipis form skor berbobot — otorisasi di modul ini, logika di service bersama. */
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
        case 'criterion_list':
            return criterionList(knex, ctx);
        case 'review_get':
            return reviewGet(knex, ctx, params);
        case 'review_upsert':
            return reviewUpsert(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
