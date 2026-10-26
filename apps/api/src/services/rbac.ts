import type { Knex } from 'knex';
import { crc32UnsignedDecimalString } from '../utils/crc32.js';
import { filterSelectableGroupIds, isUniversalUserGroupId } from './fwUniversalGroups.js';

export class RbacForbidden extends Error {
    constructor() {
        super('ERR_RBAC_403');
        this.name = 'RbacForbidden';
    }
}

export type RbacScope = {
    /** Grup aktif (sesi). `null` = user tidak punya membership grup (hanya override per-user). */
    activeGroupId: string | null;
    /**
     * Flag metadata `fw_users.isadmin` — **tidak** mem-bypass otorisasi API.
     * Dipakai hanya untuk keperluan UI/metadata di modul tertentu.
     */
    isAdmin?: boolean;
};

const permHash = (s: string): string => crc32UnsignedDecimalString(s);

/** Nilai `fw_sessions.group_id` untuk mode gabungan hak semua grup user (bukan ID grup nyata). */
export const SESSION_GROUP_ALL = '*';

/**
 * Grup awal sesi baru: `*` bila user punya lebih dari satu grup, selain itu grup tunggal atau kosong.
 */
export function resolveDefaultSessionGroupId(groupIds: string[]): string {
    const selectable = filterSelectableGroupIds(groupIds);
    if (selectable.length === 0) {
        return '';
    }
    if (selectable.length > 1) {
        return SESSION_GROUP_ALL;
    }

    return selectable[0]!;
}

/**
 * Daftar grup yang dimiliki user (untuk boot UI / switch group).
 */
/** Normalisasi warna tag grup (#RRGGBB) dari kolom `fw_groups.color`. */
function normalizeGroupColorForBoot(raw: unknown, fallback = '#2563eb'): string {
    let s = String(raw ?? '').trim().toLowerCase();
    if (!s) {
        return fallback;
    }
    if (!s.startsWith('#')) {
        s = `#${s}`;
    }
    if (/^#[0-9a-f]{3}$/.test(s)) {
        const r = s[1];
        const g = s[2];
        const b = s[3];
        return `#${r}${r}${g}${g}${b}${b}`;
    }
    if (/^#[0-9a-f]{6}$/.test(s)) {
        return s;
    }
    return fallback;
}

export async function listUserGroups(
    knex: Knex,
    userId: string,
): Promise<
    {
        group_id: string;
        name: string | null;
        description: string | null;
        color: string;
        level: number;
        meta: Record<string, unknown> | null;
    }[]
> {
    const rows = await knex('fw_group_has_users as ghu')
        .join('fw_groups as g', 'ghu.group_id', 'g.group_id')
        .where('ghu.user_id', userId)
        .where('g.active', 1)
        .orderBy('g.level', 'desc')
        .orderBy('g.group_id')
        .select('g.group_id', 'g.name', 'g.description', 'g.color', 'g.level', 'g.meta');

    return rows
        .map((r) => {
            const row = r as {
                group_id: string;
                name: string | null;
                description: string | null;
                color: string | null;
                level: number | null;
                meta: unknown;
            };

            let meta: Record<string, unknown> | null = null;
            if (row.meta !== null && row.meta !== undefined) {
                if (typeof row.meta === 'object' && !Array.isArray(row.meta)) {
                    meta = row.meta as Record<string, unknown>;
                } else if (typeof row.meta === 'string') {
                    const t = row.meta.trim();
                    if (t !== '' && t !== '{}') {
                        try {
                            const parsed = JSON.parse(t) as unknown;
                            if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
                                meta = parsed as Record<string, unknown>;
                            }
                        } catch {
                            meta = null;
                        }
                    }
                }
            }

            return {
                group_id: String(row.group_id),
                name: row.name ?? null,
                description: row.description ?? null,
                color: normalizeGroupColorForBoot(row.color),
                level: Number(row.level ?? 0),
                meta,
            };
        })
        .filter((g) => !isUniversalUserGroupId(g.group_id));
}

/**
 * Sinkronkan `fw_sessions.group_id` dengan membership yang valid; kembalikan nilai untuk boot (`*` = semua grup).
 * `opts.sessionOwnerUserId` — pemilik baris sesi (JWT sub); beda dari `userId` saat mode demo impersonate.
 */
