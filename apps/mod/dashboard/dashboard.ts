import type { Knex } from 'knex';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import { getDashboardSummary } from './dashboardService.js';

type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
    verifyPassword: (plain: string) => Promise<boolean>;
    hashPassword: (plain: string) => Promise<string>;
};

/** Definisi dispatcher dashboard halaman awal aplikasi. */
const dashboardModule = {
    /** Otorisasi action lalu muat payload dashboard dari sumber yang dipilih. */
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);

        const key = `${option}.${action}`;
        if (key === 'data.list') {
            try {
                return await getDashboardSummary(knex, ctx.userId, params ?? {});
            } catch (caught) {
                const error = caught as Error & { code?: string };
                if (error.code === 'ERR_VALIDATE_422') {
                    throw errValidate(error.message);
                }
                throw caught;
            }
        }

        throw new Error(`ERR_ACTION_404: ${actionId}`);
    },
};

export default dashboardModule;
// verify auto-deploy Tue Sep 29 12:12:12 UTC 2026
