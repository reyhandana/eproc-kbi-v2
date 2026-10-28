import type { Knex } from 'knex';
import {
    katalogKontrakCancel,
    katalogKontrakComplete,
    katalogKontrakDokumenDelete,
    katalogKontrakDokumenUpload,
    katalogKontrakGet,
    type KatalogCtx,
} from '../_shared/eprocKatalogService.js';
import { listUserJabatanForRequest } from '../_shared/eprocRequestWorkContext.js';
import { listResponse } from '../_shared/fwModuleHelpers.js';

/** Konteks dispatcher dengan otorisasi wajib. */
type Ctx = KatalogCtx & {
    moduleId: string;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Handler detail + status kontrak katalog. */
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
            return listResponse([], 0, 1, 25);
        case 'kontrak_get':
            return katalogKontrakGet(knex, ctx, params, {});
        case 'kontrak_complete':
            return katalogKontrakComplete(knex, ctx, params);
        case 'kontrak_cancel':
            return katalogKontrakCancel(knex, ctx, params);
        case 'kontrak_dokumen_upload':
            return katalogKontrakDokumenUpload(knex, ctx, params, {});
        case 'kontrak_dokumen_delete':
            return katalogKontrakDokumenDelete(knex, ctx, params, {});
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

export default { handle };
