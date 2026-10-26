import type { Knex } from 'knex';
import {
    katalogItemDokumenDelete,
    katalogItemDokumenUpload,
    katalogItemGet,
    katalogItemInsert,
    katalogItemUpdate,
    type KatalogCtx,
} from '../_shared/eprocKatalogService.js';
import { listResponse } from '../_shared/fwModuleHelpers.js';

/** Konteks dispatcher dengan otorisasi wajib. */
type Ctx = KatalogCtx & {
    moduleId: string;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Handler form tambah/ubah item katalog penyedia. */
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
        case 'item_insert':
            return katalogItemInsert(knex, ctx, params);
        case 'item_update':
            return katalogItemUpdate(knex, ctx, params);
        case 'item_dokumen_upload':
            return katalogItemDokumenUpload(knex, ctx, params);
        case 'item_dokumen_delete':
            return katalogItemDokumenDelete(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

export default { handle };
