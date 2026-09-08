import type { Knex } from 'knex';
import { dataList, usulanDokumenList, usulanGet, usulanSubmit } from '../_shared/eprocUsulanService.js';

/** Context dispatcher modul (subset yang dipakai). */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Handler profil baca usulan (submit tetap di sini agar pemohon bisa ajukan dari detail). */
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
        case 'usulan_get':
            return usulanGet(knex, ctx, params);
        case 'usulan_submit':
            return usulanSubmit(knex, ctx, params);
        case 'usulan_dokumen_list':
            return usulanDokumenList(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
