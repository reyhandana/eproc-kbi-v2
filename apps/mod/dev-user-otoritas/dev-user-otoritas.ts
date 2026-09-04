import type { Knex } from 'knex';
import { FW_ACTION_COLUMNS, FW_MODULE_COLUMNS } from '../_shared/fwModuleColumns.js';
import { escapeLikeFragment } from '../_shared/fwModuleHelpers.js';

type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
    verifyPassword: (plain: string) => Promise<boolean>;
    hashPassword: (plain: string) => Promise<string>;
};

type ActionRow = { module_id: string; action_id: string };

function uniqueActionRows(rows: ActionRow[]): ActionRow[] {
    const seen = new Set<string>();
    const out: ActionRow[] = [];
    for (const r of rows) {
        const k = `${r.module_id}\0${r.action_id}`;
        if (seen.has(k)) {
            continue;
        }
        seen.add(k);
        out.push(r);
    }

    return out;
}

async function dataList(knex: Knex): Promise<Record<string, unknown>> {
    const modules = await knex('fw_modules')
        .where({ active: 1 })
        .orderBy('menu')
        .orderBy('sort_order')
        .orderBy('name')
        .select([...FW_MODULE_COLUMNS]);

    const moduleIds = modules.map((m) => String((m as { module_id: string }).module_id));
    let allActions: Record<string, unknown>[] = [];
    if (moduleIds.length > 0) {
        allActions = await knex('fw_actions')
            .whereIn('module_id', moduleIds)
            .orderBy('module_id')
            .orderBy('action_id')
            .select([...FW_ACTION_COLUMNS]);
    }

    const byModule = new Map<string, Record<string, unknown>[]>();
    for (const a of allActions) {
        const row = a as {
            module_id: string;
            action_id: string;
            description: unknown;
            log: number;
            option: string;
            action: string;
        };
        const mid = row.module_id;
        if (!byModule.has(mid)) {
            byModule.set(mid, []);
        }
        byModule.get(mid)!.push({
            action_id: row.action_id,
            description: row.description,
            log: row.log,
            option: row.option,
            action: row.action,
        });
    }

    const catalog = modules.map((m) => {
        const row = m as Record<string, unknown>;
        const mid = String(row.module_id);

        return {
            module_id: row.module_id,
            name: row.name,
            description: row.description,
            menu: row.menu,
            icon: row.icon,
            onmenu: row.onmenu,
            onview: row.onview,
            sort_order: row.sort_order,
            meta: row.meta,
            active: row.active,
            actions: byModule.get(mid) ?? [],
        };
    });

    return { catalog };
}

async function groupList(knex: Knex, params: Record<string, unknown>): Promise<Record<string, unknown>> {
    const page = Math.max(Number(params.page ?? 1) || 1, 1);
    let limit = Math.max(Number(params.limit ?? 20) || 20, 1);
    limit = Math.min(limit, 200);
    const keyword = String(params.keyword ?? '').trim();

    let q = knex('fw_groups').where({ active: 1 });
    if (keyword !== '') {
        const like = `%${escapeLikeFragment(keyword)}%`;
        q = q.where((b) => {
            void b.where('name', 'like', like).orWhere('group_id', 'like', like).orWhere('description', 'like', like);
        });
    }

    const countRow = await q.clone().count('* as c').first();
    const total = Number((countRow as Record<string, unknown> | undefined)?.c ?? 0);
    const rows = await q
        .clone()
        .orderBy('level', 'desc')
        .orderBy('name')
        .limit(limit)
        .offset((page - 1) * limit)
        .select('group_id', 'name');

    const result = (rows as { group_id: string; name: string }[]).map((g) => ({
        group_id: g.group_id,
        name: g.name,
        label: `${g.name} · ${g.group_id}`,
    }));

    return {
        result,
        total,
        page,
        limit,
        pages: Math.ceil(total / Math.max(limit, 1)),
    };
}

async function groupGet(knex: Knex, params: Record<string, unknown>): Promise<Record<string, unknown>> {
    const groupId = String(params.group_id ?? '');
    if (groupId === '') {
        throw new Error('ERR_VALIDATE_422: group_id wajib diisi');
    }

    const g = await knex('fw_groups').where({ group_id: groupId }).first();
    if (g === undefined) {
        throw new Error('ERR_VALIDATE_422: group tidak ditemukan');
    }

    const moduleRows = await knex('fw_group_has_modules').where({ group_id: groupId }).pluck('module_id');
    const moduleIds = moduleRows.map((x) => String(x));

    const actionRows = await knex('fw_group_has_actions')
        .where({ group_id: groupId })
        .orderBy('module_id')
        .orderBy('action_id')
        .select('module_id', 'action_id');

    const actions = (actionRows as ActionRow[]).map((r) => ({
        module_id: r.module_id,
        action_id: r.action_id,
    }));

    return {
        group_id: groupId,
        module_ids: moduleIds,
        actions,
    };
}

