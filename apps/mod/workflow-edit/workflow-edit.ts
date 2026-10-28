import type { Knex } from 'knex';
import {
    dispatchWorkflowAdmin,
    WF_EDIT_ACTIONS,
    type WfAdminCtx,
    type WfAdminParams,
} from '../_shared/eprocWorkflowAdminService.js';

/** Handler ubah rancangan workflow (langkah, jalur, publikasi). */
const workflowEditModule = {
    module_id: 'workflow-edit' as const,
    async handle(knex: Knex, ctx: WfAdminCtx, option: string, action: string, params: WfAdminParams) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        return dispatchWorkflowAdmin(knex, ctx, option, action, params, WF_EDIT_ACTIONS);
    },
};

export default workflowEditModule;