export async function syncSessionActiveGroupId(
    knex: Knex,
    userId: string,
    sessionId: string,
    opts?: { sessionOwnerUserId?: string },
): Promise<string | null> {
    const sessionOwnerUserId = opts?.sessionOwnerUserId ?? userId;
    const membership = await knex('fw_group_has_users')
        .where('user_id', userId)
        .orderBy('group_id')
        .select('group_id');
    const groupIds = membership.map((r) => String((r as { group_id: string }).group_id));
    const selectableGroupIds = filterSelectableGroupIds(groupIds);
    if (groupIds.length === 0) {
        return null;
    }

    const sess = await knex('fw_sessions')
        .where({ session_id: sessionId, user_id: sessionOwnerUserId })
        .whereNull('time_logout')
        .first();

    const raw = sess !== undefined ? String((sess as { group_id: string }).group_id ?? '').trim() : '';

    let effective: string;
    if (raw === SESSION_GROUP_ALL) {
        effective = selectableGroupIds.length > 1 ? SESSION_GROUP_ALL : selectableGroupIds[0] ?? groupIds[0]!;
    } else if (raw !== '' && groupIds.includes(raw) && !isUniversalUserGroupId(raw)) {
        effective = raw;
    } else {
        effective = resolveDefaultSessionGroupId(groupIds);
    }

    if (sess !== undefined && raw !== effective) {
        await knex('fw_sessions').where({ session_id: sessionId }).update({
            group_id: effective,
            time_updated: knex.fn.now(),
        });
    }

    return effective;
}

/**
 * Tanpa menulis DB — grup efektif untuk pengecekan RBAC pada request API.
 * `opts.sessionOwnerUserId` — pemilik baris sesi (JWT sub); beda dari `userId` saat mode demo impersonate.
 */
export async function resolveActiveGroupForRequest(
    knex: Knex,
    userId: string,
    sessionId: string,
    opts?: { sessionOwnerUserId?: string },
): Promise<string | null> {
    const sessionOwnerUserId = opts?.sessionOwnerUserId ?? userId;
    const membership = await knex('fw_group_has_users')
        .where('user_id', userId)
        .orderBy('group_id')
        .select('group_id');
    const groupIds = membership.map((r) => String((r as { group_id: string }).group_id));
    const selectableGroupIds = filterSelectableGroupIds(groupIds);
    if (groupIds.length === 0) {
        return null;
    }

    const sess = await knex('fw_sessions')
        .where({ session_id: sessionId, user_id: sessionOwnerUserId })
        .whereNull('time_logout')
        .first();

    const raw = sess !== undefined ? String((sess as { group_id: string }).group_id ?? '').trim() : '';

    if (raw === SESSION_GROUP_ALL) {
        return selectableGroupIds.length > 1 ? null : selectableGroupIds[0] ?? groupIds[0] ?? null;
    }

    if (raw !== '' && groupIds.includes(raw) && !isUniversalUserGroupId(raw)) {
        return raw;
    }

    const fallback = resolveDefaultSessionGroupId(groupIds);

    return fallback === SESSION_GROUP_ALL ? null : fallback || null;
}

export async function userBelongsToGroup(knex: Knex, userId: string, groupId: string): Promise<boolean> {
    const row = await knex('fw_group_has_users').where({ user_id: userId, group_id: groupId }).first();

    return row !== undefined;
}

export async function userCanAccess(
    knex: Knex,
    userId: string,
    moduleId: string,
    actionId: string,
    scope?: RbacScope,
): Promise<boolean> {
    /* ADMIN OVERRIDE -- tidak perlu*/
    // if (scope?.isAdmin) {
    //     return true;
    // }

    const viaUser = await knex('fw_user_has_actions')
        .where({ user_id: userId, module_id: moduleId, action_id: actionId })
        .first();

    if (viaUser !== undefined) {
        return true;
    }

    const activeGroupId = scope?.activeGroupId;

    if (activeGroupId !== undefined && activeGroupId !== null && activeGroupId !== '') {
        const viaGroup = await knex('fw_group_has_users as ghu')
            .join('fw_group_has_actions as gha', 'ghu.group_id', 'gha.group_id')
            .where('ghu.user_id', userId)
            .where('ghu.group_id', activeGroupId)
            .where('gha.module_id', moduleId)
            .where('gha.action_id', actionId)
            .first();

        return viaGroup !== undefined;
    }

    const viaGroup = await knex('fw_group_has_users as ghu')
        .join('fw_group_has_actions as gha', 'ghu.group_id', 'gha.group_id')
        .where('ghu.user_id', userId)
        .where('gha.module_id', moduleId)
        .where('gha.action_id', actionId)
        .first();

    return viaGroup !== undefined;
}

