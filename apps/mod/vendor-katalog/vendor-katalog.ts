import type { Knex } from 'knex';
import {
    katalogItemArchive,
    katalogItemListVendor,
    katalogItemSubmit,
    type KatalogCtx,
} from '../_shared/eprocKatalogService.js';

/** Konteks dispatcher dengan otorisasi wajib. */
type Ctx = KatalogCtx & {
    moduleId: string;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Handler daftar katalog milik penyedia. */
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
            return katalogItemListVendor(knex, ctx, params);
        case 'item_submit':
            return katalogItemSubmit(knex, ctx, params);
        case 'item_archive':
            return katalogItemArchive(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

export default { handle };
