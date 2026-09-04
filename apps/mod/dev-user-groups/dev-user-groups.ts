import { randomBytes } from 'node:crypto';
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Knex } from 'knex';
import { fwUserPublicSelectColumns } from '../_shared/fwUserColumns.js';
import { FW_GROUP_LIST_COLUMNS } from '../_shared/fwModuleColumns.js';
import { resolvePublicDiskRoot } from '../_shared/appDataPaths.js';
import { generateUniqueFwUserId } from '../_shared/fwUserId.js';
import { escapeLikeFragment, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';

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

function nullableStringParam(value: unknown): string | null {
    if (value === null || value === undefined) {
        return null;
    }
    const s = trim(value);

    return s === '' ? null : s;
}

function normalizeFwUserMeta(meta: unknown): Record<string, unknown> | null {
    if (meta === null || meta === undefined) {
        return null;
    }
    if (Array.isArray(meta)) {
        throw new Error('ERR_VALIDATE_422: meta invalid');
    }
    if (typeof meta === 'object') {
        const o = meta as Record<string, unknown>;

        return Object.keys(o).length === 0 ? null : o;
    }
    if (typeof meta === 'string') {
        const t = meta.trim();
        if (t === '' || t === '{}') {
            return null;
        }
        try {
            const decoded = JSON.parse(t) as unknown;
            if (typeof decoded !== 'object' || decoded === null || Array.isArray(decoded)) {
                throw new Error('ERR_VALIDATE_422: meta must be valid JSON object');
            }
            const o = decoded as Record<string, unknown>;

            return Object.keys(o).length === 0 ? null : o;
        } catch (e) {
            if (e instanceof Error && e.message.startsWith('ERR_VALIDATE')) {
                throw e;
            }
            throw new Error('ERR_VALIDATE_422: meta must be valid JSON object');
        }
    }

    throw new Error('ERR_VALIDATE_422: meta invalid');
}

function normalizeFwGroupMeta(meta: unknown): Record<string, unknown> | null {
    if (meta === null || meta === undefined) {
        return null;
    }
    if (Array.isArray(meta)) {
        throw new Error('ERR_VALIDATE_422: meta invalid');
    }
    if (typeof meta === 'object') {
        const o = meta as Record<string, unknown>;

        return Object.keys(o).length === 0 ? null : o;
    }
    if (typeof meta === 'string') {
        const t = meta.trim();
        if (t === '' || t === '{}') {
            return null;
        }
        try {
            const decoded = JSON.parse(t) as unknown;
            if (typeof decoded !== 'object' || decoded === null || Array.isArray(decoded)) {
                throw new Error('ERR_VALIDATE_422: meta must be valid JSON object');
            }
            const o = decoded as Record<string, unknown>;

            return Object.keys(o).length === 0 ? null : o;
        } catch (e) {
            if (e instanceof Error && e.message.startsWith('ERR_VALIDATE')) {
                throw e;
            }
            throw new Error('ERR_VALIDATE_422: meta must be valid JSON object');
        }
    }

    throw new Error('ERR_VALIDATE_422: meta invalid');
}

/** Kolom `fw_groups.meta` bertipe JSON/JSONB — kirim string JSON ke driver. */
function groupMetaJsonForColumn(meta: Record<string, unknown> | null): string | null {
    if (meta === null) {
        return null;
    }

    return JSON.stringify(meta);
}

/** Ambil `first_load_module` dari meta grup (objek atau string JSON). */
function firstLoadModuleFromGroupMeta(meta: unknown): string {
    const normalized = normalizeFwGroupMeta(meta);

    if (normalized === null) {
        return '';
    }

    const raw = normalized.first_load_module;

    return trim(raw);
}

/**
 * Gabungkan payload meta + field `first_load_module` menjadi objek meta kolom DB.
 */
function resolveGroupMetaForWrite(
    params: Record<string, unknown>,
    existing?: Record<string, unknown> | null,
): Record<string, unknown> | null {
    const hasMetaKey = 'meta' in params;
    const hasFirstLoad = 'first_load_module' in params;

    let base: Record<string, unknown> | null = hasMetaKey
        ? normalizeFwGroupMeta(params.meta)
        : existing !== undefined
          ? existing
          : null;

    if (!hasFirstLoad) {
        return base;
    }

    const flm = trim(params.first_load_module);
    const next: Record<string, unknown> = base !== null ? { ...base } : {};

    if (flm === '') {
        delete next.first_load_module;
    } else {
        next.first_load_module = flm;
    }

    return Object.keys(next).length === 0 ? null : next;
}

/** Modul yang boleh dipilih sebagai first load — hanya modul aktif di fw_modules. */
async function groupFirstLoadModules(knex: Knex, _params: Record<string, unknown>) {
    const modules = await knex('fw_modules')
        .where({ active: 1 })
        .orderBy('sort_order')
        .orderBy('name')
        .select('module_id', 'name', 'description', 'icon');

    return modules.map((m: Record<string, unknown>) => ({
        module_id: m.module_id,
        name: m.name,
        description: m.description,
        icon: m.icon,
        label: `${m.name} (${m.module_id})`,
    }));
}

/** Kolom `fw_users.meta` bertipe JSON — kirim string JSON ke driver DB. */
function metaJsonForColumn(meta: Record<string, unknown> | null): string | null {
    if (meta === null) {
        return null;
    }

    return JSON.stringify(meta);
}

function param01To10FromParams(
    params: Record<string, unknown>,
    existing?: Record<string, unknown>,
): Record<string, string | null> {
    const keys = [
        'param01',
        'param02',
        'param03',
        'param04',
        'param05',
        'param06',
        'param07',
        'param08',
        'param09',
        'param10',
    ];
    const out: Record<string, string | null> = {};
    for (const key of keys) {
        if (key in params) {
            out[key] = nullableStringParam(params[key]);
        } else if (existing !== undefined) {
            const v = existing[key];
            out[key] = v === null || v === undefined ? null : String(v);
        } else {
            out[key] = null;
        }
    }

    return out;
}

function detectImageMime(buf: Buffer): string | null {
    if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
        return 'image/jpeg';
    }
    if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
        return 'image/png';
    }
    if (buf.length >= 6 && buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) {
        return 'image/gif';
    }
    if (buf.length >= 12 && buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50) {
        return 'image/webp';
    }

    return null;
}

