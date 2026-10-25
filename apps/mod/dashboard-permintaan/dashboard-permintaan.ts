/** Handler RBAC dashboard permintaan. */

import type { Knex } from 'knex';
import { resolveTenantId, type EprocCtx } from '../_shared/eprocTenant.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import {
    getPermintaanMonitoring,
    getPermintaanOptions,
    getPermintaanSummary,
} from './dashboardPermintaanService.js';

/** Konteks minimum dispatcher modul. */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Resolve tenant sesi atau lempar pesan yang aman untuk pengguna. */
function tenantOf(ctx: Ctx): string {
    try {
        return resolveTenantId(ctx as unknown as EprocCtx);
    } catch {
        throw errValidate('Data sesi tidak ditemukan. Silakan masuk ulang.');
    }
}

/** Modul handler yang mengotorisasi sebelum dispatch tiga action baca. */
const dashboardPermintaanModule = {
    /** Otorisasi action dan delegasikan query ke facade service. */
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        const key = `${option}.${action}`;
        const payload = params ?? {};
        try {
            const tenantId = tenantOf(ctx);
            if (key === 'data.list') return getPermintaanOptions(knex, tenantId, ctx.userId, payload);
            if (key === 'stats.summary') return getPermintaanSummary(knex, tenantId, ctx.userId, payload);
            if (key === 'list.monitoring') return getPermintaanMonitoring(knex, tenantId, ctx.userId, payload);
            throw new Error(`ERR_ACTION_404: ${actionId}`);
        } catch (caught) {
            const error = caught as Error & { code?: string };
            if (error.code === 'ERR_VALIDATE_422') throw errValidate(error.message);
            throw caught;
        }
    },
};

export default dashboardPermintaanModule;
