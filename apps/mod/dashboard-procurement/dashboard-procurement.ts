/**
 * Handler modul dashboard-procurement — agregat read-only + pending approval.
 */

import type { Knex } from 'knex';
import { resolveTenantId, type EprocCtx } from '../_shared/eprocTenant.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import {
    loadExecutive,
    loadPendingApproval,
    loadProcurement,
    loadUser,
    loadVendor,
} from './dashboardService.js';
import {
    DASH_PROC_MSG,
    isVendorGroupUser,
    resolveOwnVendorId,
} from './helpers.js';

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

/** Meta persona yang bisa diminta UI (hak dicek per action). */
async function dataList(_knex: Knex, _ctx: Ctx) {
    return {
        module_id: 'dashboard-procurement',
        personas: ['procurement', 'vendor', 'user', 'executive', 'pending_approval'],
        note: 'Muat panel lewat action dash_* sesuai RBAC.',
    };
}

/** KPI procurement. */
async function dashProcurement(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    return loadProcurement(knex, tenantOf(ctx), ctx.userId, params);
}

/** KPI vendor — own-data wajib untuk group vendor. */
async function dashVendor(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const ownData = await isVendorGroupUser(knex, ctx.userId);
    let vendorId: string | null = null;
    if (ownData) {
        vendorId = await resolveOwnVendorId(knex, ctx.userId);
        if (!vendorId) {
            throw errValidate(DASH_PROC_MSG.VENDOR_OWN);
        }
    } else {
        const requested = params.vendor_id ? String(params.vendor_id) : '';
        vendorId = requested || (await resolveOwnVendorId(knex, ctx.userId));
    }
    return loadVendor(knex, tenantId, vendorId, params);
}

/** KPI user/PIC. */
async function dashUser(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    return loadUser(knex, tenantOf(ctx), ctx.userId, params);
}

/** KPI executive. */
async function dashExecutive(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    return loadExecutive(knex, tenantOf(ctx), params);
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
                    return dataList(knex, ctx);
                case 'dash.procurement':
                    return dashProcurement(knex, ctx, p);
                case 'dash.vendor':
                    return dashVendor(knex, ctx, p);
                case 'dash.user':
                    return dashUser(knex, ctx, p);
                case 'dash.executive':
                    return dashExecutive(knex, ctx, p);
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
