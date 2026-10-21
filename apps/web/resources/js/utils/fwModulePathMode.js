/**
 * Mode path publik modul (URL browser + dispatcher API).
 * VITE_FW_MODULE_PATH_BY_ID=true → pakai module_id (cocok untuk development).
 * Default / false → pakai fw_modules.slug (opaque) bila tersedia.
 */

/** true bila path publik harus memakai module_id, bukan slug. */
export function useModuleIdInPublicPath() {
    return String(import.meta.env.VITE_FW_MODULE_PATH_BY_ID ?? '')
        .trim()
        .toLowerCase() === 'true';
}
