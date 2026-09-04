/**
 * Modul dev-user-group-management — API Node sepenuhnya terisolasi.
 * Hanya bergantung pada framework (Knex ctx, authorize, hashPassword) + helper lokal.
 * Tidak mengimpor modul lain atau apps/mod/_shared.
 */
import type { Knex } from 'knex';
import {
    escapeLikeFragment,
    errValidate,
    firstLoadModuleFromGroupMeta,
    formatFwModuleDisplayName,
    generateUniqueUserId,
    groupMetaJsonForColumn,
    listResponse,
    normalizeGroupColor,
    normalizeMeta,
    nullableString,
    param01To10,
    parseGroupIds,
    parsePageLimit,
    resolveGroupMetaForWrite,
    slugifyGroupId,
    trim,
    userSelectColumns,
} from './helpers.js';

/** Konteks dispatcher FW-Integra untuk handler modul. */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
    verifyPassword: (plain: string) => Promise<boolean>;
    hashPassword: (plain: string) => Promise<string>;
};

/** Status akun: 1 aktif, 0 nonaktif; "pending"; "admin" = isadmin. */
function parseActiveFilter(raw: unknown): number | 'pending' | 'admin' | null {
    if (raw === null || raw === undefined || raw === '' || raw === 'all' || raw === 'semua') {
        return null;
    }
    if (raw === 'pending' || raw === 'menunggu') {
        return 'pending';
    }
    if (raw === 'admin' || raw === 'administrator') {
        return 'admin';
    }
    if (raw === 1 || raw === '1' || raw === true || raw === 'aktif') {
        return 1;
    }
    if (raw === 0 || raw === '0' || raw === false || raw === 'nonaktif') {
        return 0;
    }

    return null;
}

/** Arah sort: PrimeVue 1/-1 atau asc/desc. */
function parseSortDir(raw: unknown): 'asc' | 'desc' {
    if (
        raw === -1
        || raw === '-1'
        || String(raw ?? '').toLowerCase() === 'desc'
    ) {
        return 'desc';
    }
    return 'asc';
}

/** Filter tri-state: ada / kosong / semua (null). */
function parsePresenceFilter(raw: unknown): 'yes' | 'no' | null {
    if (raw === null || raw === undefined || raw === '' || raw === 'all' || raw === 'semua') {
        return null;
    }
    const s = String(raw).toLowerCase();
    if (s === 'yes' || s === '1' || s === 'true' || s === 'ada' || s === 'ever' || s === 'has') {
        return 'yes';
    }
    if (s === 'no' || s === '0' || s === 'false' || s === 'kosong' || s === 'never' || s === 'empty') {
        return 'no';
    }
    return null;
}

/** Kolom sort user (whitelist). */
function resolveUserSort(fieldRaw: unknown): { kind: 'col'; col: string } | { kind: 'status' } {
    const f = String(fieldRaw ?? 'nama').toLowerCase();
    if (f === 'username') return { kind: 'col', col: 'u.username' };
    if (f === 'last_login' || f === 'terakhir_login') return { kind: 'col', col: 'u.last_login' };
    if (f === 'status' || f === 'status_key' || f === 'status_label') return { kind: 'status' };
    return { kind: 'col', col: 'u.nama' };
}

/** Kolom sort group (whitelist). */
function resolveGroupSort(fieldRaw: unknown): 'name' | 'level' | 'active' | 'members' {
    const f = String(fieldRaw ?? 'name').toLowerCase();
    if (f === 'level') return 'level';
    if (f === 'status' || f === 'active' || f === 'status_label') return 'active';
    if (f === 'members' || f === 'member') return 'members';
    return 'name';
}

/** Ambil grup yang diikuti satu user. */
async function loadUserGroups(knex: Knex, userId: string) {
    const rows = await knex('fw_group_has_users as ghu')
        .join('fw_groups as g', 'ghu.group_id', 'g.group_id')
        .where('ghu.user_id', userId)
        .select('g.group_id', 'g.name', 'g.level', 'g.active', 'g.color')
        .orderBy('g.level', 'desc')
        .orderBy('g.name');

    // Field eksplisit (bukan ...Record) agar return type punya group_id/name, bukan hanya color.
    return rows.map((r: Record<string, unknown>) => ({
        group_id: String(r.group_id ?? ''),
        name: String(r.name ?? ''),
        level: Number(r.level ?? 0),
        active: Number(r.active ?? 0),
        color: normalizeGroupColor(r.color),
    }));
}

/** Ringkasan KPI kartu atas (total / aktif / group / admin). */
async function statsSummary(knex: Knex) {
    const totalRow = await knex('fw_users').count({ c: '*' }).first();
    const aktifRow = await knex('fw_users').where({ active: 1 }).count({ c: '*' }).first();
    const groupRow = await knex('fw_groups').count({ c: '*' }).first();
    const adminRow = await knex('fw_users').where({ isadmin: 1 }).count({ c: '*' }).first();
    const pendingRow = await knex('fw_users')
        .where({ active: 0 })
        .whereNull('last_login')
        .count({ c: '*' })
        .first();

    const total = Number((totalRow as Record<string, unknown> | undefined)?.c ?? 0);
    const aktif = Number((aktifRow as Record<string, unknown> | undefined)?.c ?? 0);
    const groups = Number((groupRow as Record<string, unknown> | undefined)?.c ?? 0);
    const admin = Number((adminRow as Record<string, unknown> | undefined)?.c ?? 0);
    const pending = Number((pendingRow as Record<string, unknown> | undefined)?.c ?? 0);
    const aktifPct = total > 0 ? Math.round((aktif / total) * 1000) / 10 : 0;
    const adminPct = total > 0 ? Math.round((admin / total) * 1000) / 10 : 0;

    return {
        total_user: total,
        user_aktif: aktif,
        user_aktif_pct: aktifPct,
        total_group: groups,
        total_admin: admin,
        admin_pct: adminPct,
        menunggu_aktivasi: pending,
    };
}