/** Decode unggahan avatar: multipart Buffer, Uint8Array, atau string base64 / data-URL (A13f). */
async function resolveUserAvatarUploadBuffer(params: Record<string, unknown>): Promise<Buffer | null> {
    const uploaded = params.user_avatar;
    if (Buffer.isBuffer(uploaded)) {
        return uploaded;
    }
    if (uploaded instanceof Uint8Array) {
        return Buffer.from(uploaded);
    }

    if (typeof uploaded === 'string' && uploaded.trim() !== '') {
        const raw = uploaded.trim();
        const dataUrl = /^data:image\/[a-z0-9+.-]+;base64,(.+)$/i.exec(raw);
        const b64 = dataUrl !== null ? dataUrl[1]! : raw;
        const buf = Buffer.from(b64, 'base64');
        if (buf.length > 0) {
            return buf;
        }

        throw new Error('ERR_VALIDATE_422: data avatar tidak valid');
    }

    if (params.user_avatar_tmp !== undefined && String(params.user_avatar_tmp).trim() !== '') {
        throw new Error(
            'ERR_VALIDATE_422: unggahan avatar harus berupa berkas (multipart) atau data base64, bukan path server',
        );
    }

    return null;
}

/** Simpan buffer gambar ke disk publik dan kembalikan path relatif `/storage/avatars/…`. */
async function storeAvatarBufferForUser(buf: Buffer, targetUserId: string): Promise<string> {
    if (buf.length > 2048 * 1024) {
        throw new Error('ERR_VALIDATE_422: ukuran gambar maksimal 2 MB');
    }

    const mime = detectImageMime(buf);
    const allowed = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
    if (mime === null || !allowed.includes(mime)) {
        throw new Error('ERR_VALIDATE_422: gunakan JPEG, PNG, GIF, atau WebP');
    }

    const ext = mime === 'image/jpeg' ? 'jpg' : mime === 'image/png' ? 'png' : mime === 'image/gif' ? 'gif' : 'webp';
    const dir = join(resolvePublicDiskRoot(), 'avatars', targetUserId);
    await rm(dir, { recursive: true, force: true });
    await mkdir(dir, { recursive: true });

    const filename = `avatar_${randomBytes(8).toString('hex')}.${ext}`;
    const full = join(dir, filename);
    await writeFile(full, buf);

    return `/storage/avatars/${targetUserId}/${filename}`;
}

