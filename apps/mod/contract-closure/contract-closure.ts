import type { Knex } from 'knex';
import { handleContractClosure } from '../_shared/eprocContractClosureService.js';

/** Context dispatcher modul (subset yang dipakai). */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Handler tipis: otorisasi dan aksi penutupan ada di service bersama. */
export async function handle(
    knex: Knex,
    ctx: Ctx,
    option: string,
    action: string,
    params: Record<string, unknown> = {},
): Promise<unknown> {
    return handleContractClosure(knex, ctx, option, action, params);
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
