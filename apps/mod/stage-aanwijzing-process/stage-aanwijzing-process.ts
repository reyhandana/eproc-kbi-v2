import type { Knex } from 'knex';
import { jawab, tanyaInsert } from '../_shared/eprocAanwijzingService.js';
import { dataList, prosesGet } from './process-service.js';

/** Context dispatcher modul. */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Handler ruang kerja E-Aanwijzing. */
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
            return dataList();
        case 'proses_get':
            return prosesGet(knex, ctx, params);
        case 'aanwijzing_tanya_insert':
            return tanyaInsert(knex, ctx, params);
        case 'aanwijzing_jawab':
            return jawab(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
