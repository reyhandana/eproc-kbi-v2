/** Modul tooling yang tidak masuk bundle production (selain prefiks dev-). */
export const FW_PROD_EXCLUDED_MODULE_IDS = new Set(['code-module', 'doc-teknis']);

/** true bila modul hanya untuk development — di-exclude dari build/route production. */
export function isFwDevOnlyModuleId(moduleId) {
    const id = String(moduleId ?? '').trim();
    if (!id) {
        return false;
    }
    if (FW_PROD_EXCLUDED_MODULE_IDS.has(id)) {
        return true;
    }
    return id.startsWith('dev-');
}

/** Saring daftar module_id untuk artefak production — semua modul disertakan (dev tools dipakai di production). */
export function filterModuleIdsForProduction(moduleIds, _isProduction) {
    return moduleIds;
}
