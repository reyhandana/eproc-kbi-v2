import type { Knex } from 'knex';
import { katalogItemBrowse, type KatalogCtx } from '../_shared/eprocKatalogService.js';
import { listUserJabatanForRequest } from '../_shared/eprocRequestWorkContext.js';

/** Konteks dispatcher dengan otorisasi wajib. */
type Ctx = KatalogCtx & {
    moduleId: string;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Handler browse marketplace e-katalog. */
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
        case 'item_browse':
            return katalogItemBrowse(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

export default { handle };
