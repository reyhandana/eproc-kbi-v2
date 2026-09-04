/**
 * Handler modul dev-ref-sebaran-customer — dashboard peta sebaran Indonesia.
 */

import type { Knex } from 'knex';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import { getSebaranOptions, getSebaranSummary } from './mapService.js';

type Ctx = {
  moduleId: string;
  userId: string;
  user: Record<string, unknown>;
  authorize: (moduleId: string, actionId: string) => Promise<void>;
  verifyPassword: (plain: string) => Promise<boolean>;
  hashPassword: (plain: string) => Promise<string>;
};

const moduleDef = {
  /** Dispatch option/action modul sebaran peta. */
  async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
    const actionId = `${option}_${action}`;
    await ctx.authorize(ctx.moduleId, actionId);

    const key = `${option}.${action}`;
    try {
      if (key === 'data.list' || key === 'map.points' || key === 'stats.summary') {
        return await getSebaranSummary(knex, params ?? {});
      }
      if (key === 'map.options') {
        return await getSebaranOptions(knex);
      }
    } catch (e) {
      const err = e as Error & { code?: string };
      if (err.code === 'ERR_VALIDATE_422') throw err;
      const msg = err.message || '';
      if (/geometry|postgis|function .* does not exist/i.test(msg)) {
        throw errValidate('Fitur peta lokasi belum tersedia di database ini.');
      }
      throw e;
    }

    throw new Error(`ERR_ACTION_404: ${actionId}`);
  },
};

export default moduleDef;