/** Alias minimal action `data_list` — mengembalikan statistik. */
async function dataList(knex: Knex) {
    return statsSummary(knex);
}

/** Daftar user paginasi + filter/sort server-side. */
async function userList(knex: Knex, params: Record<string, unknown>) {
    const { page, limit, offset } = parsePageLimit(params, 25);
    const keyword = trim(params.keyword);
    const groupIds = parseGroupIds(params.group_id ?? params.group_ids);
    const activeFilter = parseActiveFilter(params.active ?? params.status);
    const hasEmail = parsePresenceFilter(params.has_email ?? params.email_presence);
    const loginState = parsePresenceFilter(params.login_state ?? params.has_login);
    const sortDir = parseSortDir(params.sortOrder ?? params.sort_order);
    const userSort = resolveUserSort(params.sortField ?? params.sort_field);

    let base = knex('fw_users as u');

    if (activeFilter === 'admin') {
        base = base.where('u.isadmin', 1);
    } else if (activeFilter === 'pending') {
        base = base.where('u.active', 0).whereNull('u.last_login');
    } else if (activeFilter === 0 || activeFilter === 1) {
        base = base.where('u.active', activeFilter);
    }

    if (params.isadmin === 0 || params.isadmin === '0' || params.isadmin === 1 || params.isadmin === '1') {
        base = base.where('u.isadmin', Number(params.isadmin));
    }

    if (hasEmail === 'yes') {
        base = base.whereNotNull('u.email').andWhere('u.email', '<>', '');
    } else if (hasEmail === 'no') {
        base = base.where(function emailEmpty() {
            void this.whereNull('u.email').orWhere('u.email', '');
        });
    }

    if (loginState === 'yes') {
        base = base.whereNotNull('u.last_login');
    } else if (loginState === 'no') {
        base = base.whereNull('u.last_login');
    }

    if (keyword !== '') {
        const like = `%${escapeLikeFragment(keyword)}%`;
        base = base.where(function keywordFilter() {
            void this.where('u.nama', 'ilike', like)
                .orWhere('u.username', 'ilike', like)
                .orWhere('u.email', 'ilike', like)
                .orWhere('u.no_hp', 'ilike', like);
        });
    }

    if (groupIds.length > 0) {
        base = base.whereIn('u.user_id', (b) => {
            void b.from('fw_group_has_users').select('user_id').whereIn('group_id', groupIds);
        });
    }

    const countRow = await base.clone().clearOrder().count({ c: '*' }).first();
    const total = Number((countRow as Record<string, unknown> | undefined)?.c ?? 0);

    let listQ = base.clone().select(userSelectColumns('u'));
    if (userSort.kind === 'status') {
        // Aktif > Menunggu > Nonaktif agar arah sort konsisten di UI.
        listQ = listQ.orderByRaw(
            `CASE WHEN u.active = 1 THEN 2 WHEN u.active = 0 AND u.last_login IS NULL THEN 1 ELSE 0 END ${sortDir}`,
        );
        listQ = listQ.orderBy('u.nama', 'asc');
    } else {
        listQ = listQ.orderBy(userSort.col, sortDir).orderBy('u.nama', 'asc');
    }

    const rows = await listQ.limit(limit).offset(offset);

    const items: Record<string, unknown>[] = [];
    for (const row of rows) {
        const u = row as Record<string, unknown>;
        const uid = String(u.user_id ?? '');
        const groups = await loadUserGroups(knex, uid);
        const active = Number(u.active ?? 0);
        const lastLogin = u.last_login;
        let status_label = 'Nonaktif';
        let status_key = 'nonaktif';
        if (active === 1) {
            status_label = 'Aktif';
            status_key = 'aktif';
        } else if (lastLogin === null || lastLogin === undefined) {
            status_label = 'Menunggu';
            status_key = 'pending';
        }

        items.push({
            ...u,
            groups,
            group_names: groups.map((g: { name: string }) => g.name).join(', '),
            status_label,
            status_key,
        });
    }

    return listResponse(items, total, page, limit);
}

/** Detail satu user + daftar group_id keanggotaan. */
async function userGet(knex: Knex, params: Record<string, unknown>) {
    const userId = trim(params.user_id);
    if (userId === '') {
        errValidate('Pengguna belum dipilih.');
    }

    const row = await knex('fw_users as u').where('u.user_id', userId).select(userSelectColumns('u')).first();
    if (row === undefined) {
        errValidate('Pengguna tidak ditemukan.');
    }

    const u = row as Record<string, unknown>;
    const groups = await loadUserGroups(knex, userId);

    return {
        ...u,
        groups,
        group_ids: groups.map((g: { group_id: string }) => g.group_id),
    };
}

/** Sinkron keanggotaan group user (hapus lalu insert ulang). */
async function syncUserGroups(knex: Knex, userId: string, groupIds: string[]) {
    await knex('fw_group_has_users').where({ user_id: userId }).delete();
    const now = new Date();
    const unique = [...new Set(groupIds.filter((id) => id !== ''))];
    if (unique.length === 0) {
        return;
    }
    await knex('fw_group_has_users').insert(
        unique.map((group_id) => ({
            group_id,
            user_id: userId,
            created_at: now,
            updated_at: now,
        })),
    );
}