async function userList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const { page, limit, offset } = parsePageLimit(params, 20);
    const keyword = trim(params.keyword);
    let groupIds: string[] = [];
    const gid = params.group_id;
    if (Array.isArray(gid)) {
        groupIds = gid.map((x) => String(x)).filter((x) => x !== '');
    } else if (gid !== undefined && gid !== null && String(gid) !== '') {
        groupIds = [String(gid)];
    }

    const isadminRaw = params.isadmin;
    let isadminFilter: number | null = null;
    if (isadminRaw === 0 || isadminRaw === '0' || isadminRaw === false) {
        isadminFilter = 0;
    } else if (isadminRaw === 1 || isadminRaw === '1' || isadminRaw === true) {
        isadminFilter = 1;
    }

    let base = knex('fw_users as u').where('u.active', 1);
    // Modul manajemen user global — tanpa cakupan instansi (bukan modul domain per instansi).
    if (isadminFilter !== null) {
        base = base.where('u.isadmin', isadminFilter);
    }
    if (keyword !== '') {
        const like = `%${escapeLikeFragment(keyword)}%`;
        base = base.where(function userKeywordFilter() {
            void this.where('u.nama', 'like', like)
                .orWhere('u.username', 'like', like)
                .orWhere('u.email', 'like', like);
        });
    }
    if (groupIds.length > 0) {
        base = base.whereIn('u.user_id', (b) => {
            void b.from('fw_group_has_users').select('user_id').whereIn('group_id', groupIds);
        });
    }

    const countRow = await base.clone().clearOrder().count({ c: '*' }).first();
    const total = Number((countRow as Record<string, unknown> | undefined)?.c ?? 0);
    const rows = await base
        .clone()
        .orderBy('u.nama')
        .limit(limit)
        .offset(offset)
        .select(fwUserPublicSelectColumns('u'));

    const items: Record<string, unknown>[] = [];
    for (const u of rows) {
        const user = u as Record<string, unknown>;
        const uid = String(user.user_id ?? '');
        const groups = await knex('fw_group_has_users as ghu')
            .join('fw_groups as g', 'ghu.group_id', 'g.group_id')
            .where('ghu.user_id', uid)
            .select('g.group_id', 'g.name');

        items.push({
            user_id: user.user_id,
            username: user.username,
            nama: user.nama,
            email: user.email,
            no_hp: user.no_hp,
            nik: user.nik,
            active: user.active,
            isadmin: user.isadmin,
            avatar: user.avatar,
            meta: user.meta,
            param01: user.param01,
            param02: user.param02,
            param03: user.param03,
            param04: user.param04,
            param05: user.param05,
            param06: user.param06,
            param07: user.param07,
            param08: user.param08,
            param09: user.param09,
            param10: user.param10,
            groups,
        });
    }

    return listResponse(items, total, page, limit);
}

async function userUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    let userId = String(params.user_id ?? '');
    const password = String(params.password ?? '');

    const avatarBuf = await resolveUserAvatarUploadBuffer(params);
    if (avatarBuf !== null) {
        if (userId === '') {
            throw new Error('ERR_VALIDATE_422: Simpan user terlebih dahulu sebelum unggah foto profil');
        }
        params.avatar = await storeAvatarBufferForUser(avatarBuf, userId);
    }

    const meta =
        'meta' in params ? normalizeFwUserMeta(params.meta) : undefined;

    if (userId === '') {
        if (password === '') {
            throw new Error('ERR_VALIDATE_422: password required for new user');
        }

        const username = trim(params.username);
        if (username === '') {
            throw new Error('ERR_VALIDATE_422: username required for new user');
        }

        const taken = await knex('fw_users').where({ username }).first();
        if (taken !== undefined) {
            throw new Error('ERR_VALIDATE_422: username already taken');
        }

        userId = await generateUniqueFwUserId(knex, { length: 40 });

        const hashed = await ctx.hashPassword(password);
        const p01 = param01To10FromParams(params);

        await knex('fw_users').insert({
            user_id: userId,
            username,
            password: hashed,
            nama: params.nama ?? params.username,
            email: params.email ?? null,
            no_hp: params.no_hp ?? null,
            nik: nullableStringParam(params.nik),
            avatar: nullableStringParam(params.avatar),
            meta: metaJsonForColumn(meta ?? null),
            ...p01,
            active: Number(params.active ?? 1),
            isadmin: Number(params.isadmin ?? 0),
            created_at: new Date(),
            updated_at: new Date(),
        });
    } else {
        const user = await knex('fw_users').where({ user_id: userId }).first();
        if (user === undefined) {
            throw new Error('ERR_VALIDATE_422: user not found');
        }
        const u = user as Record<string, unknown>;

        const newUsername = String(params.username ?? u.username);
        if (newUsername !== String(u.username)) {
            const taken = await knex('fw_users').where({ username: newUsername }).whereNot({ user_id: userId }).first();
            if (taken !== undefined) {
                throw new Error('ERR_VALIDATE_422: username already taken');
            }
        }

        const resolvedMeta =
            'meta' in params ? meta : normalizeFwUserMeta(u.meta);

        const data: Record<string, unknown> = {
            username: newUsername,
            nama: params.nama ?? u.nama,
            email: params.email ?? u.email,
            no_hp: params.no_hp ?? u.no_hp,
            nik: 'nik' in params ? nullableStringParam(params.nik) : u.nik,
            avatar: 'avatar' in params ? nullableStringParam(params.avatar) : u.avatar,
            meta: metaJsonForColumn(resolvedMeta ?? null),
            active: Number(params.active ?? u.active),
            isadmin: Number(params.isadmin ?? u.isadmin),
            ...param01To10FromParams(params, u),
            updated_at: new Date(),
        };

        if (password !== '') {
            data.password = await ctx.hashPassword(password);
        }

        await knex('fw_users').where({ user_id: userId }).update(data);
    }

    const avatarRow = await knex('fw_users').where({ user_id: userId }).select('avatar').first();

    return {
        user_id: userId,
        avatar: avatarRow !== undefined ? (avatarRow as { avatar: unknown }).avatar : null,
    };
}

