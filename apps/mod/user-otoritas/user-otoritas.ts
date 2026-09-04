import type { Knex } from 'knex';
import { FW_ACTION_COLUMNS, FW_MODULE_COLUMNS } from '../_shared/fwModuleColumns.js';
import { escapeLikeFragment } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import {
    HIDDEN_MANAGED_GROUP_IDS,
    isDeveloperModule,
    isHiddenManagedGroup,
} from './helpers.js';

type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
    verifyPassword: (plain: string) => Promise<boolean>;
    hashPassword: (plain: string) => Promise<string>;
};

type ActionRow = { module_id: string; action_id: string };

/** Array group_id framework yang tidak dikelola modul ini. */
const HIDDEN_GROUP_IDS: string[] = [...HIDDEN_MANAGED_GROUP_IDS];

/** Deduplikasi pasangan module_id + action_id. */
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

/**
 * Query user yang boleh dikelola di modul ini
 * (bukan anggota developer / internal-developer / admin).
 */
function visibleUsersQuery(knex: Knex) {
    return knex('fw_users as u').whereNotExists(function excludeHiddenGroupMembers() {
        void this.select(knex.raw('1'))
            .from('fw_group_has_users as ghu_hide')
            .whereRaw('ghu_hide.user_id = u.user_id')
            .whereIn('ghu_hide.group_id', HIDDEN_GROUP_IDS);
    });
}

/** Pastikan group boleh dikelola (bukan group framework tersembunyi). */
function assertManagedGroup(groupId: string): void {
    if (isHiddenManagedGroup(groupId)) {
        throw errValidate('Group ini tidak dapat dikelola dari modul ini.');
    }
}

/** Pastikan user bukan anggota group framework tersembunyi. */
async function assertManagedUser(knex: Knex, userId: string): Promise<void> {
    const hidden = await knex('fw_group_has_users')
        .where({ user_id: userId })
        .whereIn('group_id', HIDDEN_GROUP_IDS)
        .first();
    if (hidden !== undefined) {
        throw errValidate('Pengguna ini tidak dapat dikelola dari modul ini.');
    }
}

/**
 * Validasi daftar modul/action yang akan disimpan —
 * tolak modul tools developer dan modul tidak dikenal.
 */
async function assertManagedModules(
    knex: Knex,
    moduleIds: string[],
    actions: ActionRow[],
): Promise<{ moduleIds: string[]; actions: ActionRow[] }> {
    const allModuleIds = [...new Set([...moduleIds, ...actions.map((a) => a.module_id)])].filter(
        (mid) => mid !== '',
    );

    for (const mid of allModuleIds) {
        const m = await knex('fw_modules').where({ module_id: mid, active: 1 }).first();
        if (m === undefined) {
            throw errValidate('Salah satu modul yang dipilih tidak dikenal atau tidak aktif.');
        }
        const row = m as { menu?: unknown };
        if (isDeveloperModule(mid, row.menu)) {
            throw errValidate('Modul tools developer tidak dapat ditetapkan di modul ini.');
        }
    }

    const uniqActions = uniqueActionRows(actions);
    for (const a of uniqActions) {
        const ex = await knex('fw_actions').where({ module_id: a.module_id, action_id: a.action_id }).first();
        if (ex === undefined) {
            throw errValidate('Salah satu hak akses (action) yang dipilih tidak dikenal.');
        }
    }

    return { moduleIds: allModuleIds, actions: uniqActions };
}

/** Filter module_ids/actions agar modul developer tidak ikut terbaca di get. */
function filterManagedAuthority(
    moduleIds: string[],
    actions: ActionRow[],
    menuByModule: Map<string, unknown>,
): { module_ids: string[]; actions: ActionRow[] } {
    const filteredModuleIds = moduleIds.filter((mid) => !isDeveloperModule(mid, menuByModule.get(mid)));
    const filteredActions = actions.filter((a) => !isDeveloperModule(a.module_id, menuByModule.get(a.module_id)));

    return { module_ids: filteredModuleIds, actions: filteredActions };
}

/** Muat map module_id → menu untuk filter katalog. */
async function loadModuleMenuMap(knex: Knex, moduleIds: string[]): Promise<Map<string, unknown>> {
    const map = new Map<string, unknown>();
    if (moduleIds.length === 0) {
        return map;
    }
    const rows = await knex('fw_modules').whereIn('module_id', moduleIds).select('module_id', 'menu');
    for (const r of rows as { module_id: string; menu: unknown }[]) {
        map.set(String(r.module_id), r.menu);
    }

    return map;
}

