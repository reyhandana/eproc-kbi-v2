/** Nilai sesi gabungan hak semua grup (selaras server). */
const SESSION_GROUP_ALL = '*';

/** Grup baseline yang dimiliki semua akun — tidak ditampilkan di pemilih grup aktif. */
export const FW_UNIVERSAL_GROUP_IDS = new Set(['grp-staf', 'grp-staff']);

/** Apakah `group_id` grup universal (semua user). */
export function isUniversalUserGroupId(groupId) {
    const g = String(groupId ?? '').trim();
    return g !== '' && FW_UNIVERSAL_GROUP_IDS.has(g);
}

/** Filter baris grup boot untuk UI pemilih grup aktif. */
export function filterSelectableUserGroups(groups) {
    if (!Array.isArray(groups)) {
        return [];
    }
    return groups.filter((g) => g && typeof g === 'object' && !isUniversalUserGroupId(g.group_id));
}

/**
 * Nama tampilan grup aktif dari daftar yang dapat dipilih.
 * @param {unknown} groups
 * @param {string|null|undefined} activeGroupId
 */
export function resolveActiveGroupDisplayName(groups, activeGroupId) {
    const selectable = filterSelectableUserGroups(groups);
    const active = String(activeGroupId ?? '').trim();

    if (active === SESSION_GROUP_ALL) {
        return 'All - Semua';
    }

    const match = selectable.find((g) => String(g.group_id ?? '') === active);
    if (match?.name && String(match.name).trim()) {
        return String(match.name).trim();
    }
    if (match?.group_id) {
        return String(match.group_id);
    }

    if (selectable.length === 1) {
        const only = selectable[0];
        if (only?.name && String(only.name).trim()) {
            return String(only.name).trim();
        }
        return String(only?.group_id ?? '—');
    }

    return active && !isUniversalUserGroupId(active) ? active : '—';
}
