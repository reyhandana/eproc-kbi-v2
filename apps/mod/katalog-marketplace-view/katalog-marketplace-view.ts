import type { Knex } from 'knex';
import { dashboardInstansiPicklist } from '../_shared/eprocDashboardInstansi.js';
import {
    katalogItemGet,
    katalogKontrakBeliLangsung,
    katalogPenawaranCreate,
    type KatalogCtx,
} from '../_shared/eprocKatalogService.js';
import { listResponse } from '../_shared/fwModuleHelpers.js';

/** Konteks dispatcher dengan otorisasi wajib. */
type Ctx = KatalogCtx & {
    moduleId: string;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Handler detail marketplace + beli langsung + buat RFQ. */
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
            return listResponse([], 0, 1, 25);
        case 'item_get':
            return katalogItemGet(knex, ctx, params, { publishedOnly: true, actorInstansi: true });
        case 'kontrak_beli_langsung':
            return katalogKontrakBeliLangsung(knex, ctx, params);
        case 'penawaran_create':
            return katalogPenawaranCreate(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

export default { handle };