/** Tambah atau ubah user (+ opsional password, group, meta, param). */
async function userUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    let userId = trim(params.user_id);
    const password = String(params.password ?? '');
    const groupIds = parseGroupIds(params.group_ids ?? params.group_id);
    const meta = 'meta' in params ? normalizeMeta(params.meta) : undefined;
    const metaJson = meta === undefined ? undefined : meta === null ? null : JSON.stringify(meta);

    if (userId === '') {
        if (password === '') {
            errValidate('Kata sandi wajib diisi untuk pengguna baru.');
        }
        if (password.length < 6) {
            errValidate('Kata sandi minimal 6 karakter.');
        }

        const username = trim(params.username);
        if (username === '') {
            errValidate('Username wajib diisi.');
        }
        if (trim(params.nama) === '') {
            errValidate('Nama lengkap wajib diisi.');
        }

        const taken = await knex('fw_users').where({ username }).first();
        if (taken !== undefined) {
            errValidate('Username sudah dipakai.');
        }

        userId = await generateUniqueUserId(knex);
        const hashed = await ctx.hashPassword(password);
        const p01 = param01To10(params);

        await knex('fw_users').insert({
            user_id: userId,
            username,
            password: hashed,
            nama: trim(params.nama) || username,
            email: nullableString(params.email),
            no_hp: nullableString(params.no_hp),
            nik: nullableString(params.nik),
            avatar: nullableString(params.avatar),
            meta: metaJson ?? null,
            ...p01,
            active: Number(params.active ?? 1),
            isadmin: Number(params.isadmin ?? 0),
            created_at: new Date(),
            updated_at: new Date(),
            tgl_input: new Date(),
            user_input: ctx.userId,
        });

        if ('group_ids' in params || 'group_id' in params) {
            await syncUserGroups(knex, userId, groupIds);
        }

        return { result: { user_id: userId, ok: true }, message: 'Pengguna berhasil ditambahkan.' };
    }

    const existing = await knex('fw_users').where({ user_id: userId }).first();
    if (existing === undefined) {
        errValidate('Pengguna tidak ditemukan.');
    }
    const u = existing as Record<string, unknown>;

    const newUsername = trim(params.username) || String(u.username ?? '');
    if (newUsername !== String(u.username)) {
        const taken = await knex('fw_users').where({ username: newUsername }).whereNot({ user_id: userId }).first();
        if (taken !== undefined) {
            errValidate('Username sudah dipakai.');
        }
    }

    const resolvedMetaJson =
        metaJson !== undefined
            ? metaJson
            : u.meta === null || u.meta === undefined
              ? null
              : typeof u.meta === 'string'
                ? u.meta
                : JSON.stringify(u.meta);

    const data: Record<string, unknown> = {
        username: newUsername,
        nama: trim(params.nama) || u.nama,
        email: 'email' in params ? nullableString(params.email) : u.email,
        no_hp: 'no_hp' in params ? nullableString(params.no_hp) : u.no_hp,
        nik: 'nik' in params ? nullableString(params.nik) : u.nik,
        avatar: 'avatar' in params ? nullableString(params.avatar) : u.avatar,
        meta: resolvedMetaJson,
        active: 'active' in params ? Number(params.active) : u.active,
        isadmin: 'isadmin' in params ? Number(params.isadmin) : u.isadmin,
        ...param01To10(params, u),
        updated_at: new Date(),
        tgl_update: new Date(),
        user_update: ctx.userId,
    };

    if (password !== '') {
        if (password.length < 6) {
            errValidate('Kata sandi minimal 6 karakter.');
        }
        data.password = await ctx.hashPassword(password);
    }

    await knex('fw_users').where({ user_id: userId }).update(data);

    if ('group_ids' in params || 'group_id' in params) {
        await syncUserGroups(knex, userId, groupIds);
    }

    return { result: { user_id: userId, ok: true, avatar: data.avatar ?? u.avatar }, message: 'Data pengguna berhasil disimpan.' };
}

/** Nonaktifkan user (soft delete via active=0). */
async function userDelete(knex: Knex, params: Record<string, unknown>) {
    const userId = trim(params.user_id);
    if (userId === '') {
        errValidate('Pengguna belum dipilih.');
    }

    const count = await knex('fw_users').where({ user_id: userId }).update({
        active: 0,
        updated_at: new Date(),
    });
    if (count === 0) {
        errValidate('Pengguna tidak ditemukan.');
    }

    return { result: { ok: true, deleted: true }, message: 'Pengguna dinonaktifkan.' };
}

/** Aktifkan kembali user. */
async function userActivate(knex: Knex, params: Record<string, unknown>) {
    const userId = trim(params.user_id);
    if (userId === '') {
        errValidate('Pengguna belum dipilih.');
    }

    const count = await knex('fw_users').where({ user_id: userId }).update({
        active: 1,
        updated_at: new Date(),
    });
    if (count === 0) {
        errValidate('Pengguna tidak ditemukan.');
    }

    return { result: { ok: true }, message: 'Pengguna diaktifkan.' };
}

/** Set keanggotaan group dari panel detail. */
async function userSetGroups(knex: Knex, params: Record<string, unknown>) {
    const userId = trim(params.user_id);
    if (userId === '') {
        errValidate('Pengguna belum dipilih.');
    }
    const existing = await knex('fw_users').where({ user_id: userId }).first();
    if (existing === undefined) {
        errValidate('Pengguna tidak ditemukan.');
    }

    const groupIds = parseGroupIds(params.group_ids ?? params.group_id);
    await syncUserGroups(knex, userId, groupIds);

    return { result: { ok: true, group_ids: groupIds }, message: 'Keanggotaan group diperbarui.' };
}

