import type { Knex } from 'knex';
import {
    assertValidModuleId,
    copyModuleFolder,
    deleteModuleFolder,
    modulesBasePath,
    transformMeta,
} from './moduleFolderCopy.js';
import { FW_ACTION_COLUMNS, FW_MODULE_COLUMNS } from '../_shared/fwModuleColumns.js';
import { escapeLikeFragment, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
import { generateModuleSlug } from '../_shared/fwModuleSlug.js';
import { slugKebab, studlyFromKebab } from '../_shared/stringUtils.js';

type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
    verifyPassword: (plain: string) => Promise<boolean>;
    hashPassword: (plain: string) => Promise<string>;
};

function trim(s: unknown): string {
    return String(s ?? '').trim();
}

function sqlEscape(v: unknown): string {
    if (v === null || v === undefined) {
        return 'NULL';
    }
    if (typeof v === 'object') {
        return `'${String(JSON.stringify(v)).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
    }

    return `'${String(v).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

function parseMetaInput(raw: unknown): Record<string, unknown> | null | undefined {
    if (raw === undefined) {
        return undefined;
    }
    if (raw === null) {
        return null;
    }
    if (typeof raw === 'object' && !Array.isArray(raw)) {
        return raw as Record<string, unknown>;
    }
    if (typeof raw === 'string') {
        try {
            const j = JSON.parse(raw) as unknown;
            if (typeof j === 'object' && j !== null && !Array.isArray(j)) {
                return j as Record<string, unknown>;
            }

            return null;
        } catch {
            throw new Error('ERR_VALIDATE_422: meta invalid JSON');
        }
    }

    return null;
}

async function moduleList(knex: Knex, params: Record<string, unknown>) {
    const keyword = trim(params.keyword);
    const { page, limit, offset } = parsePageLimit(params, 50);

    let q = knex('fw_modules').orderBy('sort_order').orderBy('name');
    if (keyword !== '') {
        const like = `%${escapeLikeFragment(keyword)}%`;
        q = q.where((b) => {
            void b
                .where('module_id', 'like', like)
                .orWhere('name', 'like', like)
                .orWhere('module', 'like', like)
                .orWhere('slug', 'like', like);
        });
    }

    const countRow = await q.clone().clearOrder().count('* as c').first();
    const total = Number((countRow as Record<string, unknown> | undefined)?.c ?? 0);
    const items = await q.clone().limit(limit).offset(offset).select([...FW_MODULE_COLUMNS]);

    return listResponse(items, total, page, limit);
}

async function moduleUpdate(knex: Knex, params: Record<string, unknown>) {
    let moduleId = trim(params.module_id);
    let modulePascal: string;

    if (moduleId === '') {
        const name = trim(params.name);
        if (name === '') {
            throw new Error('ERR_VALIDATE_422: name or module_id required');
        }
        moduleId = slugKebab(name);
        modulePascal = studlyFromKebab(moduleId);
    } else {
        modulePascal = trim(params.module);
        if (modulePascal === '') {
            const existing = await knex('fw_modules').where({ module_id: moduleId }).first();
            modulePascal =
                existing !== undefined && typeof (existing as { module: string }).module === 'string'
                    ? (existing as { module: string }).module
                    : studlyFromKebab(moduleId);
        }
    }

    const onviewRaw = params.onview ?? 'tabpanel';
    const onview =
        typeof onviewRaw === 'string' && ['tabpanel', 'tab-no-close', 'panel', 'modal', 'iframe'].includes(onviewRaw)
            ? onviewRaw
            : 'tabpanel';

    const metaParsed = parseMetaInput(params.meta);
    const data: Record<string, unknown> = {
        module_id: moduleId,
        module: modulePascal,
        name: params.name ?? moduleId,
        description: params.description ?? null,
        menu: params.menu ?? null,
        icon: params.icon ?? null,
        active: Number(params.active ?? 1),
        onmenu: Number(params.onmenu ?? 1),
        onview,
        sort_order: Number(params.sort_order ?? 0),
        meta: metaParsed === undefined ? null : metaParsed,
        updated_at: new Date(),
    };

    const exists = await knex('fw_modules').where({ module_id: moduleId }).first();
    if (exists !== undefined) {
        await knex('fw_modules').where({ module_id: moduleId }).update(data);
    } else {
        /** Slug hanya di-set saat create — tidak diubah pada update. */
        await knex('fw_modules').insert({ ...data, slug: generateModuleSlug(), created_at: new Date() });
    }

    return { module_id: moduleId };
}

async function moduleDelete(knex: Knex, params: Record<string, unknown>) {
    const moduleId = String(params.module_id ?? '');
    if (moduleId === '') {
        throw new Error('ERR_VALIDATE_422: module_id required');
    }

    const rec = await knex('fw_modules').where({ module_id: moduleId }).first();
    if (rec === undefined) {
        throw new Error('ERR_MODULE_404: Module not found');
    }

    await knex.transaction(async (trx) => {
        await trx('fw_actions').where({ module_id: moduleId }).delete();
        await trx('fw_modules').where({ module_id: moduleId }).delete();
    });

    return { module_id: moduleId };
}

async function assignCopiedModuleToDeveloperGroup(knex: Knex, newModuleId: string, actionIds: string[]): Promise<void> {
    const g = await knex('fw_groups').where({ group_id: 'developer' }).first();
    if (g === undefined) {
        return;
    }

    const now = new Date();
    await knex('fw_group_has_modules')
        .insert({
            group_id: 'developer',
            module_id: newModuleId,
            created_at: now,
            updated_at: now,
        })
        .onConflict(['group_id', 'module_id'])
        .ignore();

    for (const aid of actionIds) {
        await knex('fw_group_has_actions')
            .insert({
                group_id: 'developer',
                module_id: newModuleId,
                action_id: aid,
                created_at: now,
                updated_at: now,
            })
            .onConflict(['group_id', 'module_id', 'action_id'])
            .ignore();
    }
}

async function moduleCopy(knex: Knex, params: Record<string, unknown>) {
    const sourceId = String(params.source_module_id ?? '');
    const newId = trim(params.new_module_id);
    const copyFiles = Boolean(params.copy_files ?? true);

    if (sourceId === '' || newId === '') {
        throw new Error('ERR_VALIDATE_422: source_module_id and new_module_id required');
    }

    const source = await knex('fw_modules').where({ module_id: sourceId }).first();
    if (source === undefined) {
        throw new Error('ERR_MODULE_404: Source module not found');
    }

    const dup = await knex('fw_modules').where({ module_id: newId }).first();
    if (dup !== undefined) {
        throw new Error('ERR_VALIDATE_422: Module ID already exists');
    }

    assertValidModuleId(newId);

    const newModule = studlyFromKebab(newId);
    const sourcePascal = String((source as { module: string }).module);

    let meta: Record<string, unknown> | null | undefined = (source as { meta: unknown }).meta as
        | Record<string, unknown>
        | null
        | undefined;
    if (meta !== null && meta !== undefined && typeof meta === 'object' && !Array.isArray(meta)) {
        meta = transformMeta(meta, sourceId, newId, sourcePascal, newModule);
    }

    const base = modulesBasePath();
    let filesCopied = false;
    if (copyFiles) {
        copyModuleFolder(base, sourceId, newId, sourcePascal, newModule);
        filesCopied = true;
    }

    const actions = await knex('fw_actions').where({ module_id: sourceId }).select([...FW_ACTION_COLUMNS]);

    try {
        await knex.transaction(async (trx) => {
            const src = source as Record<string, unknown>;
            const moduleData: Record<string, unknown> = { ...src };
            delete moduleData.module_id;
            delete moduleData.created_at;
            delete moduleData.updated_at;

            await trx('fw_modules').insert({
                module_id: newId,
                slug: generateModuleSlug(),
                module: newModule,
                name: `${String(moduleData.name ?? '')} (copy)`,
                description: moduleData.description ?? null,
                menu: moduleData.menu ?? null,
                icon: moduleData.icon ?? null,
                active: moduleData.active ?? 1,
                onmenu: moduleData.onmenu ?? 1,
                onview: moduleData.onview ?? 'tabpanel',
                sort_order: moduleData.sort_order ?? 0,
                meta: meta ?? null,
                created_at: new Date(),
                updated_at: new Date(),
            });

            const actionIds: string[] = [];
            for (const act of actions) {
                const a = act as {
                    action_id: string;
                    option: string;
                    action: string;
                    description: unknown;
                    log: number;
                };
                actionIds.push(a.action_id);
                await trx('fw_actions').insert({
                    module_id: newId,
                    action_id: a.action_id,
                    option: a.option,
                    action: a.action,
                    description: a.description ?? null,
                    log: a.log,
                    created_at: new Date(),
                    updated_at: new Date(),
                });
            }

            await assignCopiedModuleToDeveloperGroup(trx as Knex, newId, actionIds);
        });
    } catch (e) {
        if (filesCopied) {
            deleteModuleFolder(base, newId);
        }
        throw e;
    }

    return { module_id: newId };
}

async function moduleExportSql(knex: Knex, params: Record<string, unknown>) {
    const moduleId = String(params.module_id ?? '');
    if (moduleId === '') {
        throw new Error('ERR_VALIDATE_422: module_id required');
    }

    const module = await knex('fw_modules').where({ module_id: moduleId }).first();
    if (module === undefined) {
        throw new Error('ERR_MODULE_404: Module not found');
    }

    const actions = await knex('fw_actions').where({ module_id: moduleId }).select([...FW_ACTION_COLUMNS]);
    const m = module as Record<string, unknown>;
    const cols = ['module_id', 'slug', 'module', 'name', 'description', 'menu', 'icon', 'active', 'onmenu', 'onview', 'sort_order', 'meta'];
    const vals = cols.map((c) => sqlEscape(m[c]));
    const lines: string[] = [];
    lines.push(`INSERT INTO \`fw_modules\` (\`${cols.join('`, `')}\`) VALUES (${vals.join(', ')});`);

    for (const a of actions) {
        const acols = ['module_id', 'action_id', 'option', 'action', 'description', 'log'];
        const ar = a as Record<string, unknown>;
        const avals = acols.map((c) => sqlEscape(ar[c]));
        lines.push(`INSERT INTO \`fw_actions\` (\`${acols.join('`, `')}\`) VALUES (${avals.join(', ')});`);
    }

    return { sql: lines.join('\n') };
}

async function moduleExportJson(knex: Knex, params: Record<string, unknown>) {
    const moduleId = String(params.module_id ?? '');
    if (moduleId === '') {
        throw new Error('ERR_VALIDATE_422: module_id required');
    }

    const module = await knex('fw_modules').where({ module_id: moduleId }).first();
    if (module === undefined) {
        throw new Error('ERR_MODULE_404: Module not found');
    }

    const actions = await knex('fw_actions').where({ module_id: moduleId }).select([...FW_ACTION_COLUMNS]);

    return {
        module: module as Record<string, unknown>,
        actions,
    };
}

async function moduleImportJson(knex: Knex, params: Record<string, unknown>) {
    let payload: unknown = params.payload ?? params.data;
    if (payload === undefined || payload === null || payload === '') {
        throw new Error('ERR_VALIDATE_422: payload required');
    }
    if (typeof payload === 'string') {
        try {
            payload = JSON.parse(payload) as unknown;
        } catch {
            throw new Error('ERR_VALIDATE_422: Invalid JSON payload');
        }
    }
    if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
        throw new Error('ERR_VALIDATE_422: Invalid JSON payload');
    }

    const p = payload as { module?: Record<string, unknown>; actions?: unknown[] };
    const moduleData = p.module;
    const actionsData = Array.isArray(p.actions) ? p.actions : [];

    if (moduleData === undefined || moduleData.module_id === undefined || String(moduleData.module_id) === '') {
        throw new Error('ERR_VALIDATE_422: module.module_id required');
    }

    const moduleId = String(moduleData.module_id);

    await knex.transaction(async (trx) => {
        const cols = ['module_id', 'module', 'name', 'description', 'menu', 'icon', 'active', 'onmenu', 'onview', 'sort_order', 'meta'];
        const data: Record<string, unknown> = {};
        for (const c of cols) {
            if (c in moduleData) {
                data[c] = moduleData[c];
            }
        }

        const exists = await trx('fw_modules').where({ module_id: moduleId }).first();
        if (exists !== undefined) {
            /** Update tidak mengubah slug yang sudah ada. */
            await trx('fw_modules').where({ module_id: moduleId }).update({ ...data, updated_at: new Date() });
        } else {
            const importSlug =
                typeof moduleData.slug === 'string' && String(moduleData.slug).trim() !== ''
                    ? String(moduleData.slug).trim()
                    : generateModuleSlug();
            await trx('fw_modules').insert({
                ...data,
                slug: importSlug,
                created_at: new Date(),
                updated_at: new Date(),
            });
        }

        await trx('fw_actions').where({ module_id: moduleId }).delete();

        for (const a of actionsData) {
            if (typeof a !== 'object' || a === null || Array.isArray(a)) {
                continue;
            }
            const row = a as Record<string, unknown>;
            const adata: Record<string, unknown> = { module_id: moduleId };
            const acols = ['action_id', 'option', 'action', 'description', 'log'];
            for (const c of acols) {
                if (c in row) {
                    adata[c] = row[c];
                }
            }
            if (String(adata.action_id ?? '') !== '') {
                await trx('fw_actions').insert({
                    ...adata,
                    created_at: new Date(),
                    updated_at: new Date(),
                } as Record<string, unknown>);
            }
        }
    });

    return { module_id: moduleId };
}

async function actionList(knex: Knex, params: Record<string, unknown>) {
    const moduleId = trim(params.module_id);
    const keyword = trim(params.keyword);
    const { page, limit, offset } = parsePageLimit(params, 100);

    let q = knex('fw_actions').orderBy('option').orderBy('action');
    if (moduleId !== '') {
        q = q.where({ module_id: moduleId });
    }
    if (keyword !== '') {
        const like = `%${escapeLikeFragment(keyword)}%`;
        q = q.where((b) => {
            void b.where('action_id', 'like', like).orWhere('option', 'like', like).orWhere('action', 'like', like);
        });
    }

    const countRow = await q.clone().clearOrder().count('* as c').first();
    const total = Number((countRow as Record<string, unknown> | undefined)?.c ?? 0);
    const items = await q.clone().limit(limit).offset(offset).select([...FW_ACTION_COLUMNS]);

    return listResponse(items, total, page, limit);
}

async function actionUpdate(knex: Knex, params: Record<string, unknown>) {
    const moduleId = trim(params.module_id);
    const paramActionId = trim(params.action_id);
    let option = trim(params.option);
    let action = trim(params.action);

    if (moduleId === '') {
        throw new Error('ERR_VALIDATE_422: module_id required');
    }

    const existing =
        paramActionId !== ''
            ? await knex('fw_actions').where({ module_id: moduleId, action_id: paramActionId }).first()
            : undefined;

    if (existing !== undefined) {
        if (option === '') {
            option = String((existing as { option: string }).option);
        }
        if (action === '') {
            action = String((existing as { action: string }).action);
        }
    } else {
        if (option === '' || action === '') {
            throw new Error('ERR_VALIDATE_422: option and action required for new action');
        }
    }

    const computedActionId = `${option}_${action}`;

    if (existing !== undefined && computedActionId !== paramActionId) {
        await knex('fw_actions').where({ module_id: moduleId, action_id: paramActionId }).delete();
    }

    const row = {
        module_id: moduleId,
        action_id: computedActionId,
        option,
        action,
        description: params.description ?? null,
        log: Number(params.log ?? 0),
        updated_at: new Date(),
    };

    const hit = await knex('fw_actions').where({ module_id: moduleId, action_id: computedActionId }).first();
    if (hit !== undefined) {
        await knex('fw_actions').where({ module_id: moduleId, action_id: computedActionId }).update(row);
    } else {
        await knex('fw_actions').insert({ ...row, created_at: new Date() });
    }

    return { module_id: moduleId, action_id: computedActionId };
}

async function actionDelete(knex: Knex, params: Record<string, unknown>) {
    const moduleId = String(params.module_id ?? '');
    const actionId = String(params.action_id ?? '');

    if (moduleId === '' || actionId === '') {
        throw new Error('ERR_VALIDATE_422: module_id and action_id required');
    }

    const deleted = await knex('fw_actions').where({ module_id: moduleId, action_id: actionId }).delete();
    if (deleted === 0) {
        throw new Error('ERR_MODULE_404: Action not found');
    }

    return { module_id: moduleId, action_id: actionId };
}

async function actionCopy(knex: Knex, params: Record<string, unknown>) {
    const sourceModuleId = String(params.source_module_id ?? '');
    const sourceActionId = String(params.source_action_id ?? '');
    const targetModuleId = trim(params.target_module_id) || sourceModuleId;
    let newActionId = trim(params.new_action_id);

    if (sourceModuleId === '' || sourceActionId === '') {
        throw new Error('ERR_VALIDATE_422: source_module_id and source_action_id required');
    }

    const source = await knex('fw_actions').where({ module_id: sourceModuleId, action_id: sourceActionId }).first();
    if (source === undefined) {
        throw new Error('ERR_MODULE_404: Source action not found');
    }

    if (newActionId === '') {
        newActionId = `${sourceActionId}-copy`;
    }

    const dup = await knex('fw_actions').where({ module_id: targetModuleId, action_id: newActionId }).first();
    if (dup !== undefined) {
        throw new Error('ERR_VALIDATE_422: Action ID already exists in target module');
    }

    const s = source as { option: string; action: string; description: unknown; log: number };
    await knex('fw_actions').insert({
        module_id: targetModuleId,
        action_id: newActionId,
        option: s.option,
        action: s.action,
        description: s.description ?? null,
        log: s.log,
        created_at: new Date(),
        updated_at: new Date(),
    });

    return { module_id: targetModuleId, action_id: newActionId };
}

const codeModuleModule = {
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);

        const key = `${option}.${action}`;
        switch (key) {
            case 'module.list':
                return moduleList(knex, params);
            case 'module.update':
                return moduleUpdate(knex, params);
            case 'module.delete':
                return moduleDelete(knex, params);
            case 'module.copy':
                return moduleCopy(knex, params);
            case 'module.export_sql':
                return moduleExportSql(knex, params);
            case 'module.export_json':
                return moduleExportJson(knex, params);
            case 'module.import_json':
                return moduleImportJson(knex, params);
            case 'action.list':
                return actionList(knex, params);
            case 'action.update':
                return actionUpdate(knex, params);
            case 'action.delete':
                return actionDelete(knex, params);
            case 'action.copy':
                return actionCopy(knex, params);
            default:
                throw new Error(`ERR_ACTION_404: ${actionId}`);
        }
    },
};

export default codeModuleModule;
