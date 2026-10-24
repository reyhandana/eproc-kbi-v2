/**
 * Handler modul dashboard-procurement — agregat read-only + pending approval.
 */

import type { Knex } from 'knex';
import { resolveTenantId, type EprocCtx } from '../_shared/eprocTenant.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import {
    loadPendingApproval,
    loadProcurement,
    loadTenderList,
    loadTenderOptions,
    loadTenderSummary,
} from './dashboardService.js';
import { DASH_PROC_MSG } from './helpers.js';

/** Context dispatcher modul. */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** tenant_id sesi. */
function tenantOf(ctx: Ctx): string {
    try {
        return resolveTenantId(ctx as unknown as EprocCtx);
    } catch {
        throw errValidate(DASH_PROC_MSG.TENANT);
    }
}

/** Antrian pending approval. */
async function dashPendingApproval(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    return loadPendingApproval(knex, tenantOf(ctx), ctx.userId, params);
}

/** Modul Node dashboard-procurement. */
const dashboardProcurementModule = {
    /** Otorisasi lalu dispatch option/action. */
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        const key = `${option}.${action}`;
        const p = params ?? {};

        try {
            switch (key) {
                case 'data.list':
                    return loadTenderOptions(knex, tenantOf(ctx), p);
                case 'stats.summary':
                    return loadTenderSummary(knex, tenantOf(ctx), ctx.userId, p);
                case 'dash.procurement':
                    return loadProcurement(knex, tenantOf(ctx), ctx.userId, p);
                case 'list.monitoring':
                    return loadTenderList(knex, tenantOf(ctx), ctx.userId, p);
                case 'dash.pending_approval':
                    return dashPendingApproval(knex, ctx, p);
                default:
                    throw new Error(`ERR_ACTION_404: ${actionId}`);
            }
        } catch (caught) {
            const error = caught as Error & { code?: string };
            if (error.code === 'ERR_VALIDATE_422') {
                throw errValidate(error.message);
            }
            throw caught;
        }
    },
};

export default dashboardProcurementModule;
