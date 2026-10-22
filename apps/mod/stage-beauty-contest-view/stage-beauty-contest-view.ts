import type { Knex } from 'knex';
import type { TahapCtx } from '../_shared/eprocTahapContext.js';
import { viewGet } from './view-service.js';

/** Handler detail sesi beauty contest (hanya baca). */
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
        case 'beauty_contest_get':
            return viewGet(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
