import type { Knex } from 'knex';
import {
    katalogItemGet,
    katalogItemListReview,
    katalogItemReviewDecide,
    type KatalogCtx,
} from '../_shared/eprocKatalogService.js';

/** Konteks dispatcher dengan otorisasi wajib. */
type Ctx = KatalogCtx & {
    moduleId: string;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Handler antrian review item katalog. */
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
        case 'item_list':
            return katalogItemListReview(knex, ctx, params);
        case 'item_get':
            return katalogItemGet(knex, ctx, params, {});
        case 'item_approve':
            return katalogItemReviewDecide(knex, ctx, params, 'approve');
        case 'item_reject':
            return katalogItemReviewDecide(knex, ctx, params, 'reject');
        case 'item_return':
            return katalogItemReviewDecide(knex, ctx, params, 'return');
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

export default { handle };
