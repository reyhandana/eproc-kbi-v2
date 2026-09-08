import { computed, ref } from 'vue';
import { useApi } from '@/composables/useApi';
import { parseInstansiId, resolveEffectiveInstansiId, useUserInstansi } from '@/composables/useUserInstansi';

/** Payload picklist instansi: array langsung atau legacy terbungkus. */
export function unwrapInstansiPicklist(data) {
    return Array.isArray(data) ? data : (data?.result ?? []);
}

/**
 * Toolbar picklist instansi modul domain (`user_instansi`).
 * Query memakai jabatan utama (`is_primary=1`) kecuali user memilih instansi lain bila >1 opsi.
 * Vue memanggil action picklist **modul layar ini**, bukan `module('master-organisasi')`.
 *
 * @param {string} moduleId — module_id layar pemanggil
 * @param {{ picklistOption?: string, picklistAction?: string }} [options]
 */
export function useInstansiToolbar(moduleId, options = {}) {
    const picklistOption = options.picklistOption ?? 'picklist';
    const picklistAction = options.picklistAction ?? 'instansi';
    const { module } = useApi();
    const { instansiList, instansiId, toolbarInstansiId } = useUserInstansi();

    /** Opsi Select instansi. */
    const instansiOptions = ref([]);
    /** Baris instansi terpilih (hanya bila >1 opsi). */
    const curInstansi = ref(null);
    /** Tampilkan Select bila lebih dari satu baris `user_instansi`. */
    const showInstansiSelect = computed(() => instansiOptions.value.length > 1);

    /** ID instansi untuk request API modul. */
    function effectiveInstansiId() {
        const rows = instansiOptions.value;
        return resolveEffectiveInstansiId({
            picklistVisible: rows.length > 1,
            selectedInstansiRow: curInstansi.value,
            primaryInstansiId: instansiId.value,
            singleInstansiRow: rows.length === 1 ? rows[0] : null,
        });
    }

    /** Set pilihan Select hanya bila >1 instansi (default: instansi jabatan utama). */
    function resolveCurInstansiSelection() {
        const rows = instansiOptions.value;
        if (rows.length <= 1) {
            curInstansi.value = null;
            return;
        }
        const preferred = toolbarInstansiId(null, 1);
        const prevId = parseInstansiId(curInstansi.value?.instansi_id);
        const still = prevId != null ? rows.find((o) => parseInstansiId(o.instansi_id) === prevId) : null;
        const match =
            preferred != null
                ? rows.find((o) => parseInstansiId(o.instansi_id) === preferred)
                : null;
        curInstansi.value = still ?? match ?? rows[0];
    }

    /** Muat opsi picklist dari boot `user_context` atau API modul pemanggil. */
    async function loadInstansi() {
        const bootList = instansiList.value ?? [];
        if (bootList.length) {
            instansiOptions.value = bootList;
            resolveCurInstansiSelection();
            return;
        }
        try {
            const res = await module(moduleId, picklistOption, picklistAction, {});
            instansiOptions.value = unwrapInstansiPicklist(res.result);
            resolveCurInstansiSelection();
        } catch {
            instansiOptions.value = [];
            curInstansi.value = null;
        }
    }

    return {
        instansiOptions,
        curInstansi,
        showInstansiSelect,
        effectiveInstansiId,
        loadInstansi,
        resolveCurInstansiSelection,
    };
}
