import type { Knex } from 'knex';
import { dataList, requestDelete, requestDokumenList, requestGet, requestSubmit } from '../_shared/eprocRequestService.js';

/** Context dispatcher modul (subset yang dipakai). */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Handler profil baca request (submit tetap di sini agar pemohon bisa ajukan dari detail). */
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
            return dataList(knex, ctx);
        case 'request_get':
            return requestGet(knex, ctx, params);
        case 'request_delete':
            return requestDelete(knex, ctx, params);
        case 'request_submit':
            return requestSubmit(knex, ctx, params);
        case 'request_dokumen_list':
            return requestDokumenList(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