/** Ekspor CSV semua user (atau hasil filter ringan). */
async function userExport(knex: Knex, params: Record<string, unknown>) {
    const keyword = trim(params.keyword);
    let base = knex('fw_users as u').orderBy('u.nama');
    if (keyword !== '') {
        const like = `%${escapeLikeFragment(keyword)}%`;
        base = base.where(function exportKeyword() {
            void this.where('u.nama', 'ilike', like)
                .orWhere('u.username', 'ilike', like)
                .orWhere('u.email', 'ilike', like);
        });
    }

    const rows = await base.select(userSelectColumns('u')).limit(5000);
    const lines = ['user_id,username,nama,email,no_hp,active,last_login,groups'];
    for (const row of rows) {
        const u = row as Record<string, unknown>;
        const groups = await loadUserGroups(knex, String(u.user_id));
        const groupNames = groups.map((g: { name: string }) => g.name).join('|');
        const cells = [
            u.user_id,
            u.username,
            u.nama,
            u.email,
            u.no_hp,
            u.active,
            u.last_login,
            groupNames,
        ].map((v) => {
            const s = v === null || v === undefined ? '' : String(v);
            return `"${s.replace(/"/g, '""')}"`;
        });
        lines.push(cells.join(','));
    }

    return {
        result: {
            filename: `users-export-${new Date().toISOString().slice(0, 10)}.csv`,
            content: lines.join('\n'),
            mime: 'text/csv;charset=utf-8',
        },
        message: 'Ekspor siap diunduh.',
    };
}

/** Daftar group + jumlah anggota. */
async function groupList(knex: Knex, params: Record<string, unknown>) {
    const { page, limit, offset } = parsePageLimit(params, 25);
    const keyword = trim(params.keyword);
    const activeFilter = parseActiveFilter(params.active ?? params.status);
    const membersPresence = parsePresenceFilter(params.members ?? params.has_members);
    const sortDir = parseSortDir(params.sortOrder ?? params.sort_order);
    const groupSort = resolveGroupSort(params.sortField ?? params.sort_field);

    let levelFilter: number | null = null;
    if (params.level !== null && params.level !== undefined && params.level !== '') {
        const n = Number(params.level);
        if (Number.isFinite(n)) levelFilter = n;
    }

    let base = knex('fw_groups as g');
    if (keyword !== '') {
        const like = `%${escapeLikeFragment(keyword)}%`;
        base = base.where(function groupKeyword() {
            void this.where('g.name', 'ilike', like)
                .orWhere('g.description', 'ilike', like)
                .orWhere('g.group_id', 'ilike', like);
        });
    }

    if (activeFilter === 0 || activeFilter === 1) {
        base = base.where('g.active', activeFilter);
    }

    if (levelFilter !== null) {
        base = base.where('g.level', levelFilter);
    }

    if (membersPresence === 'yes') {
        base = base.whereExists(function hasMembers() {
            void this.select(knex.raw('1'))
                .from('fw_group_has_users as ghu')
                .whereRaw('ghu.group_id = g.group_id');
        });
    } else if (membersPresence === 'no') {
        base = base.whereNotExists(function noMembers() {
            void this.select(knex.raw('1'))
                .from('fw_group_has_users as ghu')
                .whereRaw('ghu.group_id = g.group_id');
        });
    }

    const countRow = await base.clone().clearOrder().count({ c: '*' }).first();
    const total = Number((countRow as Record<string, unknown> | undefined)?.c ?? 0);

    let listQ = base.clone().select(
        'g.group_id',
        'g.name',
        'g.description',
        'g.level',
        'g.active',
        'g.color',
        'g.meta',
        'g.created_at',
        'g.updated_at',
        knex.raw(
            '(SELECT COUNT(*)::int FROM fw_group_has_users ghu WHERE ghu.group_id = g.group_id) as members',
        ),
    );

    if (groupSort === 'members') {
        listQ = listQ.orderBy('members', sortDir).orderBy('g.name', 'asc');
    } else if (groupSort === 'level') {
        listQ = listQ.orderBy('g.level', sortDir).orderBy('g.name', 'asc');
    } else if (groupSort === 'active') {
        listQ = listQ.orderBy('g.active', sortDir).orderBy('g.name', 'asc');
    } else {
        listQ = listQ.orderBy('g.name', sortDir).orderBy('g.level', 'desc');
    }

    const groups = await listQ.limit(limit).offset(offset);

    const out: Record<string, unknown>[] = [];
    for (const g of groups) {
        const row = g as Record<string, unknown>;
        const meta = normalizeMeta(row.meta);
        out.push({
            ...row,
            meta,
            first_load_module: firstLoadModuleFromGroupMeta(meta),
            color: normalizeGroupColor(row.color),
            members: Number(row.members ?? 0),
            status_label: Number(row.active) === 1 ? 'Aktif' : 'Nonaktif',
        });
    }

    return listResponse(out, total, page, limit);
}

/** Tambah group baru. */
async function groupInsert(knex: Knex, params: Record<string, unknown>) {
    const name = trim(params.name);
    if (name === '') {
        errValidate('Nama group wajib diisi.');
    }

    let groupId = trim(params.group_id) || slugifyGroupId(name);
    if (groupId === '') {
        errValidate('Identitas group tidak valid.');
    }

    const exists = await knex('fw_groups').where({ group_id: groupId }).first();
    if (exists !== undefined) {
        errValidate('Group dengan identitas tersebut sudah ada.');
    }

    const meta = resolveGroupMetaForWrite(params);

    await knex('fw_groups').insert({
        group_id: groupId,
        name,
        description: nullableString(params.description) ?? '',
        level: Number(params.level ?? 0),
        active: Number(params.active ?? 1),
        color: normalizeGroupColor(params.color),
        meta: groupMetaJsonForColumn(meta),
        created_at: new Date(),
        updated_at: new Date(),
    });

    return { result: { group_id: groupId, ok: true }, message: 'Group berhasil ditambahkan.' };
}

