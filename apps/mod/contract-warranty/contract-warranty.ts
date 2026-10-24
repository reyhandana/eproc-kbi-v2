import type { Knex } from 'knex';
import {
    claimResolve,
    claimSubmit,
    dataList,
    retentionRelease,
    warrantyList,
    warrantyUpsert,
    type WarrantyCtx,
} from '../_shared/eprocContractWarrantyService.js';

/** Context dispatcher modul. */
type Ctx = WarrantyCtx & {
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Handler tipis modul garansi, klaim, dan retensi. */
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
        case 'warranty_list':
            return warrantyList(knex, ctx, params);
        case 'warranty_upsert':
            return warrantyUpsert(knex, ctx, params);
        case 'claim_submit':
            return claimSubmit(knex, ctx, params);
        case 'claim_resolve':
            return claimResolve(knex, ctx, params);
        case 'retention_release':
            return retentionRelease(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