async function userDelete(knex: Knex, params: Record<string, unknown>) {
    const userId = String(params.user_id ?? '');
    if (userId === '') {
        throw new Error('ERR_VALIDATE_422: user_id required');
    }

    await knex('fw_users').where({ user_id: userId }).update({ active: 0, updated_at: new Date() });

    return { deleted: true };
}

async function groupList(knex: Knex) {
    const groups = await knex('fw_groups')
        .orderBy('level', 'desc')
        .orderBy('name')
        .select([...FW_GROUP_LIST_COLUMNS]);

    const out: Record<string, unknown>[] = [];
    for (const g of groups) {
        const row = g as {
            group_id: string;
            name: string;
            description: unknown;
            level: number;
            active: number;
            meta: unknown;
        };
        const members = Number(
            (await knex('fw_group_has_users').where({ group_id: row.group_id }).count('* as c').first() as Record<
                string,
                unknown
            >)?.c ?? 0,
        );
        const meta = normalizeFwGroupMeta(row.meta);
        out.push({
            group_id: row.group_id,
            name: row.name,
            description: row.description,
            level: row.level,
            active: row.active,
            meta,
            first_load_module: firstLoadModuleFromGroupMeta(meta),
            members,
        });
    }

    return out;
}

async function groupInsert(knex: Knex, params: Record<string, unknown>) {
    const name = String(params.name ?? '');
    const description = String(params.description ?? '');
    const level = Number(params.level ?? 0);

    const groupId = name.toLowerCase().replace(/ /g, '-');
    const meta = resolveGroupMetaForWrite(params);

    await knex('fw_groups').insert({
        group_id: groupId,
        name,
        description,
        level,
        active: 1,
        meta: groupMetaJsonForColumn(meta),
        created_at: new Date(),
        updated_at: new Date(),
    });

    return { group_id: groupId };
}

async function groupUpdate(knex: Knex, params: Record<string, unknown>) {
    const groupId = String(params.group_id ?? '');
    if (groupId === '') {
        throw new Error('ERR_VALIDATE_422: group_id required');
    }

    const group = await knex('fw_groups').where({ group_id: groupId }).first();
    if (group === undefined) {
        throw new Error('ERR_VALIDATE_422: group not found');
    }

    const g = group as Record<string, unknown>;
    const existingMeta = normalizeFwGroupMeta(g.meta);
    const meta = resolveGroupMetaForWrite(params, existingMeta);

    await knex('fw_groups')
        .where({ group_id: groupId })
        .update({
            name: params.name ?? g.name,
            description: params.description ?? g.description,
            level: Number(params.level ?? g.level),
            meta: groupMetaJsonForColumn(meta),
            updated_at: new Date(),
        });

    return { group_id: groupId };
}

async function groupDelete(knex: Knex, params: Record<string, unknown>) {
    const groupId = String(params.group_id ?? '');
    if (groupId === '') {
        throw new Error('ERR_VALIDATE_422: group_id required');
    }

    await knex('fw_groups').where({ group_id: groupId }).delete();

    return { group_id: groupId, deleted: true };
}

