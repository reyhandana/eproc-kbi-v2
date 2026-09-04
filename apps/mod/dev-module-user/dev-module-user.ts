import type { Knex } from 'knex';
import { escapeLikeFragment } from '../_shared/fwModuleHelpers.js';

type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
    verifyPassword: (plain: string) => Promise<boolean>;
    hashPassword: (plain: string) => Promise<string>;
};

type UserBase = {
    user_id: string;
    username: string;
    nama: string;
    email: string | null;
    isadmin: number;
};

/** Daftar modul aktif untuk pemilih (tanpa `module_id` di payload). */
async function moduleCatalog(knex: Knex, params: Record<string, unknown>): Promise<Record<string, unknown>> {
    const keyword = String(params.keyword ?? '').trim();
    const page = Math.max(Number(params.page ?? 1) || 1, 1);
    let limit = Math.max(Number(params.limit ?? 50) || 50, 1);
    limit = Math.min(limit, 200);

    let q = knex('fw_modules').where({ active: 1 }).orderBy('sort_order').orderBy('name');
    if (keyword !== '') {
        const like = `%${escapeLikeFragment(keyword)}%`;
        q = q.where((b) => {
            void b.where('module_id', 'ilike', like).orWhere('name', 'ilike', like).orWhere('menu', 'ilike', like);
        });
    }

    const countRow = await q.clone().clearOrder().count('* as c').first();
    const total = Number((countRow as Record<string, unknown> | undefined)?.c ?? 0);
    const rows = await q
        .clone()
        .limit(limit)
        .offset((page - 1) * limit)
        .select('module_id', 'name', 'menu', 'icon');

    const result = (rows as Record<string, unknown>[]).map((r) => ({
        module_id: String(r.module_id),
        name: String(r.name ?? ''),
        menu: r.menu ?? null,
        icon: r.icon ?? null,
    }));

    return {
        result,
        total,
        page,
        limit,
        pages: Math.ceil(total / Math.max(limit, 1)),
    };
}

/** Gabungkan baris pengguna dari beberapa sumber akses menjadi satu tabel dengan flag per kanal. */
function mergeUserAccessRows(
    menuDirect: UserBase[],
    actionDirect: UserBase[],
    menuViaGroup: UserBase[],
    actionViaGroup: UserBase[],
): Record<string, unknown>[] {
    const map = new Map<string, Record<string, unknown>>();

    function ensure(u: UserBase): Record<string, unknown> {
        const id = u.user_id;
        let row = map.get(id);
        if (row === undefined) {
            row = {
                user_id: id,
                username: u.username,
                nama: u.nama,
                email: u.email,
                isadmin: u.isadmin,
                menu_direct: false,
                action_direct: false,
                menu_via_group: false,
                action_via_group: false,
            };
            map.set(id, row);
        } else {
            row.username = u.username;
            row.nama = u.nama;
            row.email = u.email;
            row.isadmin = u.isadmin;
        }

        return row;
    }

    for (const u of menuDirect) {
        const row = ensure(u);
        row.menu_direct = true;
    }
    for (const u of actionDirect) {
        const row = ensure(u);
        row.action_direct = true;
    }
    for (const u of menuViaGroup) {
        const row = ensure(u);
        row.menu_via_group = true;
    }
    for (const u of actionViaGroup) {
        const row = ensure(u);
        row.action_via_group = true;
    }

    return [...map.values()].sort((a, b) => String(a.nama).localeCompare(String(b.nama), 'id'));
}

/** Ringkasan grup yang punya akses menu dan/atau action untuk satu modul. */
async function loadGroupsForModule(knex: Knex, moduleId: string): Promise<Record<string, unknown>[]> {
    const rows = await knex('fw_groups as g')
        .where('g.active', 1)
        .where(function groupHasModuleOrAction() {
            void this.whereIn('g.group_id', function subMenu() {
                void this.select('group_id').from('fw_group_has_modules').where({ module_id: moduleId });
            }).orWhereIn('g.group_id', function subAct() {
                void this.select('group_id').from('fw_group_has_actions').where({ module_id: moduleId });
            });
        })
        .select(
            'g.group_id',
            'g.name',
            knex.raw(
                'EXISTS (SELECT 1 FROM fw_group_has_modules ghm WHERE ghm.group_id = g.group_id AND ghm.module_id = ?) AS has_menu',
                [moduleId],
            ),
            knex.raw(
                'EXISTS (SELECT 1 FROM fw_group_has_actions gha WHERE gha.group_id = g.group_id AND gha.module_id = ?) AS has_action',
                [moduleId],
            ),
        )
        .orderBy('g.name');

    return rows as Record<string, unknown>[];
}

