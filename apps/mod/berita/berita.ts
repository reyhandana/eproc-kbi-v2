import type { Knex } from 'knex';
import {
    beritaDelete,
    beritaList,
    kategoriDelete,
    kategoriList,
    kategoriSave,
    type BeritaCtx,
} from '../_shared/eprocBeritaService.js';

/** Konteks dispatcher dengan otorisasi wajib. */
type Ctx = BeritaCtx & {
    moduleId: string;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Handler daftar berita dan kategori. */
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
            return beritaList(knex, ctx, params);
        case 'berita_delete':
            return beritaDelete(knex, ctx, params);
        case 'kategori_list':
            return kategoriList(knex, ctx);
        case 'kategori_save':
            return kategoriSave(knex, ctx, params);
        case 'kategori_delete':
            return kategoriDelete(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

export default { handle };
