import type { Knex } from 'knex';
import {
    beritaArsip,
    beritaGet,
    beritaMeta,
    beritaTerbitkan,
    type BeritaCtx,
} from '../_shared/eprocBeritaService.js';

/** Konteks dispatcher dengan otorisasi wajib. */
type Ctx = BeritaCtx & {
    moduleId: string;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Handler halaman baca berita. */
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
        case 'berita_terbitkan':
            return beritaTerbitkan(knex, ctx, params);
        case 'berita_arsip':
            return beritaArsip(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

export default { handle };
