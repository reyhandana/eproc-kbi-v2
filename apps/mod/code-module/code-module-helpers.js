/** Label box untuk modul tanpa grup menu (akar pohon, tanpa folder). */
export const MENU_PREVIEW_ORPHAN_BRAND = 'Lainnya';

/**
 * Normalisasi `fw_modules.meta` (objek atau string JSON).
 * @param {unknown} raw
 * @returns {Record<string, unknown>}
 */
export function normalizeMetaObject(raw) {
    if (raw == null) {
        return {};
    }
    if (typeof raw === 'string') {
        try {
            const j = JSON.parse(raw);
            return typeof j === 'object' && j !== null && !Array.isArray(j) ? { ...j } : {};
        } catch {
            return {};
        }
    }
    if (typeof raw === 'object' && !Array.isArray(raw)) {
        return { ...raw };
    }
    return {};
}

/**
 * Apakah tab modul harus meminta konfirmasi sebelum ditutup.
 * Default: **ya** jika `confirmOnClose` tidak ada, null, atau string kosong di `meta`.
 * Hanya nilai yang terkonversi ke angka **0** yang menonaktifkan.
 *
 * @param {unknown} rawMeta — kolom `meta` (objek / string JSON / null)
 * @returns {boolean}
 */
export function metaConfirmOnCloseEnabled(rawMeta) {
    const o = normalizeMetaObject(rawMeta);
    if (!Object.prototype.hasOwnProperty.call(o, 'confirmOnClose')) {
        return true;
    }
    const v = o.confirmOnClose;
    if (v === null || v === undefined) {
        return true;
    }
    if (typeof v === 'string' && v.trim() === '') {
        return true;
    }
    return Number(v) !== 0;
}

/**
 * Payload update modul — wajib lengkap karena backend `module.update` mengisi default dari `module_id` jika field kosong.
 * @param {Record<string, unknown>} row
 */
export function moduleRowToUpdatePayload(row) {
    return {
        module_id: row.module_id,
        module: row.module ?? '',
        name: row.name ?? row.module_id,
        description: row.description || null,
        menu: row.menu || null,
        icon: row.icon || null,
        active: row.active ? 1 : 0,
        onmenu: row.onmenu ? 1 : 0,
        onview: row.onview ?? 'tabpanel',
        sort_order: Number(row.sort_order) || 0,
        meta: row.meta ?? null,
    };
}