/** Katalog modul + action (tanpa tools developer). */
async function dataList(knex: Knex): Promise<Record<string, unknown>> {
    const modulesRaw = await knex('fw_modules')
        .where({ active: 1 })
        .orderBy('menu')
        .orderBy('sort_order')
        .orderBy('name')
        .select([...FW_MODULE_COLUMNS]);

    // Sembunyikan modul developer dari katalog otoritas operasional.
    const modules = (modulesRaw as Record<string, unknown>[]).filter(
        (m) => !isDeveloperModule(m.module_id, m.menu),
    );

    const moduleIds = modules.map((m) => String(m.module_id));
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
        const mid = String(m.module_id);

        return {
            module_id: m.module_id,
            name: m.name,
            description: m.description,
            menu: m.menu,
            icon: m.icon,
            onmenu: m.onmenu,
            onview: m.onview,
            sort_order: m.sort_order,
            meta: m.meta,
            active: m.active,
            actions: byModule.get(mid) ?? [],
        };
    });

    return { catalog };
}

/** Daftar group aktif selain developer / internal-developer / admin. */
async function groupList(knex: Knex, params: Record<string, unknown>): Promise<Record<string, unknown>> {
    const page = Math.max(Number(params.page ?? 1) || 1, 1);
    let limit = Math.max(Number(params.limit ?? 20) || 20, 1);
    limit = Math.min(limit, 200);
    const keyword = String(params.keyword ?? '').trim();

    let q = knex('fw_groups as g').where({ 'g.active': 1 }).whereNotIn('g.group_id', HIDDEN_GROUP_IDS);
    if (keyword !== '') {
        const like = `%${escapeLikeFragment(keyword)}%`;
        q = q.where((b) => {
            void b
                .where('g.name', 'ilike', like)
                .orWhere('g.group_id', 'ilike', like)
                .orWhere('g.description', 'ilike', like);
        });
    }

    const countRow = await q.clone().count('* as c').first();
    const total = Number((countRow as Record<string, unknown> | undefined)?.c ?? 0);
    const rows = (await q
        .clone()
        .select(
            'g.group_id',
            'g.name',
            'g.description',
            // Samakan dengan filter picklist user: aktif + bukan anggota group framework tersembunyi.
            knex.raw(
                `(SELECT COUNT(*)::int
                  FROM fw_group_has_users AS ghu
                  INNER JOIN fw_users AS u ON u.user_id = ghu.user_id
                  WHERE ghu.group_id = g.group_id
                    AND u.active = 1
                    AND NOT EXISTS (
                      SELECT 1
                      FROM fw_group_has_users AS ghu_hide
                      WHERE ghu_hide.user_id = u.user_id
                        AND ghu_hide.group_id IN (${HIDDEN_GROUP_IDS.map(() => '?').join(', ')})
                    )) AS member_count`,
                HIDDEN_GROUP_IDS,
            ),
        )
        .orderBy('g.level', 'desc')
        .orderBy('g.name')
        .limit(limit)
        .offset((page - 1) * limit)) as {
        group_id: string;
        name: string;
        description: string | null;
        member_count: number;
    }[];

    const result = rows.map((g) => {
        const name = String(g.name ?? '').trim() || 'Group';
        const members = Number(g.member_count ?? 0);
        const description = g.description != null ? String(g.description).trim() : '';

        return {
            group_id: g.group_id,
            name,
            description,
            member_count: members,
            label: name,
        };
    });

    return {
        result,
        total,
        page,
        limit,
        pages: Math.ceil(total / Math.max(limit, 1)),
    };
}

