import type { Knex } from 'knex';
import {
    katalogItemArchive,
    katalogItemGet,
    katalogItemSubmit,
    type KatalogCtx,
} from '../_shared/eprocKatalogService.js';
import { listResponse } from '../_shared/fwModuleHelpers.js';

/** Konteks dispatcher dengan otorisasi wajib. */
type Ctx = KatalogCtx & {
    moduleId: string;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Handler detail item katalog milik penyedia. */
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
            return listResponse([], 0, 1, 25);
        case 'item_get':
            return katalogItemGet(knex, ctx, params, { ownVendor: true });
        case 'item_submit':
            return katalogItemSubmit(knex, ctx, params);
        case 'item_archive':
            return katalogItemArchive(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

export default { handle };
