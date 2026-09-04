import type { Knex } from 'knex';
import { browseList, dataList, fileRead } from '../_shared/devFileExplorerFs.js';
import { assertDevToolsModuleAllowed } from '../_shared/devToolsGuard.js';

type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
    verifyPassword: (plain: string) => Promise<boolean>;
    hashPassword: (plain: string) => Promise<string>;
};

const devFileExplorerModule = {
    async handle(_knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        assertDevToolsModuleAllowed(ctx.moduleId);

        const key = `${option}.${action}`;
        switch (key) {
            case 'data.list':
                return dataList();
            case 'browse.list':
                return browseList(params);
            case 'file.read':
                return fileRead(params);
            default:
                throw new Error(`ERR_ACTION_404: ${actionId}`);
        }
    },
};

export default devFileExplorerModule;
