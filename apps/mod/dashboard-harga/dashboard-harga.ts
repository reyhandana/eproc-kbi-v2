/** Handler RBAC dashboard harga. */

import type { Knex } from 'knex';
import {
    dashboardInstansiPicklist,
    dashboardTenantOf,
} from '../_shared/eprocDashboardInstansi.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import {
    getHargaCompare,
    getHargaDetail,
    getHargaOptions,
    getHargaSummary,
} from './dashboardHargaService.js';

/** Konteks minimum dispatcher modul. */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** `instansi_id` actor login (jabatan aktif / portal penyedia). */
async function instansiOf(knex: Knex, ctx: Ctx, params: Record<string, unknown>): Promise<string> {
    return dashboardTenantOf(knex, ctx.userId, params, 'Data sesi tidak ditemukan. Silakan masuk ulang.');
}

/** Modul handler yang mengotorisasi sebelum dispatch empat action baca. */
const dashboardHargaModule = {
    /** Otorisasi action dan delegasikan query ke facade service. */
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        const key = `${option}.${action}`;
        const payload = params ?? {};
        try {
            if (key === 'picklist.user_instansi') {
                return dashboardInstansiPicklist(knex, ctx.userId);
            }
            const tenantId = await instansiOf(knex, ctx, payload);
            if (key === 'data.list') return getHargaOptions(knex, tenantId, payload);
            if (key === 'stats.summary') return getHargaSummary(knex, tenantId, payload);
            if (key === 'item.compare') return getHargaCompare(knex, tenantId, payload);
            if (key === 'item.detail') return getHargaDetail(knex, tenantId, payload);
            throw new Error(`ERR_ACTION_404: ${actionId}`);
        } catch (caught) {
            const error = caught as Error & { code?: string };
            if (error.code === 'ERR_VALIDATE_422') throw errValidate(error.message);
            throw caught;
        }
    },
};

export default dashboardHargaModule;