/** Baca otoritas group (modul developer disaring dari hasil). */
async function groupGet(knex: Knex, params: Record<string, unknown>): Promise<Record<string, unknown>> {
    const groupId = String(params.group_id ?? '');
    if (groupId === '') {
        throw errValidate('Group belum dipilih.');
    }
    assertManagedGroup(groupId);

    const g = await knex('fw_groups').where({ group_id: groupId }).first();
    if (g === undefined) {
        throw errValidate('Group tidak ditemukan.');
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

    const menuByModule = await loadModuleMenuMap(knex, [
        ...moduleIds,
        ...actions.map((a) => a.module_id),
    ]);
    const filtered = filterManagedAuthority(moduleIds, actions, menuByModule);

    return {
        group_id: groupId,
        module_ids: filtered.module_ids,
        actions: filtered.actions,
    };
}

/** Simpan otoritas group (tolak group & modul framework tersembunyi). */
async function groupSave(knex: Knex, params: Record<string, unknown>): Promise<Record<string, unknown>> {
    const groupId = String(params.group_id ?? '');
    if (groupId === '') {
        throw errValidate('Group belum dipilih.');
    }
    assertManagedGroup(groupId);

    const g = await knex('fw_groups').where({ group_id: groupId }).first();
    if (g === undefined) {
        throw errValidate('Group tidak ditemukan.');
    }

    let moduleIds: string[] = [];
    const midRaw = params.module_ids;
    if (Array.isArray(midRaw)) {
        moduleIds = [...new Set(midRaw.map((x) => String(x)).filter((x) => x !== ''))];
    }

    const actionsRaw = params.actions;
    if (!Array.isArray(actionsRaw)) {
        throw errValidate('Daftar hak akses tidak valid.');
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

    const validated = await assertManagedModules(knex, moduleIds, normalizedActions);

    // Pertahankan assignment modul developer yang sudah ada (tidak dikelola UI modul ini).
    const existingModuleRows = await knex('fw_group_has_modules').where({ group_id: groupId }).pluck('module_id');
    const existingActionRows = (await knex('fw_group_has_actions')
        .where({ group_id: groupId })
        .select('module_id', 'action_id')) as ActionRow[];
    const menuByModule = await loadModuleMenuMap(knex, [
        ...existingModuleRows.map(String),
        ...existingActionRows.map((a) => String(a.module_id)),
    ]);
    const preservedModuleIds = existingModuleRows
        .map(String)
        .filter((mid) => isDeveloperModule(mid, menuByModule.get(mid)));
    const preservedActions = existingActionRows.filter((a) =>
        isDeveloperModule(a.module_id, menuByModule.get(a.module_id)),
    );

    const finalModuleIds = [...new Set([...validated.moduleIds, ...preservedModuleIds])];
    const finalActions = uniqueActionRows([...validated.actions, ...preservedActions]);

    const now = new Date();
    await knex.transaction(async (trx) => {
        await trx('fw_group_has_modules').where({ group_id: groupId }).delete();

        for (const mid of finalModuleIds) {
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

        for (const a of finalActions) {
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

/** Daftar user aktif di luar anggota group framework tersembunyi. */
async function userList(knex: Knex, params: Record<string, unknown>): Promise<Record<string, unknown>> {
    const page = Math.max(Number(params.page ?? 1) || 1, 1);
    let limit = Math.max(Number(params.limit ?? 20) || 20, 1);
    limit = Math.min(limit, 200);
    const keyword = String(params.keyword ?? '').trim();
    const groupId = String(params.group_id ?? '').trim();

    // Jangan izinkan filter ke group framework tersembunyi.
    if (groupId !== '' && isHiddenManagedGroup(groupId)) {
        return {
            result: [],
            total: 0,
            page,
            limit,
            pages: 0,
        };
    }

    let q = visibleUsersQuery(knex).where({ 'u.active': 1 });
    if (groupId !== '') {
        q = q.whereIn('u.user_id', (b) => {
            void b.from('fw_group_has_users').select('user_id').where({ group_id: groupId });
        });
    }
    if (keyword !== '') {
        const like = `%${escapeLikeFragment(keyword)}%`;
        q = q.where((b) => {
            void b
                .where('u.nama', 'ilike', like)
                .orWhere('u.username', 'ilike', like)
                .orWhere('u.email', 'ilike', like);
        });
    }

    const countRow = await q.clone().count('* as c').first();
    const total = Number((countRow as Record<string, unknown> | undefined)?.c ?? 0);
    const items = (await q
        .clone()
        .orderBy('u.nama')
        .limit(limit)
        .offset((page - 1) * limit)
        .select('u.user_id', 'u.username', 'u.nama', 'u.email', 'u.avatar')) as {
        user_id: string;
        username: string;
        nama: string;
        email: string | null;
        avatar: string | null;
    }[];

    const result = items.map((u) => {
        const nama = String(u.nama ?? '').trim();
        const username = String(u.username ?? '').trim();
        const email = u.email != null ? String(u.email).trim() : '';

        return {
            user_id: u.user_id,
            username,
            nama,
            email,
            avatar: u.avatar,
            /** Label ringkas untuk input AutoComplete (tanpa user_id). */
            label: nama !== '' ? `${nama} · @${username}` : `@${username || 'pengguna'}`,
        };
    });

    return {
        result,
        total,
        page,
        limit,
        pages: Math.ceil(total / Math.max(limit, 1)),
    };
}

/** Baca override otoritas user (modul developer disaring). */
async function userGet(knex: Knex, params: Record<string, unknown>): Promise<Record<string, unknown>> {
    const targetUserId = String(params.user_id ?? '');
    if (targetUserId === '') {
        throw errValidate('Pengguna belum dipilih.');
    }

    const u = await knex('fw_users').where({ user_id: targetUserId }).first();
    if (u === undefined) {
        throw errValidate('Pengguna tidak ditemukan.');
    }
    await assertManagedUser(knex, targetUserId);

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

    const menuByModule = await loadModuleMenuMap(knex, [
        ...moduleIds,
        ...actions.map((a) => a.module_id),
    ]);
    const filtered = filterManagedAuthority(moduleIds, actions, menuByModule);

    return {
        user_id: targetUserId,
        module_ids: filtered.module_ids,
        actions: filtered.actions,
    };
}

/** Otoritas efektif user (union group + override; tanpa modul developer). */
async function userEffective(knex: Knex, params: Record<string, unknown>): Promise<Record<string, unknown>> {
    const targetUserId = String(params.user_id ?? '');
    if (targetUserId === '') {
        throw errValidate('Pengguna belum dipilih.');
    }

    const u = await knex('fw_users').where({ user_id: targetUserId }).first();
    if (u === undefined) {
        throw errValidate('Pengguna tidak ditemukan.');
    }
    await assertManagedUser(knex, targetUserId);

    const raw = await knex.raw(
        `(SELECT gha.module_id AS module_id, gha.action_id AS action_id
          FROM fw_group_has_users AS ghu
          INNER JOIN fw_group_has_actions AS gha ON ghu.group_id = gha.group_id
          WHERE ghu.user_id = ?)
         UNION
         (SELECT module_id, action_id FROM fw_user_has_actions WHERE user_id = ?)`,
        [targetUserId, targetUserId],
    );

    const rows = unwrapPgRows(raw);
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

    const menuByModule = await loadModuleMenuMap(
        knex,
        actions.map((a) => a.module_id),
    );
    const filteredActions = actions.filter((a) => !isDeveloperModule(a.module_id, menuByModule.get(a.module_id)));

    filteredActions.sort((a, b) => {
        const c = a.module_id.localeCompare(b.module_id);
        if (c !== 0) {
            return c;
        }

        return a.action_id.localeCompare(b.action_id);
    });

    return {
        user_id: targetUserId,
        actions: filteredActions,
    };
}

/** Unpack hasil knex.raw (Postgres / driver pg). */
function unwrapPgRows(raw: unknown): Record<string, unknown>[] {
    if (raw !== null && typeof raw === 'object' && 'rows' in (raw as object)) {
        const rows = (raw as { rows: unknown }).rows;
        if (Array.isArray(rows)) {
            return rows.map((r) => ({ ...(r as object) } as Record<string, unknown>));
        }
    }
    if (Array.isArray(raw) && raw[0] !== undefined) {
        const first = raw[0];
        if (Array.isArray(first)) {
            return first.map((r) => ({ ...(r as object) } as Record<string, unknown>));
        }
    }

    return [];
}

/** Simpan override otoritas user (tolak user & modul framework tersembunyi). */
async function userSave(knex: Knex, params: Record<string, unknown>): Promise<Record<string, unknown>> {
    const targetUserId = String(params.user_id ?? '');
    if (targetUserId === '') {
        throw errValidate('Pengguna belum dipilih.');
    }

    const u = await knex('fw_users').where({ user_id: targetUserId }).first();
    if (u === undefined) {
        throw errValidate('Pengguna tidak ditemukan.');
    }
    await assertManagedUser(knex, targetUserId);

    let moduleIds: string[] = [];
    const midRaw = params.module_ids;
    if (Array.isArray(midRaw)) {
        moduleIds = [...new Set(midRaw.map((x) => String(x)).filter((x) => x !== ''))];
    }

    const actionsRaw = params.actions;
    if (!Array.isArray(actionsRaw)) {
        throw errValidate('Daftar hak akses tidak valid.');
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

    const validated = await assertManagedModules(knex, moduleIds, normalizedActions);

    // Pertahankan override modul developer yang sudah ada (tidak dikelola UI modul ini).
    const existingModuleRows = await knex('fw_user_has_modules').where({ user_id: targetUserId }).pluck('module_id');
    const existingActionRows = (await knex('fw_user_has_actions')
        .where({ user_id: targetUserId })
        .select('module_id', 'action_id')) as ActionRow[];
    const menuByModule = await loadModuleMenuMap(knex, [
        ...existingModuleRows.map(String),
        ...existingActionRows.map((a) => String(a.module_id)),
    ]);
    const preservedModuleIds = existingModuleRows
        .map(String)
        .filter((mid) => isDeveloperModule(mid, menuByModule.get(mid)));
    const preservedActions = existingActionRows.filter((a) =>
        isDeveloperModule(a.module_id, menuByModule.get(a.module_id)),
    );

    const finalModuleIds = [...new Set([...validated.moduleIds, ...preservedModuleIds])];
    const finalActions = uniqueActionRows([...validated.actions, ...preservedActions]);

    const now = new Date();
    await knex.transaction(async (trx) => {
        await trx('fw_user_has_modules').where({ user_id: targetUserId }).delete();

        for (const mid of finalModuleIds) {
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

        for (const a of finalActions) {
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

/** Handler modul user-otoritas. */
const userOtoritasModule = {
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

export default userOtoritasModule;