export async function authorize(
    knex: Knex,
    userId: string,
    moduleId: string,
    actionId: string,
    scope?: RbacScope,
): Promise<void> {
    if (!(await userCanAccess(knex, userId, moduleId, actionId, scope))) {
        throw new RbacForbidden();
    }
}

export async function getUserModules(
    knex: Knex,
    userId: string,
    opts?: { activeGroupId?: string | null },
): Promise<Record<string, unknown>[]> {
    const ids = new Set<string>();

    const userModRows = await knex('fw_user_has_modules').where('user_id', userId).select('module_id');
    for (const r of userModRows) {
        ids.add(String((r as { module_id: string }).module_id));
    }

    const activeGroupId = opts?.activeGroupId;

    if (activeGroupId !== undefined && activeGroupId !== null && activeGroupId !== '') {
        const member = await knex('fw_group_has_users')
            .where({ user_id: userId, group_id: activeGroupId })
            .first();
        if (member !== undefined) {
            const modRows = await knex('fw_group_has_modules').where('group_id', activeGroupId).select('module_id');
            for (const r of modRows) {
                ids.add(String((r as { module_id: string }).module_id));
            }
        }
    } else {
        const groupRows = await knex('fw_group_has_users').where('user_id', userId).select('group_id');
        const groupIds = groupRows.map((r) => String((r as { group_id: string }).group_id));

        if (groupIds.length > 0) {
            const modRows = await knex('fw_group_has_modules').whereIn('group_id', groupIds).select('module_id');
            for (const r of modRows) {
                ids.add(String((r as { module_id: string }).module_id));
            }
        }
    }

    if (ids.size === 0) {
        return [];
    }

    const list = [...ids];

    return knex('fw_modules')
        .whereIn('module_id', list)
        .where('active', 1)
        .orderBy('menu')
        .orderBy('sort_order');
}

export async function getUserPermissions(
    knex: Knex,
    userId: string,
    opts?: { activeGroupId?: string | null },
): Promise<string[]> {
    const set = new Set<string>();

    const fromUser = await knex('fw_user_has_actions').where('user_id', userId).select('module_id', 'action_id');
    for (const r of fromUser) {
        const row = r as { module_id: string; action_id: string };
        set.add(permHash(`${row.module_id}:${row.action_id}`));
    }

    const activeGroupId = opts?.activeGroupId;

    if (activeGroupId !== undefined && activeGroupId !== null && activeGroupId !== '') {
        const member = await knex('fw_group_has_users')
            .where({ user_id: userId, group_id: activeGroupId })
            .first();
        if (member !== undefined) {
            const fromGroup = await knex('fw_group_has_users as ghu')
                .join('fw_group_has_actions as gha', 'ghu.group_id', 'gha.group_id')
                .where('ghu.user_id', userId)
                .where('ghu.group_id', activeGroupId)
                .select('gha.module_id', 'gha.action_id');
            for (const r of fromGroup) {
                const row = r as { module_id: string; action_id: string };
                set.add(permHash(`${row.module_id}:${row.action_id}`));
            }
        }
    } else {
        const fromGroup = await knex('fw_group_has_users as ghu')
            .join('fw_group_has_actions as gha', 'ghu.group_id', 'gha.group_id')
            .where('ghu.user_id', userId)
            .select('gha.module_id', 'gha.action_id');
        for (const r of fromGroup) {
            const row = r as { module_id: string; action_id: string };
            set.add(permHash(`${row.module_id}:${row.action_id}`));
        }
    }

    return [...set];
}
