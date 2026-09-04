import type { Knex } from 'knex';

import {
    backupDataList,
    backupDelete,
    backupDownloadFile,
    backupList,
    backupRun,
    backupSchemaList,
    backupSchemasList,
} from '../_shared/dbBackupImportService.js';

type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
    verifyPassword: (plain: string) => Promise<boolean>;
    hashPassword: (plain: string) => Promise<string>;
};

const devBackupDbModule = {
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);

        const key = `${option}.${action}`;
        switch (key) {
            case 'data.list':
                return backupDataList(knex);
            case 'backup.list':
                return backupList();
            case 'schema.list':
                return backupSchemaList(knex, params);
            case 'schemas.list':
                return backupSchemasList(knex);
            case 'backup.run':
                return backupRun(knex, params);
            case 'backup.delete':
                return backupDelete(params);
            case 'download.file':
                return backupDownloadFile(params);
            default:
                throw new Error(`ERR_ACTION_404: ${actionId}`);
        }
    },
};

export default devBackupDbModule;