async function groupSave(knex: Knex, params: Record<string, unknown>): Promise<Record<string, unknown>> {
    const groupId = String(params.group_id ?? '');
    if (groupId === '') {
        throw new Error('ERR_VALIDATE_422: group_id wajib diisi');
    }

    const g = await knex('fw_groups').where({ group_id: groupId }).first();
    if (g === undefined) {
        throw new Error('ERR_VALIDATE_422: group tidak ditemukan');
    }

    let moduleIds: string[] = [];
    const midRaw = params.module_ids;
    if (Array.isArray(midRaw)) {
        moduleIds = [...new Set(midRaw.map((x) => String(x)).filter((x) => x !== ''))];
    }

    const actionsRaw = params.actions;
    if (!Array.isArray(actionsRaw)) {
        throw new Error('ERR_VALIDATE_422: actions harus berupa array');
    }

    const normalizedActions: ActionRow[] = [];
    for (const row of actionsRaw) {
        if (typeof row === 'object' && row !== null && 'module_id' in row && 'action_id' in row) {
            const o = row as { module_id: unknown; action_id: unknown };
            normalizedActions.push({
                module_id: String(o.module_id),
                action_id: String(o.action_id),
            });
        }
    }

    const allModuleIds = [...new Set([...moduleIds, ...normalizedActions.map((a) => a.module_id)])];

    for (const mid of allModuleIds) {
        if (mid !== '') {
            const m = await knex('fw_modules').where({ module_id: mid, active: 1 }).first();
            if (m === undefined) {
                throw new Error(`ERR_VALIDATE_422: modul tidak dikenal: ${mid}`);
            }
        }
    }

    const uniqActions = uniqueActionRows(normalizedActions);

    for (const a of uniqActions) {
        const ex = await knex('fw_actions').where({ module_id: a.module_id, action_id: a.action_id }).first();
        if (ex === undefined) {
            throw new Error(`ERR_VALIDATE_422: action tidak dikenal: ${a.module_id} / ${a.action_id}`);
        }
    }

    const now = new Date();
    await knex.transaction(async (trx) => {
        await trx('fw_group_has_modules').where({ group_id: groupId }).delete();

        for (const mid of allModuleIds) {
            if (mid === '') {
                continue;
            }
            await trx('fw_group_has_modules').insert({
                group_id: groupId,
                module_id: mid,
                created_at: now,
                updated_at: now,
            });
        }

        await trx('fw_group_has_actions').where({ group_id: groupId }).delete();

        for (const a of uniqActions) {
            await trx('fw_group_has_actions').insert({
                group_id: groupId,
                module_id: a.module_id,
                action_id: a.action_id,
                created_at: now,
                updated_at: now,
            });
        }
    });

    return { ok: true };
}

async function userList(knex: Knex, params: Record<string, unknown>): Promise<Record<string, unknown>> {
    const page = Math.max(Number(params.page ?? 1) || 1, 1);
    let limit = Math.max(Number(params.limit ?? 20) || 20, 1);
    limit = Math.min(limit, 200);
    const keyword = String(params.keyword ?? '').trim();
    const groupId = String(params.group_id ?? '').trim();

    let q = knex('fw_users').where({ active: 1 });
    if (groupId !== '') {
        q = q.whereIn('user_id', (b) => {
            void b.from('fw_group_has_users').select('user_id').where({ group_id: groupId });
        });
    }
    if (keyword !== '') {
        const like = `%${escapeLikeFragment(keyword)}%`;
        q = q.where((b) => {
            void b.where('nama', 'like', like).orWhere('username', 'like', like).orWhere('email', 'like', like);
        });
    }

    const countRow = await q.clone().count('* as c').first();
    const total = Number((countRow as Record<string, unknown> | undefined)?.c ?? 0);
    const items = await q
        .clone()
        .orderBy('nama')
        .limit(limit)
        .offset((page - 1) * limit)
        .select('user_id', 'username', 'nama', 'email', 'avatar');

    return {
        result: items,
        total,
        page,
        limit,
        pages: Math.ceil(total / Math.max(limit, 1)),
    };
}

async function userGet(knex: Knex, params: Record<string, unknown>): Promise<Record<string, unknown>> {
    const targetUserId = String(params.user_id ?? '');
    if (targetUserId === '') {
        throw new Error('ERR_VALIDATE_422: user_id wajib diisi');
    }

    const u = await knex('fw_users').where({ user_id: targetUserId }).first();
    if (u === undefined) {
        throw new Error('ERR_VALIDATE_422: user tidak ditemukan');
    }

    const moduleRows = await knex('fw_user_has_modules').where({ user_id: targetUserId }).pluck('module_id');
    const moduleIds = moduleRows.map((x) => String(x));

    const actionRows = await knex('fw_user_has_actions')
        .where({ user_id: targetUserId })
        .orderBy('module_id')
        .orderBy('action_id')
        .select('module_id', 'action_id');

    const actions = (actionRows as ActionRow[]).map((r) => ({
        module_id: r.module_id,
        action_id: r.action_id,
    }));

    return {
        user_id: targetUserId,
        module_ids: moduleIds,
        actions,
    };
}