/** Ubah data group. */
async function groupUpdate(knex: Knex, params: Record<string, unknown>) {
    const groupId = trim(params.group_id);
    if (groupId === '') {
        errValidate('Group belum dipilih.');
    }

    const existing = await knex('fw_groups').where({ group_id: groupId }).first();
    if (existing === undefined) {
        errValidate('Group tidak ditemukan.');
    }
    const g = existing as Record<string, unknown>;
    const existingMeta = normalizeMeta(g.meta);
    const meta = resolveGroupMetaForWrite(params, existingMeta);

    await knex('fw_groups')
        .where({ group_id: groupId })
        .update({
            name: trim(params.name) || g.name,
            description: 'description' in params ? (nullableString(params.description) ?? '') : g.description,
            level: 'level' in params ? Number(params.level) : g.level,
            active: 'active' in params ? Number(params.active) : g.active,
            color: 'color' in params ? normalizeGroupColor(params.color, normalizeGroupColor(g.color)) : g.color,
            meta: groupMetaJsonForColumn(meta),
            updated_at: new Date(),
        });

    return { result: { group_id: groupId, ok: true }, message: 'Group berhasil disimpan.' };
}

/** Hapus group (+ relasi anggota). */
async function groupDelete(knex: Knex, params: Record<string, unknown>) {
    const groupId = trim(params.group_id);
    if (groupId === '') {
        errValidate('Group belum dipilih.');
    }
    if (groupId === 'developer') {
        errValidate('Group sistem tidak dapat dihapus.');
    }

    await knex('fw_group_has_users').where({ group_id: groupId }).delete();
    await knex('fw_group_has_actions').where({ group_id: groupId }).delete();
    await knex('fw_group_has_modules').where({ group_id: groupId }).delete();
    const count = await knex('fw_groups').where({ group_id: groupId }).delete();
    if (count === 0) {
        errValidate('Group tidak ditemukan.');
    }

    return { result: { ok: true, deleted: true }, message: 'Group dihapus.' };
}

/** Daftar modul + flag apakah group punya akses (untuk Kelola Hak Akses). */
async function groupModulesList(knex: Knex, params: Record<string, unknown>) {
    const groupId = trim(params.group_id);
    if (groupId === '') {
        errValidate('Group belum dipilih.');
    }

    const modules = await knex('fw_modules')
        .where({ active: 1 })
        .orderBy('sort_order')
        .orderBy('name')
        .select('module_id', 'name', 'description', 'icon');

    const owned = await knex('fw_group_has_modules').where({ group_id: groupId }).select('module_id');
    const ownedSet = new Set(owned.map((r: { module_id: string }) => r.module_id));

    return modules.map((m: Record<string, unknown>) => ({
        module_id: m.module_id,
        name: m.name,
        description: m.description,
        icon: m.icon,
        granted: ownedSet.has(String(m.module_id)),
    }));
}

/** Simpan akses modul group (fw_group_has_modules) + semua action modul terkait. */
async function groupModulesSave(knex: Knex, params: Record<string, unknown>) {
    const groupId = trim(params.group_id);
    if (groupId === '') {
        errValidate('Group belum dipilih.');
    }

    const moduleIds = parseGroupIds(params.module_ids);
    const now = new Date();

    await knex.transaction(async (trx) => {
        await trx('fw_group_has_modules').where({ group_id: groupId }).delete();
        await trx('fw_group_has_actions').where({ group_id: groupId }).delete();

        if (moduleIds.length === 0) {
            return;
        }

        await trx('fw_group_has_modules').insert(
            moduleIds.map((module_id) => ({
                group_id: groupId,
                module_id,
                created_at: now,
                updated_at: now,
            })),
        );

        const actions = await trx('fw_actions').whereIn('module_id', moduleIds).select('module_id', 'action_id');
        if (actions.length > 0) {
            await trx('fw_group_has_actions').insert(
                actions.map((a: { module_id: string; action_id: string }) => ({
                    group_id: groupId,
                    module_id: a.module_id,
                    action_id: a.action_id,
                    created_at: now,
                    updated_at: now,
                })),
            );
        }
    });

    return { result: { ok: true, module_ids: moduleIds }, message: 'Hak akses group disimpan.' };
}

/**
 * Ringkas otoritas group: modul + action dari fw_group_has_*.
 * Digunakan modal kolom Otoritas di tabel group.
 */
async function groupOtoritas(knex: Knex, params: Record<string, unknown>) {
    const groupId = trim(params.group_id);
    if (groupId === '') {
        errValidate('Group belum dipilih.');
    }

    const g = await knex('fw_groups').where({ group_id: groupId }).first();
    if (g === undefined) {
        errValidate('Group tidak ditemukan.');
    }
    const group = g as Record<string, unknown>;

    const moduleRows = await knex('fw_group_has_modules as ghm')
        .leftJoin('fw_modules as m', 'm.module_id', 'ghm.module_id')
        .where('ghm.group_id', groupId)
        .select('ghm.module_id', 'm.name', 'm.icon', 'm.description')
        .orderBy('m.sort_order')
        .orderBy('m.name');

    const actionRows = await knex('fw_group_has_actions as gha')
        .leftJoin('fw_actions as a', function joinActions() {
            void this.on('a.module_id', '=', 'gha.module_id').andOn('a.action_id', '=', 'gha.action_id');
        })
        .leftJoin('fw_modules as m', 'm.module_id', 'gha.module_id')
        .where('gha.group_id', groupId)
        .select(
            'gha.module_id',
            'gha.action_id',
            'a.description as action_description',
            'm.name as module_name',
            'm.icon as module_icon',
        )
        .orderBy('gha.module_id')
        .orderBy('gha.action_id');

    const byModule = new Map<string, Record<string, unknown>>();

    for (const row of moduleRows) {
        const r = row as Record<string, unknown>;
        const mid = String(r.module_id ?? '');
        if (!mid || byModule.has(mid)) continue;
        byModule.set(mid, {
            module_id: mid,
            name: r.name || mid,
            icon: r.icon || '',
            description: r.description || '',
            actions: [] as Record<string, unknown>[],
        });
    }

    for (const row of actionRows) {
        const r = row as Record<string, unknown>;
        const mid = String(r.module_id ?? '');
        if (!mid) continue;
        if (!byModule.has(mid)) {
            byModule.set(mid, {
                module_id: mid,
                name: r.module_name || mid,
                icon: r.module_icon || '',
                description: '',
                actions: [],
            });
        }
        const mod = byModule.get(mid)!;
        const actions = mod.actions as Record<string, unknown>[];
        actions.push({
            action_id: String(r.action_id ?? ''),
            description: r.action_description || String(r.action_id ?? ''),
        });
    }

    const modules = [...byModule.values()].sort((a, b) =>
        String(a.name).localeCompare(String(b.name), 'id'),
    );
    const actionCount = modules.reduce(
        (n, m) => n + ((m.actions as unknown[])?.length ?? 0),
        0,
    );

    return {
        subject: {
            type: 'group',
            id: groupId,
            name: group.name || groupId,
            color: normalizeGroupColor(group.color),
        },
        modules,
        module_count: modules.length,
        action_count: actionCount,
        isadmin: false,
    };
}

