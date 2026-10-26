import { filterSelectableUserGroups, isUniversalUserGroupId } from './fwUniversalGroups.js';

/** Nilai `fw_sessions.group_id` untuk mode gabungan hak semua grup user. */
export const SESSION_GROUP_ALL = '*';

/**
 * Parse kolom `fw_groups.meta` dari boot / API menjadi objek.
 * @param {unknown} meta
 * @returns {Record<string, unknown>|null}
 */
export function parseGroupMeta(meta) {
    if (meta === null || meta === undefined) {
        return null;
    }
    if (typeof meta === 'object' && !Array.isArray(meta)) {
        return meta;
    }
    if (typeof meta === 'string') {
        const t = meta.trim();
        if (t === '' || t === '{}') {
            return null;
        }
        try {
            const parsed = JSON.parse(t);
            if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
                return parsed;
            }
        } catch {
            return null;
        }
    }
    return null;
}

/**
 * Ambil `first_load_module` dari meta grup.
 * @param {unknown} meta
 * @returns {string}
 */
export function firstLoadModuleFromMeta(meta) {
    const o = parseGroupMeta(meta);
    const raw = o?.first_load_module;
    return typeof raw === 'string' ? raw.trim() : raw != null && raw !== '' ? String(raw).trim() : '';
}

/**
 * Pilih satu grup sumber first load: grup aktif, atau level tertinggi bila mode All.
 * @param {Array<{ group_id?: string, level?: number }>} groups
 * @param {string|null|undefined} activeGroupId
 * @returns {Record<string, unknown>|null}
 */
export function pickGroupForFirstLoad(groups, activeGroupId) {
    const rows = filterSelectableUserGroups(groups);
    if (rows.length === 0) {
        return null;
    }

    const active = String(activeGroupId ?? '').trim();
    if (active !== '' && active !== SESSION_GROUP_ALL && !isUniversalUserGroupId(active)) {
        return rows.find((g) => String(g.group_id ?? '') === active) ?? null;
    }

    const sorted = [...rows].sort((a, b) => {
        const levelDiff = Number(b.level ?? 0) - Number(a.level ?? 0);
        if (levelDiff !== 0) {
            return levelDiff;
        }
        return String(a.group_id ?? '').localeCompare(String(b.group_id ?? ''));
    });

    return sorted[0] ?? null;
}

/**
 * Tentukan module_id startup: meta grup aktif (atau level tertinggi saat All), lalu fallback param10 user.
 * @param {{ groups?: unknown[], active_group_id?: string|null, user?: { param10?: unknown } }} auth
 * @returns {string}
 */
export function resolveStartupModuleId(auth) {
    const group = pickGroupForFirstLoad(auth?.groups, auth?.active_group_id);
    const fromGroup = firstLoadModuleFromMeta(group?.meta);
    if (fromGroup) {
        return fromGroup;
    }

    const raw = auth?.user?.param10;
    const fromUser = typeof raw === 'string' ? raw.trim() : raw != null && raw !== '' ? String(raw).trim() : '';
    if (fromUser) {
        return fromUser;
    }

    // Default sistem (Konfigurasi Tampilan). Kosong = biarkan resolveHomeModuleId memakai dashboard.
    const fromSystem = auth?.config?.ui_startup_module_id;
    return typeof fromSystem === 'string'
        ? fromSystem.trim()
        : fromSystem != null && fromSystem !== ''
          ? String(fromSystem).trim()
          : '';
}

/** Fallback home bila grup/user belum set first_load_module. */
export const DEFAULT_HOME_MODULE_ID = 'dashboard';

/**
 * Modul home yang selalu dibuka: first-load grup/user, atau dashboard.
 * @param {{ groups?: unknown[], active_group_id?: string|null, user?: { param10?: unknown } }} auth
 */
export function resolveHomeModuleId(auth) {
    return resolveStartupModuleId(auth) || DEFAULT_HOME_MODULE_ID;
}

/**
 * Rencana buka tab first-load di samping deep-link URL (refresh `/m/{slug}`).
 * @param {{ startupModuleId?: string|null, deepLinkModuleId?: string|null, alreadyOpen?: boolean }} input
 * @returns {{ open: boolean, activate: boolean }}
 */
export function planStartupModuleOpen({ startupModuleId, deepLinkModuleId, alreadyOpen } = {}) {
    const startup = String(startupModuleId ?? '').trim();
    if (!startup || alreadyOpen) {
        return { open: false, activate: false };
    }
    const deep = String(deepLinkModuleId ?? '').trim();
    if (deep && deep !== startup) {
        return { open: true, activate: false };
    }
    return { open: true, activate: true };
}

/**
 * Tab first-load (biasanya dashboard) dikunci; `tab-no-close` juga tidak bisa ditutup.
 * @param {string} moduleId
 * @param {unknown} onview
 * @param {string} startupModuleId
 */
export function isModuleTabClosable(moduleId, onview, startupModuleId) {
    const id = String(moduleId ?? '').trim();
    const startup = String(startupModuleId ?? '').trim();
    if (id && startup && id === startup) {
        return false;
    }
    return String(onview ?? 'tabpanel') !== 'tab-no-close';
}
