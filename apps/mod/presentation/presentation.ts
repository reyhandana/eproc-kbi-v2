import type { Knex } from 'knex';
import { ACTORS, DOMAIN_FLOWS, MODULES } from './content.js';

/** Konteks dispatcher untuk modul penjelasan. */
type Ctx = {
    moduleId: string;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

const presentationModule = {
    /**
     * Membuka halaman penjelasan.
     * Isi diagram ada di klien; respons hanya memastikan izin baca.
     */
    async handle(_knex: Knex, ctx: Ctx, option: string, action: string) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        if (option === 'data' && action === 'list') {
            return {
                module_count: MODULES.length,
                actor_count: ACTORS.length,
                flow_count: 1 + DOMAIN_FLOWS.length,
            };
        }
        throw new Error(`ERR_ACTION_404: ${actionId}`);
    },
};

export default presentationModule;
