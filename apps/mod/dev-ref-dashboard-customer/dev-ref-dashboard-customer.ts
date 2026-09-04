/**
 * Handler modul dev-ref-dashboard-customer — dashboard KPI + chart customer/order.
 */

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

const moduleDef = {
  /** Dispatch option/action modul dashboard. */
  async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
    const actionId = `${option}_${action}`;
    await ctx.authorize(ctx.moduleId, actionId);

    const key = `${option}.${action}`;
    if (key === 'data.list' || key === 'stats.summary') {
      try {
        return await getDashboardSummary(knex, params ?? {});
      } catch (e) {
        const err = e as Error & { code?: string };
        if (err.code === 'ERR_VALIDATE_422' || String(err.message || '').includes('dummy')) {
          throw errValidate(err.message || 'Permintaan tidak valid.');
        }
        throw e;
      }
    }

    throw new Error(`ERR_ACTION_404: ${actionId}`);
  },
};

export default moduleDef;
