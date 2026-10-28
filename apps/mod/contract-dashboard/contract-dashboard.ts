/**
 * Handler modul contract-dashboard — KPI portofolio, baca saja.
 */

import type { Knex } from 'knex';
import {
    dashboardInstansiPicklist,
    dashboardTenantOf,
} from '../_shared/eprocDashboardInstansi.js';
import { getContractDashboardSummary } from '../_shared/eprocContractDashboardService.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Context dispatcher modul. */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Modul Node contract-dashboard. */
const contractDashboardModule = {
    /** Otorisasi lalu kembalikan ringkasan KPI. */
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        const key = `${option}.${action}`;
        const payload = params ?? {};
        if (key === 'picklist.user_instansi') {
            return dashboardInstansiPicklist(knex, ctx.userId);
        }
        if (key !== 'data.list' && key !== 'stats.summary') {
            throw new Error(`ERR_ACTION_404: ${actionId}`);
        }
        try {
            await dashboardTenantOf(knex, ctx.userId, payload);
            return await getContractDashboardSummary(knex, ctx, payload);
        } catch (caught) {
            const error = caught as Error & { code?: string };
            if (error.code === 'ERR_VALIDATE_422') {
                throw errValidate(error.message);
            }
            throw caught;
        }
    },
};

export default contractDashboardModule;