/** Pengguna dengan override menu per modul. */
async function loadUsersMenuDirect(knex: Knex, moduleId: string): Promise<UserBase[]> {
    const rows = await knex('fw_user_has_modules as uhm')
        .join('fw_users as u', 'u.user_id', 'uhm.user_id')
        .where('uhm.module_id', moduleId)
        .where('u.active', 1)
        .orderBy('u.nama')
        .select('u.user_id', 'u.username', 'u.nama', 'u.email', 'u.isadmin');

    return rows as UserBase[];
}

/** Pengguna dengan setidaknya satu action langsung pada modul. */
async function loadUsersActionDirect(knex: Knex, moduleId: string): Promise<UserBase[]> {
    const rows = await knex('fw_user_has_actions as uha')
        .join('fw_users as u', 'u.user_id', 'uha.user_id')
        .where('uha.module_id', moduleId)
        .where('u.active', 1)
        .groupBy('u.user_id', 'u.username', 'u.nama', 'u.email', 'u.isadmin')
        .orderBy('u.nama')
        .select('u.user_id', 'u.username', 'u.nama', 'u.email', 'u.isadmin');

    return rows as UserBase[];
}

/** Anggota grup yang punya modul di menu grup (bukan override per user). */
async function loadUsersMenuViaGroup(knex: Knex, moduleId: string): Promise<UserBase[]> {
    const rows = await knex('fw_group_has_users as ghu')
        .join('fw_group_has_modules as ghm', 'ghm.group_id', 'ghu.group_id')
        .where('ghm.module_id', moduleId)
        .join('fw_users as u', 'u.user_id', 'ghu.user_id')
        .where('u.active', 1)
        .groupBy('u.user_id', 'u.username', 'u.nama', 'u.email', 'u.isadmin')
        .orderBy('u.nama')
        .select('u.user_id', 'u.username', 'u.nama', 'u.email', 'u.isadmin');

    return rows as UserBase[];
}

/** Anggota grup yang memperoleh action modul lewat `fw_group_has_actions`. */
async function loadUsersActionViaGroup(knex: Knex, moduleId: string): Promise<UserBase[]> {
    const rows = await knex('fw_group_has_users as ghu')
        .join('fw_group_has_actions as gha', 'gha.group_id', 'ghu.group_id')
        .where('gha.module_id', moduleId)
        .join('fw_users as u', 'u.user_id', 'ghu.user_id')
        .where('u.active', 1)
        .groupBy('u.user_id', 'u.username', 'u.nama', 'u.email', 'u.isadmin')
        .orderBy('u.nama')
        .select('u.user_id', 'u.username', 'u.nama', 'u.email', 'u.isadmin');

    return rows as UserBase[];
}

/** Laporan akses RBAC + menu untuk satu `module_id`. */
async function moduleAccessReport(knex: Knex, moduleId: string): Promise<Record<string, unknown>> {
    const mod = await knex('fw_modules').where({ module_id: moduleId }).first();
    if (mod === undefined) {
        throw new Error('ERR_VALIDATE_422: module_id tidak ditemukan');
    }

    const m = mod as Record<string, unknown>;

    const [groups, um, ua, umg, uag] = await Promise.all([
        loadGroupsForModule(knex, moduleId),
        loadUsersMenuDirect(knex, moduleId),
        loadUsersActionDirect(knex, moduleId),
        loadUsersMenuViaGroup(knex, moduleId),
        loadUsersActionViaGroup(knex, moduleId),
    ]);

    const usersMerged = mergeUserAccessRows(um, ua, umg, uag);

    return {
        module: {
            module_id: String(m.module_id),
            name: String(m.name ?? ''),
            menu: m.menu ?? null,
            active: m.active,
            description: m.description ?? null,
        },
        groups,
        users: usersMerged,
        /** Jumlah action terdaftar di `fw_actions` untuk modul ini (referensi). */
        actions_count: await knex('fw_actions').where({ module_id: moduleId }).count('* as c').first().then((r) => {
            return Number((r as Record<string, unknown> | undefined)?.c ?? 0);
        }),
    };
}

/** Payload `data.list`: katalog modul (tanpa `module_id`) atau laporan akses (dengan `module_id`). */
async function dataList(knex: Knex, params: Record<string, unknown>): Promise<Record<string, unknown>> {
    const moduleId = String(params.module_id ?? '').trim();
    if (moduleId === '') {
        return moduleCatalog(knex, params);
    }

    return moduleAccessReport(knex, moduleId);
}

const devModuleUserModule = {
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);

        const key = `${option}.${action}`;
        if (key === 'data.list') {
            return dataList(knex, params);
        }

        throw new Error(`ERR_ACTION_404: ${actionId}`);
    },
};

export default devModuleUserModule;
