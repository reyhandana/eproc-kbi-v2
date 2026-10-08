import { errRbac, errValidate } from '../../_shared/fwUserFacingErrors.js';
import type { DispatchCtx } from './common.js';
import type { StageContext, StageModule } from './types.js';

/** Fungsi layanan tahap: (knex, ctx dispatcher, params). */
export type StageFn = (knex: StageContext['knex'], ctx: DispatchCtx, params: Record<string, unknown>) => Promise<unknown>;

/** Definisi satu operasi tulis: fungsi layanan + grup opsional (default = actorGroups). */
export type OpDef = { run: StageFn; groups?: string[] };

/** Spesifikasi op/view satu tahap. */
export type OpSpec = {
    ops: Record<string, OpDef>;
    views: Record<string, StageFn>;
};

/**
 * Bungkus StageModule dengan routing `op` (submit) dan `view` (summary).
 * Aturan close/open modul dasar dipertahankan; tanpa `op`/`view` perilaku lama berlaku.
 */
export function withOps(base: StageModule, spec: OpSpec): StageModule {
    const ops: Record<string, { groups?: string[] }> = {};
    for (const [name, def] of Object.entries(spec.ops)) {
        ops[name] = { groups: def.groups };
    }
    return {
        ...base,
        ops,
        views: Object.keys(spec.views),

        /** Submit: jalankan `params.op` bila ada (cek grup), selain itu perilaku dasar. */
        async onSubmit(ctx: StageContext, payload: unknown): Promise<unknown> {
            const name = String(ctx.params.op ?? '').trim();
            if (name === '') {
                return base.onSubmit(ctx, payload);
            }
            const def = spec.ops[name];
            if (!def) {
                throw errValidate('Aksi tidak dikenal untuk tahap ini.');
            }
            const allowed = def.groups ?? base.actorGroups;
            if (!ctx.currentUser.groups.some((g) => allowed.includes(g))) {
                throw errRbac('Anda tidak berhak melakukan aksi ini pada tahap ini.');
            }
            return def.run(ctx.knex, ctx.dctx, { ...ctx.params, paket_tahap_id: ctx.paketTahapId });
        },

        /** Summary: jalankan `view` bila ada, selain itu ringkasan dasar. */
        async getSummary(ctx: StageContext, query?: Record<string, unknown>): Promise<unknown> {
            const name = String(query?.view ?? ctx.params.view ?? '').trim();
            if (name === '') {
                return base.getSummary(ctx, query);
            }
            const fn = spec.views[name];
            if (!fn) {
                throw errValidate('Tampilan tidak dikenal untuk tahap ini.');
            }
            return fn(ctx.knex, ctx.dctx, { ...ctx.params, paket_tahap_id: ctx.paketTahapId });
        },
    };
}
