import type { Knex } from 'knex';
import {
    katalogPenawaranGet,
    katalogPenawaranListVendor,
    katalogPenawaranVendorRespond,
    type KatalogCtx,
} from '../_shared/eprocKatalogService.js';

/** Konteks dispatcher dengan otorisasi wajib. */
type Ctx = KatalogCtx & {
    moduleId: string;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Handler inbox RFQ penyedia. */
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
        case 'penawaran_list':
            return katalogPenawaranListVendor(knex, ctx, params);
        case 'penawaran_get':
            return katalogPenawaranGet(knex, ctx, params, { vendorOnly: true });
        case 'penawaran_respond':
            return katalogPenawaranVendorRespond(knex, ctx, params, 'tawar');
        case 'penawaran_reject':
            return katalogPenawaranVendorRespond(knex, ctx, params, 'tolak');
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

export default { handle };
