import { useModulesStore } from '@/stores/modules';

/**
 * Buka modul daftar hitam penyedia.
 *
 * @param {string} [fromModuleId] Modul sumber — dikirim di payload.
 * @returns {{ openVendorBlacklist: (row?: { vendor_id?: unknown, vendor_nama?: unknown, open_form?: boolean }) => void }}
 */
export function useVendorBlacklist(fromModuleId) {
    const modulesStore = useModulesStore();
    /** Modul yang membuka layar. */
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /**
     * Buka daftar. Bila `open_form` dan ada `vendor_id`, form catat langsung terbuka.
     * @param {{ vendor_id?: unknown, vendor_nama?: unknown, open_form?: boolean }} [row]
     */
    function openVendorBlacklist(row = {}) {
        const vendorId = String(row?.vendor_id ?? '').trim();
        const nama = String(row?.vendor_nama ?? '').trim();
        modulesStore.openModule(
            {
                module_id: 'vendor-blacklist',
                name: nama ? `Daftar hitam · ${nama}` : 'Daftar Hitam',
                icon: 'ti ti-circle-x',
            },
            false,
            {
                ...(vendorId ? { vendor_id: vendorId, vendor_nama: nama } : {}),
                ...(row?.open_form ? { open_form: true } : {}),
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    return { openVendorBlacklist };
}