async function groupAddUser(knex: Knex, params: Record<string, unknown>) {
    const groupId = String(params.group_id ?? '');
    const userId = String(params.user_id ?? '');
    if (groupId === '' || userId === '') {
        throw new Error('ERR_VALIDATE_422: group_id and user_id required');
    }

    const now = new Date();
    const client = String(knex.client.config.client ?? '');
    const sql =
        client === 'pg' || client === 'better-sqlite3' || client === 'sqlite3'
            ? 'INSERT INTO fw_group_has_users (group_id, user_id, created_at, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT (group_id, user_id) DO UPDATE SET updated_at = EXCLUDED.updated_at'
            : 'INSERT INTO fw_group_has_users (group_id, user_id, created_at, updated_at) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE updated_at = VALUES(updated_at)';
    await knex.raw(sql, [groupId, userId, now, now]);

    return { ok: true };
}

async function groupDelUser(knex: Knex, params: Record<string, unknown>) {
    const groupId = String(params.group_id ?? '');
    const userId = String(params.user_id ?? '');
    if (groupId === '' || userId === '') {
        throw new Error('ERR_VALIDATE_422: group_id and user_id required');
    }

    await knex('fw_group_has_users').where({ group_id: groupId, user_id: userId }).delete();

    return { ok: true };
}

async function groupListUsers(knex: Knex, params: Record<string, unknown>) {
    const groupId = String(params.group_id ?? '');

    return knex('fw_group_has_users as ghu')
        .join('fw_users as u', 'ghu.user_id', 'u.user_id')
        .where('ghu.group_id', groupId)
        .select('u.user_id', 'u.username', 'u.nama', 'u.email')
        .orderBy('u.nama');
}

async function passwordUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const newPassword = String(params.new_password ?? '');
    const scope = String(params.scope ?? 'user');

    if (newPassword.length < 6) {
        throw new Error('ERR_VALIDATE_422: new_password minimal 6 karakter');
    }

    const hashed = await ctx.hashPassword(newPassword);

    if (scope === 'group') {
        let groupIds: string[] = [];
        const gid = params.group_id;
        if (Array.isArray(gid)) {
            groupIds = gid.map((x) => String(x)).filter((x) => x !== '');
        } else if (gid !== undefined && gid !== null && String(gid) !== '') {
            groupIds = [String(gid)];
        }
        if (groupIds.length === 0) {
            throw new Error('ERR_VALIDATE_422: group_id required untuk scope group');
        }

        const uidRows = await knex('fw_group_has_users').distinct('user_id').whereIn('group_id', groupIds).select('user_id');
        const userIds = uidRows.map((r: { user_id: string }) => r.user_id);
        if (userIds.length === 0) {
            return { ok: true, updated_count: 0 };
        }

        const count = await knex('fw_users').whereIn('user_id', userIds).update({ password: hashed, updated_at: new Date() });

        return { ok: true, updated_count: count };
    }

    if (scope === 'username') {
        const username = trim(params.username);
        if (username === '') {
            throw new Error('ERR_VALIDATE_422: username required untuk scope username');
        }

        const count = await knex('fw_users').where({ username }).update({ password: hashed, updated_at: new Date() });
        if (count === 0) {
            throw new Error('ERR_VALIDATE_422: username tidak ditemukan');
        }

        return { ok: true, updated_count: count };
    }

    const userId = String(params.user_id ?? '');
    if (userId === '') {
        throw new Error('ERR_VALIDATE_422: user_id atau scope (group/username) required');
    }

    const count = await knex('fw_users').where({ user_id: userId }).update({ password: hashed, updated_at: new Date() });

    return { ok: true, updated_count: count };
}

const devUserGroupsModule = {
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        const key = `${option}.${action}`;

        if (key === 'group.firstloadmodules') {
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
        } else {
            await ctx.authorize(ctx.moduleId, actionId);
        }

        switch (key) {
            case 'user.list':
                return userList(knex, ctx, params);
            case 'user.update':
                return userUpdate(knex, ctx, params);
            case 'user.delete':
                return userDelete(knex, params);
            case 'group.list':
                return groupList(knex);
            case 'group.insert':
                return groupInsert(knex, params);
            case 'group.update':
                return groupUpdate(knex, params);
            case 'group.delete':
                return groupDelete(knex, params);
            case 'group.adduser':
                return groupAddUser(knex, params);
            case 'group.deluser':
                return groupDelUser(knex, params);
            case 'group.listusers':
                return groupListUsers(knex, params);
            case 'group.firstloadmodules':
                return groupFirstLoadModules(knex, params);
            case 'password.update':
                return passwordUpdate(knex, ctx, params);
            default:
                throw new Error(`ERR_ACTION_404: ${actionId}`);
        }
    },
};

export default devUserGroupsModule;
