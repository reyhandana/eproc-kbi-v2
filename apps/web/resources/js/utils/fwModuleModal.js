/**
 * Ukuran dialog shell saat modul dibuka sebagai modal (`openModule(..., asModal)`).
 * Preset sm/md/form selaras AppModalDialog; `module` = default shell lama (~1100px).
 */
export const MODULE_MODAL_SIZE_WIDTH = {
    sm: 'min(26rem, 96vw)',
    md: 'min(28rem, 96vw)',
    form: 'min(52rem, 96vw)',
    module: 'min(1100px, 92vw)',
};

/** Parse `fw_modules.meta` (objek atau JSON string). */
function parseModuleMeta(meta) {
    if (meta == null) {
        return {};
    }
    if (typeof meta === 'string') {
        try {
            const parsed = JSON.parse(meta);
            return parsed && typeof parsed === 'object' ? parsed : {};
        } catch {
            return {};
        }
    }
    return typeof meta === 'object' ? meta : {};
}

/**
 * Resolusi opsi ukuran modal modul.
 * Prioritas: `opts` pemanggil → `meta.modal*` / `meta.modal` → default `module`.
 *
 * @param {object|null|undefined} module Modul dari menu / resolveModule
 * @param {{ size?: string, width?: string, maximizable?: boolean }|null|undefined} opts Dari openModule arg ke-5
 * @returns {{ size: string, width: string, dialogWidth: string, maximizable: boolean }}
 */
export function resolveModuleModalOptions(module, opts = null) {
    const meta = parseModuleMeta(module?.meta);
    const metaModal =
        meta.modal != null && typeof meta.modal === 'object' && !Array.isArray(meta.modal)
            ? meta.modal
            : {};
    const caller = opts != null && typeof opts === 'object' ? opts : {};

    /** Lebar CSS eksplisit (mengalahkan size). */
    const width = String(
        caller.width ?? meta.modalWidth ?? metaModal.width ?? '',
    ).trim();

    /** Preset: sm | md | form | module. */
    const rawSize = String(
        caller.size ?? meta.modalSize ?? metaModal.size ?? 'module',
    )
        .trim()
        .toLowerCase();
    const size = Object.prototype.hasOwnProperty.call(MODULE_MODAL_SIZE_WIDTH, rawSize)
        ? rawSize
        : 'module';

    const maximizable = Boolean(
        caller.maximizable ?? meta.modalMaximizable ?? metaModal.maximizable ?? false,
    );

    const dialogWidth = width || MODULE_MODAL_SIZE_WIDTH[size];

    return { size, width, dialogWidth, maximizable };
}
