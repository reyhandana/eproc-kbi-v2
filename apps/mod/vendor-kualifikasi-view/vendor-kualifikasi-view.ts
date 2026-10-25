import type { Knex } from 'knex';
import { penyediaProfil, type Ctx } from '../_shared/eprocVendorService.js';

/** Handler pratinjau satu berkas kualifikasi (own-data). */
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
            return { ok: true };
        case 'kualifikasi_get':
            return penyediaProfil(knex, ctx);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

export default { handle };
