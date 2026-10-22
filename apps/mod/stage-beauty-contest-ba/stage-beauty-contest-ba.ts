import type { Knex } from 'knex';
import type { TahapCtx } from '../_shared/eprocTahapContext.js';
import { baGet, baSimpan } from './ba-service.js';

/** Handler penyusunan berita acara beauty contest. */
export async function handle(
    knex: Knex,
    ctx: TahapCtx,
    option: string,
    action: string,
    params: Record<string, unknown> = {},
): Promise<unknown> {
    const key = `${option}_${action}`;
    await ctx.authorize(ctx.moduleId, key);

    switch (key) {
        case 'data_list':
            return [];
        case 'ba_get':
            return baGet(knex, ctx, params);
        case 'ba_simpan':
            return baSimpan(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