/**
 * Ringkas otoritas efektif user: union group + override user (+ flag isadmin).
 */
async function userOtoritas(knex: Knex, params: Record<string, unknown>) {
    const userId = trim(params.user_id);
    if (userId === '') {
        errValidate('Pengguna belum dipilih.');
    }

    const u = await knex('fw_users').where({ user_id: userId }).first();
    if (u === undefined) {
        errValidate('Pengguna tidak ditemukan.');
    }
    const user = u as Record<string, unknown>;
    const isAdmin = Number(user.isadmin ?? 0) === 1;

    if (isAdmin) {
        return {
            subject: {
                type: 'user',
                id: userId,
                name: user.nama || user.username || userId,
                username: user.username || '',
            },
            modules: [],
            module_count: 0,
            action_count: 0,
            isadmin: true,
            note: 'Admin framework — akses penuh ke semua modul dan action.',
        };
    }

    const memberGroups = await loadUserGroups(knex, userId);
    const groupIds = memberGroups.map((g: { group_id: string }) => String(g.group_id));
    const groupNameById = new Map(
        memberGroups.map((g: { group_id: string; name: string }) => [String(g.group_id), String(g.name)]),
    );

    /** Map module_id → { meta, actions: Map action_id → sources[] } */
    const byModule = new Map<string, {
        module_id: string;
        name: string;
        icon: string;
        description: string;
        actions: Map<string, { action_id: string; description: string; sources: string[] }>;
    }>();

    /** Pastikan entry modul ada di map. */
    function ensureModule(mid: string, name?: unknown, icon?: unknown, description?: unknown) {
        if (!byModule.has(mid)) {
            byModule.set(mid, {
                module_id: mid,
                name: String(name || mid),
                icon: String(icon || ''),
                description: String(description || ''),
                actions: new Map(),
            });
        } else {
            const cur = byModule.get(mid)!;
            if (name && (!cur.name || cur.name === mid)) cur.name = String(name);
            if (icon && !cur.icon) cur.icon = String(icon);
            if (description && !cur.description) cur.description = String(description);
        }
        return byModule.get(mid)!;
    }

    /** Tambah action dengan sumber (group / override). */
    function addAction(
        mid: string,
        actionId: string,
        description: unknown,
        source: string,
        moduleName?: unknown,
        moduleIcon?: unknown,
    ) {
        const mod = ensureModule(mid, moduleName, moduleIcon);
        const existing = mod.actions.get(actionId);
        if (existing) {
            if (!existing.sources.includes(source)) existing.sources.push(source);
            if (description && !existing.description) existing.description = String(description);
        } else {
            mod.actions.set(actionId, {
                action_id: actionId,
                description: String(description || actionId),
                sources: [source],
            });
        }
    }

    if (groupIds.length > 0) {
        const gModules = await knex('fw_group_has_modules as ghm')
            .leftJoin('fw_modules as m', 'm.module_id', 'ghm.module_id')
            .whereIn('ghm.group_id', groupIds)
            .select('ghm.group_id', 'ghm.module_id', 'm.name', 'm.icon', 'm.description');
        for (const row of gModules) {
            const r = row as Record<string, unknown>;
            const mid = String(r.module_id ?? '');
            if (!mid) continue;
            ensureModule(mid, r.name, r.icon, r.description);
        }

        const gActions = await knex('fw_group_has_actions as gha')
            .leftJoin('fw_actions as a', function joinActions() {
                void this.on('a.module_id', '=', 'gha.module_id').andOn('a.action_id', '=', 'gha.action_id');
            })
            .leftJoin('fw_modules as m', 'm.module_id', 'gha.module_id')
            .whereIn('gha.group_id', groupIds)
            .select(
                'gha.group_id',
                'gha.module_id',
                'gha.action_id',
                'a.description as action_description',
                'm.name as module_name',
                'm.icon as module_icon',
            );
        for (const row of gActions) {
            const r = row as Record<string, unknown>;
            const mid = String(r.module_id ?? '');
            const aid = String(r.action_id ?? '');
            if (!mid || !aid) continue;
            const gid = String(r.group_id ?? '');
            const gName = groupNameById.get(gid) || gid;
            addAction(mid, aid, r.action_description, `Group: ${gName}`, r.module_name, r.module_icon);
        }
    }

    const uModules = await knex('fw_user_has_modules as uhm')
        .leftJoin('fw_modules as m', 'm.module_id', 'uhm.module_id')
        .where('uhm.user_id', userId)
        .select('uhm.module_id', 'm.name', 'm.icon', 'm.description');
    for (const row of uModules) {
        const r = row as Record<string, unknown>;
        const mid = String(r.module_id ?? '');
        if (!mid) continue;
        ensureModule(mid, r.name, r.icon, r.description);
    }

    const uActions = await knex('fw_user_has_actions as uha')
        .leftJoin('fw_actions as a', function joinActions() {
            void this.on('a.module_id', '=', 'uha.module_id').andOn('a.action_id', '=', 'uha.action_id');
        })
        .leftJoin('fw_modules as m', 'm.module_id', 'uha.module_id')
        .where('uha.user_id', userId)
        .select(
            'uha.module_id',
            'uha.action_id',
            'a.description as action_description',
            'm.name as module_name',
            'm.icon as module_icon',
        );
    for (const row of uActions) {
        const r = row as Record<string, unknown>;
        const mid = String(r.module_id ?? '');
        const aid = String(r.action_id ?? '');
        if (!mid || !aid) continue;
        addAction(mid, aid, r.action_description, 'Override user', r.module_name, r.module_icon);
    }

    const modules = [...byModule.values()]
        .map((m) => ({
            module_id: m.module_id,
            name: m.name,
            icon: m.icon,
            description: m.description,
            actions: [...m.actions.values()].sort((a, b) => a.action_id.localeCompare(b.action_id)),
        }))
        .sort((a, b) => a.name.localeCompare(b.name, 'id'));

    const actionCount = modules.reduce((n, m) => n + m.actions.length, 0);

    return {
        subject: {
            type: 'user',
            id: userId,
            name: user.nama || user.username || userId,
            username: user.username || '',
        },
        groups: memberGroups.map((g: { group_id: string; name: string; color?: string }) => ({
            group_id: g.group_id,
            name: g.name,
            color: normalizeGroupColor(g.color),
        })),
        modules,
        module_count: modules.length,
        action_count: actionCount,
        isadmin: false,
        note: null,
    };
}

