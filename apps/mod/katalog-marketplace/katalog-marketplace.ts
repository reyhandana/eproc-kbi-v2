import type { Knex } from 'knex';
import { listResponse } from '../_shared/fwModuleHelpers.js';

/** Konteks dispatcher dengan otorisasi wajib. */
type Ctx = {
    moduleId: string;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/**
 * Stub handler e-katalog — hanya data_list kosong sampai gelombang UI/DDL.
 */
export async function handle(
    knex: Knex,
    ctx: Ctx,
    option: string,
    action: string,
    _params: Record<string, unknown> = {},
): Promise<unknown> {
    const key = `${option}_${action}`;
    await ctx.authorize(ctx.moduleId, key);
    if (key === 'data_list') {
        return listResponse([], 0, 1, 25);
    }
    throw new Error(`ERR_ACTION_404: ${key}`);
}

export default { handle };
