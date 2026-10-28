import type { Knex } from 'knex';
import {
    dispatchWorkflowAdmin,
    WF_LIST_ACTIONS,
    type WfAdminCtx,
    type WfAdminParams,
} from '../_shared/eprocWorkflowAdminService.js';

/** Handler katalog workflow (daftar + ubah meta; tanpa rancang langkah). */
const workflowModule = {
    module_id: 'workflow' as const,
    async handle(knex: Knex, ctx: WfAdminCtx, option: string, action: string, params: WfAdminParams) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        return dispatchWorkflowAdmin(knex, ctx, option, action, params, WF_LIST_ACTIONS);
    },
};

export default workflowModule;