/**
 * Picklist modul untuk First Load (param10).
 * Sumber: union modul dari group_ids (+ user override) yang aktif di fw_modules.
 * Juga dari fw_group_has_actions (module_id distinct) agar selaras otoritas aksi.
 * Admin framework: semua modul aktif.
 */
async function userFirstLoadModules(knex: Knex, params: Record<string, unknown>) {
    const userId = trim(params.user_id);
    const groupIds = parseGroupIds(params.group_ids ?? params.group_id);
    const isAdmin = Number(params.isadmin ?? 0) === 1;

    let moduleIds: string[] = [];

    if (isAdmin) {
        const rows = await knex('fw_modules').where({ active: 1 }).select('module_id');
        moduleIds = rows.map((r: { module_id: string }) => String(r.module_id));
    } else {
        const idSet = new Set<string>();

        /** Tambah module_id dari group lewat has_modules + has_actions. */
        async function addModulesForGroups(gids: string[]) {
            if (gids.length === 0) return;
            const fromModules = await knex('fw_group_has_modules')
                .whereIn('group_id', gids)
                .select('module_id');
            for (const r of fromModules) {
                idSet.add(String((r as { module_id: string }).module_id));
            }
            const fromActions = await knex('fw_group_has_actions')
                .whereIn('group_id', gids)
                .select('module_id');
            for (const r of fromActions) {
                idSet.add(String((r as { module_id: string }).module_id));
            }
        }

        if (groupIds.length > 0) {
            await addModulesForGroups(groupIds);
        }

        if (userId !== '') {
            const fromUser = await knex('fw_user_has_modules').where({ user_id: userId }).select('module_id');
            for (const r of fromUser) {
                idSet.add(String((r as { module_id: string }).module_id));
            }
            const fromUserActions = await knex('fw_user_has_actions').where({ user_id: userId }).select('module_id');
            for (const r of fromUserActions) {
                idSet.add(String((r as { module_id: string }).module_id));
            }
            // Membership DB bila form belum mengirim group_ids
            if (groupIds.length === 0) {
                const memberGroups = await knex('fw_group_has_users').where({ user_id: userId }).select('group_id');
                const gids = memberGroups.map((r: { group_id: string }) => String(r.group_id));
                await addModulesForGroups(gids);
            }
        }

        moduleIds = [...idSet];
    }

    // Pastikan nilai param10 saat ini tetap muncul di daftar
    const current = trim(params.current_module_id ?? params.param10);
    if (current !== '' && !moduleIds.includes(current)) {
        moduleIds.push(current);
    }

    if (moduleIds.length === 0) {
        return [];
    }

    // Modul aktif dari otoritas; nilai param10 saat ini tetap dimuat meski nonaktif
    const modules = await knex('fw_modules')
        .whereIn('module_id', moduleIds)
        .modify((qb) => {
            if (current !== '') {
                qb.where((inner) => {
                    inner.where({ active: 1 }).orWhere('module_id', current);
                });
            } else {
                qb.where({ active: 1 });
            }
        })
        .orderBy('sort_order')
        .orderBy('name')
        .select('module_id', 'name', 'description', 'icon', 'active');

    return modules.map((m: Record<string, unknown>) => mapModulePickRow(m, { inactiveSuffix: true }));
}

/** Baris picklist modul (nama bersih + label untuk filter Select). */
function mapModulePickRow(m: Record<string, unknown>, opts?: { inactiveSuffix?: boolean }) {
    const moduleId = String(m.module_id ?? '');
    const displayName = formatFwModuleDisplayName(m.name) || moduleId;
    const active = Number(m.active) === 1;
    const inactiveSuffix = opts?.inactiveSuffix && !active ? ' — nonaktif' : '';

    return {
        module_id: moduleId,
        name: displayName,
        description: nullableString(m.description),
        icon: m.icon,
        label: `${displayName} (${moduleId})${inactiveSuffix}`,
    };
}

