import type { Knex } from 'knex';
import {
    dispatchWorkflowAdmin,
    WF_VIEW_ACTIONS,
    type WfAdminCtx,
    type WfAdminParams,
} from '../_shared/eprocWorkflowAdminService.js';

/** Handler baca rancangan workflow (kanvas + buat draf). */
const workflowViewModule = {
    module_id: 'workflow-view' as const,
    async handle(knex: Knex, ctx: WfAdminCtx, option: string, action: string, params: WfAdminParams) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        return dispatchWorkflowAdmin(knex, ctx, option, action, params, WF_VIEW_ACTIONS);
    },
};

export default workflowViewModule;
