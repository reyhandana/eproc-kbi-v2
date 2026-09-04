import type { Knex } from 'knex';

type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
    verifyPassword: (plain: string) => Promise<boolean>;
    hashPassword: (plain: string) => Promise<string>;
};

function dataList(params: Record<string, unknown>) {
    const limit = Math.max(Number(params.limit ?? params.rows ?? 20) || 1, 1);
    return {
        result: [],
        total: 0,
        page: 1,
        limit,
        pages: 0,
    };
}

const devSampleMainModule = {
    async handle(_knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        if (`${option}.${action}` === 'data.list') {
            return dataList(params);
        }
        throw new Error(`ERR_ACTION_404: ${actionId}`);
    },
};

export default devSampleMainModule;
