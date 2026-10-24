import type { Knex } from 'knex';
import {
    bastDecide,
    bastGet,
    bastList,
    bastSubmit,
    bastHandoffInventory,
    findingList,
    findingUpsert,
    handoverInspect,
    handoverList,
    handoverSubmit,
    type BastActorCtx,
} from '../_shared/eprocBastService.js';

/** Context dispatcher modul. */
type Ctx = BastActorCtx & {
    moduleId: string;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Handler modul Berita Acara Serah Terima. */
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
        case 'bast_list': {
            /** Panel daftar: kosong = BAST; handover / finding = pemeriksaan. */
            const daftar = String(params.daftar ?? '').trim();
            if (daftar === 'handover') {
                return handoverList(knex, ctx, params);
            }
            if (daftar === 'finding') {
                return findingList(knex, ctx, params);
            }
            return bastList(knex, ctx, params);
        }
        case 'bast_get':
            return bastGet(knex, ctx, params);
        case 'bast_submit':
            return bastSubmit(knex, ctx, params);
        case 'bast_approve':
            return bastDecide(knex, ctx, { ...params, decision: 'approve' });
        case 'bast_reject':
            return bastDecide(knex, ctx, { ...params, decision: 'reject' });
        case 'bast_handoff_inventory':
            return bastHandoffInventory(knex, ctx, params);
        case 'handover_submit':
            return handoverSubmit(knex, ctx, params);
        case 'handover_inspect':
            return handoverInspect(knex, ctx, params);
        case 'finding_upsert':
            return findingUpsert(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
