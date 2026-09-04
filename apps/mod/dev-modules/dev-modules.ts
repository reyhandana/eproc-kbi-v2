import type { Knex } from 'knex';
import { FW_MODULE_COLUMNS } from '../_shared/fwModuleColumns.js';
import { escapeLikeFragment, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
import { slugKebab, studlyFromKebab } from '../_shared/stringUtils.js';

type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
    verifyPassword: (plain: string) => Promise<boolean>;
    hashPassword: (plain: string) => Promise<string>;
};

async function moduleList(knex: Knex, params: Record<string, unknown>) {
    const keyword = String(params.keyword ?? '').trim();
    const { page, limit, offset } = parsePageLimit(params, 50);

    let q = knex('fw_modules').orderBy('sort_order').orderBy('name');
    if (keyword !== '') {
        const like = `%${escapeLikeFragment(keyword)}%`;
        q = q.where((b) => {
            void b.where('module_id', 'like', like).orWhere('name', 'like', like).orWhere('module', 'like', like);
        });
    }

    const countRow = await q.clone().clearOrder().count('* as c').first();
    const total = Number((countRow as Record<string, unknown> | undefined)?.c ?? 0);
    const items = await q.clone().limit(limit).offset(offset).select([...FW_MODULE_COLUMNS]);

    return listResponse(items, total, page, limit);
}

async function moduleUpdate(knex: Knex, params: Record<string, unknown>) {
    let moduleId = String(params.module_id ?? '').trim();
    let modulePascal = String(params.module ?? '').trim();

    if (moduleId === '') {
        const name = String(params.name ?? '').trim();
        if (name === '') {
            throw new Error('ERR_VALIDATE_422: name or module_id required');
        }
        moduleId = slugKebab(name);
        modulePascal = studlyFromKebab(moduleId);
    } else if (modulePascal === '') {
        const existing = await knex('fw_modules').where({ module_id: moduleId }).first();
        modulePascal =
            existing !== undefined && (existing as { module: string }).module !== ''
                ? String((existing as { module: string }).module)
                : studlyFromKebab(moduleId);
    }

    const onviewRaw = String(params.onview ?? 'tabpanel');
    const onview = ['tabpanel', 'panel', 'modal', 'iframe'].includes(onviewRaw) ? onviewRaw : 'tabpanel';

    const row = {
        module_id: moduleId,
        module: modulePascal,
        name: (params.name as string | undefined) ?? moduleId,
        description: (params.description as string | null | undefined) ?? null,
        menu: (params.menu as string | null | undefined) ?? null,
        icon: (params.icon as string | null | undefined) ?? null,
        active: Number(params.active ?? 1),
        onmenu: Number(params.onmenu ?? 1),
        onview,
        sort_order: Number(params.sort_order ?? 0),
        updated_at: knex.fn.now(),
    };

    const exists = await knex('fw_modules').where({ module_id: moduleId }).first();
    if (exists === undefined) {
        await knex('fw_modules').insert({
            ...row,
            created_at: knex.fn.now(),
        });
    } else {
        await knex('fw_modules').where({ module_id: moduleId }).update(row);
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

    await knex('fw_modules').where({ module_id: moduleId }).update({ active: 0 });

    return { module_id: moduleId };
}

const devModulesModule = {
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);

        const key = `${option}.${action}`;
        if (key === 'module.list') {
            return moduleList(knex, params);
        }
        if (key === 'module.update') {
            return moduleUpdate(knex, params);
        }
        if (key === 'module.delete') {
            return moduleDelete(knex, params);
        }

        throw new Error(`ERR_ACTION_404: ${actionId}`);
    },
};

export default devModulesModule;
