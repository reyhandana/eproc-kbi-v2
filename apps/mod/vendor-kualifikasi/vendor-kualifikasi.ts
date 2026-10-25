import type { Knex } from 'knex';
import { dataList, penyediaProfil, type Ctx } from '../_shared/eprocVendorService.js';

/** Handler daftar dokumen kualifikasi milik penyedia yang login. */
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
        case 'kualifikasi_get':
            return penyediaProfil(knex, ctx);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

export default { handle };
