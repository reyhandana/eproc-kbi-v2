/** Modul dev dengan akses filesystem — guard env tambahan (DB explorer & backup hanya RBAC). */
const HIGH_RISK_DEV_MODULES = new Set(['dev-file-explorer']);

function parseBool(raw: string | undefined, fallback: boolean): boolean {
    if (raw === undefined || raw.trim() === '') {
        return fallback;
    }
    const v = raw.trim().toLowerCase();
    return v === 'true' || v === '1' || v === 'yes';
}

/** Mode akses modul developer: enabled | restricted | disabled. */
function devToolsMode(): 'enabled' | 'restricted' | 'disabled' {
    const raw = (process.env.FW_DEV_TOOLS_MODE ?? '').trim().toLowerCase();
    if (raw === 'enabled' || raw === 'restricted' || raw === 'disabled') {
        return raw;
    }
    return process.env.NODE_ENV === 'production' ? 'restricted' : 'enabled';
}

/**
 * Guard modul file explorer — dipanggil setelah RBAC.
 * DB Explorer & Backup DB tidak memakai guard ini (hanya otorisasi action).
 */
export function assertDevToolsModuleAllowed(moduleId: string): void {
    if (!HIGH_RISK_DEV_MODULES.has(moduleId)) {
        return;
    }

    const mode = devToolsMode();
    if (mode === 'enabled') {
        return;
    }
    if (mode === 'disabled') {
        throw new Error('ERR_RBAC_403: Modul file explorer tidak tersedia di lingkungan ini.');
    }

    if (parseBool(process.env.FW_DEV_TOOLS_HIGH_RISK, false)) {
        return;
    }

    throw new Error('ERR_RBAC_403: Modul file explorer tidak tersedia. Hubungi administrator.');
}
