import type { Knex } from 'knex';
import { dashboardInstansiPicklist } from '../_shared/eprocDashboardInstansi.js';
import { katalogItemBrowse, type KatalogCtx } from '../_shared/eprocKatalogService.js';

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
        case 'picklist_user_instansi':
            return dashboardInstansiPicklist(knex, ctx.userId);
        case 'data_list':
        case 'item_browse':
            return katalogItemBrowse(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

export default { handle };