/** Picklist modul aktif untuk First Load group (`meta.first_load_module`). */
async function groupFirstLoadModules(knex: Knex, _params: Record<string, unknown>) {
    const modules = await knex('fw_modules')
        .where({ active: 1 })
        .orderBy('sort_order')
        .orderBy('name')
        .select('module_id', 'name', 'description', 'icon');

    return modules.map((m: Record<string, unknown>) => mapModulePickRow(m));
}

/**
 * Update password massal/terarah — scope username, group, atau user_id tunggal.
 * Selaras pola action password.update di modul dev-user-groups.
 */
async function passwordUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const newPassword = String(params.new_password ?? '');
    const scope = String(params.scope ?? 'user');

    if (newPassword.length < 6) {
        errValidate('Kata sandi baru minimal 6 karakter.');
    }

    const hashed = await ctx.hashPassword(newPassword);

    if (scope === 'group') {
        const groupIds = parseGroupIds(params.group_id);
        if (groupIds.length === 0) {
            errValidate('Pilih minimal satu group.');
        }

        const uidRows = await knex('fw_group_has_users')
            .distinct('user_id')
            .whereIn('group_id', groupIds)
            .select('user_id');
        const userIds = uidRows.map((r: { user_id: string }) => r.user_id);
        if (userIds.length === 0) {
            return { ok: true, updated_count: 0 };
        }

        const count = await knex('fw_users')
            .whereIn('user_id', userIds)
            .update({ password: hashed, updated_at: new Date() });

        return { ok: true, updated_count: count };
    }

    if (scope === 'username') {
        const username = trim(params.username);
        if (username === '') {
            errValidate('Username wajib diisi.');
        }

        const count = await knex('fw_users')
            .where({ username })
            .update({ password: hashed, updated_at: new Date() });
        if (count === 0) {
            errValidate('Username tidak ditemukan.');
        }

        return { ok: true, updated_count: count };
    }

    const userId = String(params.user_id ?? '');
    if (userId === '') {
        errValidate('Pengguna belum dipilih.');
    }

    const count = await knex('fw_users')
        .where({ user_id: userId })
        .update({ password: hashed, updated_at: new Date() });

    return { ok: true, updated_count: count };
}

const userGroupManagementModule = {
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        const key = `${option}.${action}`;

        // Picklist First Load: izinkan juga lewat user_update / user_get (form entry)
        if (key === 'user.firstloadmodules') {
            const allowed = ['user_firstloadmodules', 'user_update', 'user_get'] as const;
            let ok = false;
            for (const aid of allowed) {
                try {
                    await ctx.authorize(ctx.moduleId, aid);
                    ok = true;
                    break;
                } catch {
                    /* coba action berikutnya */
                }
            }
            if (!ok) {
                await ctx.authorize(ctx.moduleId, 'user_firstloadmodules');
            }
        } else if (key === 'group.firstloadmodules') {
            const allowed = ['group_firstloadmodules', 'group_update', 'group_insert', 'group_list'] as const;
            let ok = false;
            for (const aid of allowed) {
                try {
                    await ctx.authorize(ctx.moduleId, aid);
                    ok = true;
                    break;
                } catch {
                    /* coba action berikutnya */
                }
            }
            if (!ok) {
                await ctx.authorize(ctx.moduleId, 'group_list');
            }
        } else if (key === 'user.otoritas') {
            // Baca otoritas: user_get / user_list sudah cukup (tanpa action RBAC baru)
            const allowed = ['user_otoritas', 'user_get', 'user_list'] as const;
            let ok = false;
            for (const aid of allowed) {
                try {
                    await ctx.authorize(ctx.moduleId, aid);
                    ok = true;
                    break;
                } catch {
                    /* coba action berikutnya */
                }
            }
            if (!ok) {
                await ctx.authorize(ctx.moduleId, 'user_get');
            }
        } else if (key === 'group.otoritas') {
            const allowed = ['group_otoritas', 'group_modules', 'group_list'] as const;
            let ok = false;
            for (const aid of allowed) {
                try {
                    await ctx.authorize(ctx.moduleId, aid);
                    ok = true;
                    break;
                } catch {
                    /* coba action berikutnya */
                }
            }
            if (!ok) {
                await ctx.authorize(ctx.moduleId, 'group_list');
            }
        } else {
            await ctx.authorize(ctx.moduleId, actionId);
        }

        switch (key) {
            case 'data.list':
                return dataList(knex);
            case 'stats.summary':
                return statsSummary(knex);
            case 'user.list':
                return userList(knex, params);
            case 'user.get':
                return userGet(knex, params);
            case 'user.update':
                return userUpdate(knex, ctx, params);
            case 'user.delete':
                return userDelete(knex, params);
            case 'user.activate':
                return userActivate(knex, params);
            case 'user.setgroups':
                return userSetGroups(knex, params);
            case 'user.export':
                return userExport(knex, params);
            case 'user.firstloadmodules':
                return userFirstLoadModules(knex, params);
            case 'user.otoritas':
                return userOtoritas(knex, params);
            case 'group.list':
                return groupList(knex, params);
            case 'group.insert':
                return groupInsert(knex, params);
            case 'group.update':
                return groupUpdate(knex, params);
            case 'group.delete':
                return groupDelete(knex, params);
            case 'group.modules':
                return groupModulesList(knex, params);
            case 'group.savemodules':
                return groupModulesSave(knex, params);
            case 'group.otoritas':
                return groupOtoritas(knex, params);
            case 'group.firstloadmodules':
                return groupFirstLoadModules(knex, params);
            case 'password.update':
                return passwordUpdate(knex, ctx, params);
            default:
                throw new Error(`ERR_ACTION_404: ${actionId}`);
        }
    },
};

export default userGroupManagementModule;
