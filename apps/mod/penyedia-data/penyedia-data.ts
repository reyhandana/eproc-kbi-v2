import type { Knex } from 'knex';
import { dataList, penyediaProfil, vendorSubmit, vendorTiketCreate, type Ctx } from '../_shared/eprocVendorService.js';

/** Handler modul Data Penyedia — hanya data milik akun penyedia yang login (own-data dipaksa di layanan). */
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
        case 'penyedia_get':
            return penyediaProfil(knex, ctx);
        case 'penyedia_submit':
            return vendorSubmit(knex, ctx, params);
        case 'penyedia_tiket_create':
            return vendorTiketCreate(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
