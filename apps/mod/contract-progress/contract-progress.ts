import type { Knex } from 'knex';
import {
    dataList,
    milestoneList,
    milestoneReorderWeights,
    milestoneUpsert,
    progressList,
    progressSubmit,
    progressVerify,
    type ProgressCtx,
} from '../_shared/eprocContractProgressService.js';

/** Context dispatcher modul. */
type Ctx = ProgressCtx & {
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Handler tipis modul monitoring progres. */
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
        case 'milestone_list':
            return milestoneList(knex, ctx, params);
        case 'milestone_upsert':
            return milestoneUpsert(knex, ctx, params);
        case 'milestone_reorder_weights':
            return milestoneReorderWeights(knex, ctx, params);
        case 'progress_submit':
            return progressSubmit(knex, ctx, params);
        case 'progress_verify':
            return progressVerify(knex, ctx, params);
        case 'progress_list':
            return progressList(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
