import type { Knex } from 'knex';

type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
    verifyPassword: (plain: string) => Promise<boolean>;
    hashPassword: (plain: string) => Promise<string>;
};

/**
 * Modul UI: dokumentasi teknis via iframe (PrimeVue AutoComplete) — lihat doc-teknis.vue.
 * Action minimal untuk RBAC / health.
 */
async function dataList(_knex: Knex): Promise<Record<string, unknown>> {
    return {
        ok: true,
    };
}

const docTeknisModule = {
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, _params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);

        const key = `${option}.${action}`;
        switch (key) {
            case 'data.list':
                return dataList(knex);
            default:
                throw new Error(`ERR_ACTION_404: ${actionId}`);
        }
    },
};

export default docTeknisModule;
