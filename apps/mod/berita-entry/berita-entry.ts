import type { Knex } from 'knex';
import {
    beritaGet,
    beritaInsert,
    beritaMeta,
    beritaPicklist,
    beritaSampulUpload,
    beritaUpdate,
    type BeritaCtx,
} from '../_shared/eprocBeritaService.js';

/** Konteks dispatcher dengan otorisasi wajib. */
type Ctx = BeritaCtx & {
    moduleId: string;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Handler form tulis berita. */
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
            return beritaMeta();
        case 'berita_get':
            return beritaGet(knex, ctx, params);
        case 'berita_insert':
            return beritaInsert(knex, ctx, params);
        case 'berita_update':
            return beritaUpdate(knex, ctx, params);
        case 'berita_sampul_upload':
            return beritaSampulUpload(knex, ctx, params);
        case 'picklist_form':
            return beritaPicklist(knex, ctx);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

export default { handle };
