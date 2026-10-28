import type { Knex } from 'knex';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import { getDeveloperHomeSummary } from './home-developerService.js';

/** Context dispatcher modul beranda pengembang. */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Definisi dispatcher beranda pengembang. */
const homeDeveloperModule = {
    /** Otorisasi lalu muat ringkasan KPI sistem (tanpa tenant pengadaan). */
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);

        const key = `${option}.${action}`;
        const payload = params ?? {};
        if (key !== 'data.list' && key !== 'stats.summary') {
            throw new Error(`ERR_ACTION_404: ${actionId}`);
        }

        try {
            return await getDeveloperHomeSummary(knex, { userId: ctx.userId }, payload);
        } catch (caught) {
            const error = caught as Error & { code?: string };
            if (error.code === 'ERR_VALIDATE_422' || String(error.message || '').includes('dummy')) {
                throw errValidate(error.message);
            }
            throw caught;
        }
    },
};

export default homeDeveloperModule;
