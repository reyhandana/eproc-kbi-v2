import type { Knex } from 'knex';
import {
    katalogKontrakDokumenDelete,
    katalogKontrakDokumenUpload,
    katalogKontrakGet,
    katalogKontrakListVendor,
    type KatalogCtx,
} from '../_shared/eprocKatalogService.js';

/** Konteks dispatcher dengan otorisasi wajib. */
type Ctx = KatalogCtx & {
    moduleId: string;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Handler daftar kontrak katalog milik penyedia. */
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
        case 'kontrak_list':
            return katalogKontrakListVendor(knex, ctx, params);
        case 'kontrak_get':
            return katalogKontrakGet(knex, ctx, params, { vendorOnly: true });
        case 'kontrak_dokumen_upload':
            return katalogKontrakDokumenUpload(knex, ctx, params, { vendorOnly: true });
        case 'kontrak_dokumen_delete':
            return katalogKontrakDokumenDelete(knex, ctx, params, { vendorOnly: true });
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

export default { handle };
