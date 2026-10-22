import { useModulesStore } from '@/stores/modules';

/**
 * Buka detail sesi Beauty Contest (`stage-beauty-contest-view`) sebagai **modal** (hanya baca).
 *
 * @param {string} [fromModuleId] Modul sumber (biasanya procurement-process).
 * @returns {{ openStageBeautyContestView: (row: unknown) => void }}
 */
export function useStageBeautyContestView(fromModuleId) {
    const modulesStore = useModulesStore();
    /** Modul yang membuka detail sesi. */
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /**
     * @param {unknown} row `{ beauty_contest_sesi_id, paket_id?, paket_tahap_id?, paket_kode?, paket_judul? }`.
     */
    function openStageBeautyContestView(row) {
        const o = row && typeof row === 'object' ? /** @type {Record<string, unknown>} */ (row) : {};
        const aid = String(o.beauty_contest_sesi_id ?? '').trim();
        if (!aid) return;
        const nomor = String(o.paket_kode ?? '').trim();

        void modulesStore.openModule(
            {
                module_id: 'stage-beauty-contest-view',
                name: nomor ? `Detail Beauty Contest · ${nomor}` : 'Detail Beauty Contest',
                icon: 'pi pi-eye',
            },
            true,
            {
                beauty_contest_sesi_id: aid,
                ...(o.paket_id ? { paket_id: String(o.paket_id) } : {}),
                ...(o.paket_tahap_id ? { paket_tahap_id: String(o.paket_tahap_id) } : {}),
                paket_judul: String(o.paket_judul ?? '').trim() || null,
                paket_kode: nomor || null,
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            false,
            { size: 'form', maximizable: true, width: 'min(88rem, 96vw)' },
        );
    }

    return { openStageBeautyContestView };
}
