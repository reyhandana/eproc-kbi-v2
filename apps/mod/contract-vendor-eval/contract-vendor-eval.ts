import type { Knex } from 'knex';
import {
    criterionList,
    dataList,
    reviewApprove,
    reviewFinalize,
    reviewList,
    reviewSubmit,
    reviewUpsert,
    vendorScoreSummary,
    type VendorEvalCtx,
} from '../_shared/eprocContractVendorEvalService.js';

/** Context dispatcher modul. */
type Ctx = VendorEvalCtx & {
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Handler tipis penilaian kinerja penyedia. */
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
        case 'review_list':
            return reviewList(knex, ctx, params);
        case 'review_upsert':
            return reviewUpsert(knex, ctx, params);
        case 'review_submit':
            return reviewSubmit(knex, ctx, params);
        case 'review_approve':
            return reviewApprove(knex, ctx, params);
        case 'review_finalize':
            return reviewFinalize(knex, ctx, params);
        case 'vendor_score_summary':
            return vendorScoreSummary(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
