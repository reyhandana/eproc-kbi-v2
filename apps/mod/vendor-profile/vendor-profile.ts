import type { Knex } from 'knex';
import { dataList, penyediaProfil, vendorSubmit, vendorTiketCreate, type Ctx } from '../_shared/eprocVendorService.js';

/** Handler profil perusahaan penyedia — hanya data milik akun yang login. */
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
        case 'profil_get':
            return penyediaProfil(knex, ctx);
        case 'profil_submit':
            return vendorSubmit(knex, ctx, params);
        case 'profil_tiket_create':
            return vendorTiketCreate(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
