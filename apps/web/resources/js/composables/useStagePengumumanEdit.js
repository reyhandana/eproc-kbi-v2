import { useModulesStore } from '@/stores/modules';

/**
 * Buka form ubah tahap Pengumuman (`stage-pengumuman-edit`) sebagai **modal** (bukan tab).
 *
 * @param {string} [fromModuleId] Modul sumber (biasanya procurement-process / stage-pengumuman).
 * @returns {{ openStagePengumumanEdit: (row: unknown) => void }}
 */
export function useStagePengumumanEdit(fromModuleId) {
    const modulesStore = useModulesStore();
    /** Modul yang membuka form. */
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /**
     * @param {unknown} row `{ paket_id, paket_tahap_id?, paket_kode?, paket_judul?, mode? }` atau UUID paket.
     * `mode: 'periode'` hanya membuka isian periode pendaftaran.
     */
    function openStagePengumumanEdit(row) {
        const o = row && typeof row === 'object' ? /** @type {Record<string, unknown>} */ (row) : {};
        const id = String(typeof row === 'string' ? row : (o.paket_id ?? o.id ?? '')).trim();
        if (!id) return;
        const judul = String(o.paket_judul ?? '').trim() || 'Pengumuman';
        const nomor = String(o.paket_kode ?? '').trim();
        const tahapId = String(o.paket_tahap_id ?? '').trim();
        /** Dialog khusus dua tanggal pendaftaran, bukan form pengumuman penuh. */
        const hanyaPeriode = String(o.mode ?? '') === 'periode';

        void modulesStore.openModule(
            {
                module_id: 'stage-pengumuman-edit',
                name: hanyaPeriode ? 'Atur periode pendaftaran' : (nomor ? `Pengumuman · ${nomor}` : 'Ubah Pengumuman'),
                icon: hanyaPeriode ? 'pi pi-calendar' : 'pi pi-megaphone',
            },
            true,
            {
                paket_id: id,
                ...(tahapId ? { paket_tahap_id: tahapId } : {}),
                paket_judul: judul,
                paket_kode: nomor || null,
                ...(hanyaPeriode ? { mode: 'periode' } : {}),
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            false,
            hanyaPeriode
                ? { size: 'md', maximizable: false, width: 'min(32rem, 96vw)' }
                : { size: 'form', maximizable: true, width: 'min(56rem, 96vw)' },
        );
    }

    return { openStagePengumumanEdit };
}
