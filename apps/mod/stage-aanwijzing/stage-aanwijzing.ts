import type { Knex } from 'knex';
import { aanwijzingList, dataList } from '../_shared/eprocAanwijzingService.js';
import type { TahapCtx } from '../_shared/eprocTahapContext.js';

/** Handler modul aanwijzing: daftar aanwijzing per paket (operasi lain di kertas kerja & ruang E-Aanwijzing). */
export async function handle(
    knex: Knex,
    ctx: TahapCtx,
    option: string,
    action: string,
    params: Record<string, unknown> = {},
): Promise<unknown> {
    const key = `${option}_${action}`;
    // RBAC wajib di setiap action; own-data penyedia ditegakkan di layanan (vendor_id dari vendor_user).
    await ctx.authorize(ctx.moduleId, key);

    switch (key) {
        case 'data_list':
            return dataList();
        case 'aanwijzing_list':
            return aanwijzingList(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
