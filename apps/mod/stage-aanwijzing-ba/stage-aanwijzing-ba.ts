import type { Knex } from 'knex';
import type { EprocCtx } from '../_shared/eprocTenant.js';
import { baGet, baSimpan } from './ba-service.js';

/** Context dispatcher modul. */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Handler penyusunan berita acara aanwijzing. */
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
            return [];
        case 'ba_get':
            return baGet(knex, ctx as EprocCtx, params);
        case 'ba_simpan':
            return baSimpan(knex, ctx as EprocCtx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