async function userEffective(knex: Knex, params: Record<string, unknown>): Promise<Record<string, unknown>> {
    const targetUserId = String(params.user_id ?? '');
    if (targetUserId === '') {
        throw new Error('ERR_VALIDATE_422: user_id wajib diisi');
    }

    const u = await knex('fw_users').where({ user_id: targetUserId }).first();
    if (u === undefined) {
        throw new Error('ERR_VALIDATE_422: user tidak ditemukan');
    }

    const raw = await knex.raw(
        `(SELECT gha.module_id AS module_id, gha.action_id AS action_id
          FROM fw_group_has_users AS ghu
          INNER JOIN fw_group_has_actions AS gha ON ghu.group_id = gha.group_id
          WHERE ghu.user_id = ?)
         UNION
         (SELECT module_id, action_id FROM fw_user_has_actions WHERE user_id = ?)`,
        [targetUserId, targetUserId],
    );

    const rows = unwrapMysqlRows(raw);
    const seen = new Set<string>();
    const actions: ActionRow[] = [];

    for (const r of rows) {
        const moduleId = String(r.module_id);
        const actionId = String(r.action_id);
        const k = `${moduleId}\0${actionId}`;
        if (seen.has(k)) {
            continue;
        }
        seen.add(k);
        actions.push({ module_id: moduleId, action_id: actionId });
    }

    actions.sort((a, b) => {
        const c = a.module_id.localeCompare(b.module_id);
        if (c !== 0) {
            return c;
        }

        return a.action_id.localeCompare(b.action_id);
    });

    return {
        user_id: targetUserId,
        actions,
    };
}

function unwrapMysqlRows(raw: unknown): Record<string, unknown>[] {
    if (Array.isArray(raw) && raw[0] !== undefined) {
        const first = raw[0];
        if (Array.isArray(first)) {
            return first.map((r) => ({ ...(r as object) } as Record<string, unknown>));
        }
    }

    return [];
}

async function userSave(knex: Knex, params: Record<string, unknown>): Promise<Record<string, unknown>> {
    const targetUserId = String(params.user_id ?? '');
    if (targetUserId === '') {
        throw new Error('ERR_VALIDATE_422: user_id wajib diisi');
    }

    const u = await knex('fw_users').where({ user_id: targetUserId }).first();
    if (u === undefined) {
        throw new Error('ERR_VALIDATE_422: user tidak ditemukan');
    }

    let moduleIds: string[] = [];
    const midRaw = params.module_ids;
    if (Array.isArray(midRaw)) {
        moduleIds = [...new Set(midRaw.map((x) => String(x)).filter((x) => x !== ''))];
    }

    const actionsRaw = params.actions;
    if (!Array.isArray(actionsRaw)) {
        throw new Error('ERR_VALIDATE_422: actions harus berupa array');
    }

    const normalizedActions: ActionRow[] = [];
    for (const row of actionsRaw) {
        if (typeof row === 'object' && row !== null && 'module_id' in row && 'action_id' in row) {
            const o = row as { module_id: unknown; action_id: unknown };
            normalizedActions.push({
                module_id: String(o.module_id),
                action_id: String(o.action_id),
            });
        }
    }

    const allModuleIds = [...new Set([...moduleIds, ...normalizedActions.map((a) => a.module_id)])];

    for (const mid of allModuleIds) {
        if (mid !== '') {
            const m = await knex('fw_modules').where({ module_id: mid, active: 1 }).first();
            if (m === undefined) {
                throw new Error(`ERR_VALIDATE_422: modul tidak dikenal: ${mid}`);
            }
        }
    }

    const uniqActions = uniqueActionRows(normalizedActions);

    for (const a of uniqActions) {
        const ex = await knex('fw_actions').where({ module_id: a.module_id, action_id: a.action_id }).first();
        if (ex === undefined) {
            throw new Error(`ERR_VALIDATE_422: action tidak dikenal: ${a.module_id} / ${a.action_id}`);
        }
    }

    const now = new Date();
    await knex.transaction(async (trx) => {
        await trx('fw_user_has_modules').where({ user_id: targetUserId }).delete();

        for (const mid of allModuleIds) {
            if (mid === '') {
                continue;
            }
            await trx('fw_user_has_modules').insert({
                user_id: targetUserId,
                module_id: mid,
                created_at: now,
                updated_at: now,
            });
        }

        await trx('fw_user_has_actions').where({ user_id: targetUserId }).delete();

        for (const a of uniqActions) {
            await trx('fw_user_has_actions').insert({
                user_id: targetUserId,
                module_id: a.module_id,
                action_id: a.action_id,
                created_at: now,
                updated_at: now,
            });
        }
    });

    return { ok: true };
}

const devUserOtoritasModule = {
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);

        const key = `${option}.${action}`;
        switch (key) {
            case 'data.list':
                return dataList(knex);
            case 'group.list':
                return groupList(knex, params);
            case 'group.get':
                return groupGet(knex, params);
            case 'group.save':
                return groupSave(knex, params);
            case 'user.list':
                return userList(knex, params);
            case 'user.get':
                return userGet(knex, params);
            case 'user.effective':
                return userEffective(knex, params);
            case 'user.save':
                return userSave(knex, params);
            default:
                throw new Error(`ERR_ACTION_404: ${actionId}`);
        }
    },
};

export default devUserOtoritasModule;
