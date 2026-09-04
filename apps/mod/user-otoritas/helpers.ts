/**
 * Group framework yang disembunyikan di modul user-otoritas (list & kelola).
 * Pengguna yang tergabung salah satu group ini juga disembunyikan dari list user.
 */
export const HIDDEN_MANAGED_GROUP_IDS = ['developer', 'internal-developer', 'admin'] as const;

/** Cek apakah group_id termasuk group yang tidak dikelola di modul ini. */
export function isHiddenManagedGroup(groupId: unknown): boolean {
    const id = String(groupId ?? '').trim();
    return (HIDDEN_MANAGED_GROUP_IDS as readonly string[]).includes(id);
}

/**
 * module_id tools developer tambahan (tanpa prefiks `dev-`).
 * Ditambah bila menu tidak berisi "Developer" atau join fw_modules gagal.
 */
export const EXTRA_DEVELOPER_MODULE_IDS = ['code-module', 'log-user-activity'] as const;

/**
 * Kenali modul developer:
 * - module_id berawalan `dev-`, atau
 * - fw_modules.menu mengandung "Developer" (case-insensitive), atau
 * - module_id ada di EXTRA_DEVELOPER_MODULE_IDS
 */
export function isDeveloperModule(moduleId: unknown, menu?: unknown): boolean {
    const mid = String(moduleId ?? '').trim().toLowerCase();
    if (mid === '') {
        return false;
    }
    if (mid.startsWith('dev-')) {
        return true;
    }
    if ((EXTRA_DEVELOPER_MODULE_IDS as readonly string[]).includes(mid)) {
        return true;
    }
    const menuStr = String(menu ?? '');
    if (menuStr !== '' && /developer/i.test(menuStr)) {
        return true;
    }

    return false;
}
