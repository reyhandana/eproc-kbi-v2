import type { Knex } from 'knex';
import {
    katalogPenawaranCancel,
    katalogPenawaranGet,
    katalogPenawaranListBuyer,
    type KatalogCtx,
} from '../_shared/eprocKatalogService.js';
import { listUserJabatanForRequest } from '../_shared/eprocRequestWorkContext.js';

/** Konteks dispatcher dengan otorisasi wajib. */
type Ctx = KatalogCtx & {
    moduleId: string;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Handler daftar RFQ e-katalog (pembeli). */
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
        case 'penawaran_list':
            return katalogPenawaranListBuyer(knex, ctx, params);
        case 'penawaran_get':
            return katalogPenawaranGet(knex, ctx, params, {});
        case 'penawaran_cancel':
            return katalogPenawaranCancel(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

export default { handle };
