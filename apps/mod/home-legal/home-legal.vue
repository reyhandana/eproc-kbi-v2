<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { onMounted, ref, watch } from 'vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useActorInstansiContext } from '@/composables/useActorInstansiContext';
import { useApi } from '@/composables/useApi';
import { useContractView } from '@/composables/useContractView';
import { useFwDashboardSource } from '@/composables/useFwDashboardSource';
import { useRbac } from '@/composables/useRbac';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import HomeLegalHomeView from './components/HomeLegalHomeView.vue';
import './home-legal.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'home-legal';

// Dispatcher API + RBAC + sumber data (live; tanpa switch demo di UI)
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const { formatUserFacingError } = useUtils();
/** Payload `data_source=live` untuk stats/list. */
const { apiPayload } = useFwDashboardSource(MODULE_ID, { defaultSource: 'live' });
/** Konteks instansi aktif untuk scope tenant beranda. */
const {
    workContextReady,
    workContextError,
    loadInstansiOptions,
    withWorkContext,
} = useActorInstansiContext(MODULE_ID);
const modulesStore = useModulesStore();
/** Buka detail kontrak di tab contract-view. */
const { openContractView } = useContractView(MODULE_ID);

// ============================================================
// LOCAL STATE
// ============================================================
/** Flag loading ringkasan. */
const loading = ref(false);
/** Pesan error muat halaman. */
const pageError = ref('');
/** Payload ringkasan beranda legal. */
const summary = ref(null);

// ============================================================
// HANDLERS
// ============================================================
/** Muat ringkasan beranda dari API modul ini. */
async function loadSummary() {
    if (!can('stats_summary') && !can('data_list')) {
        pageError.value = 'Anda tidak memiliki izin untuk melihat beranda ini.';
        return;
    }
    loading.value = true;
    pageError.value = '';
    try {
        const option = can('stats_summary') ? 'stats' : 'data';
        const action = can('stats_summary') ? 'summary' : 'list';
        const res = await module(MODULE_ID, option, action, apiPayload(withWorkContext({})));
        summary.value = res.result ?? null;
    } catch (e) {
        pageError.value = formatUserFacingError(e);
        summary.value = null;
    } finally {
        loading.value = false;
    }
}

/** Buka modul lain lewat tab (navigasi — bukan pemanggilan API modul lain). */
function handleOpenModule(moduleId, name, icon) {
    modulesStore.openModule({ module_id: moduleId, name, icon });
}

/** Buka detail kontrak dari daftar kerja atau antrian. */
function handleOpenContract(row) {
    if (!row?.contract_id) return;
    openContractView({
        contract_id: row.contract_id,
        contract_title: row.judul,
        contract_nomor: row.kode,
    });
}

// ============================================================
// LIFECYCLE
// ============================================================
onMounted(async () => {
    await loadInstansiOptions();
    if (workContextReady.value) {
        void loadSummary();
    } else if (workContextError.value) {
        pageError.value = workContextError.value;
    }
});

watch(workContextReady, (ready) => {
    if (ready) void loadSummary();
});
</script>

<template>
    <div class="module-home-legal">
        <AppPageAlert
            v-if="pageError"
            class="mb-2 shrink-0 mx-3 mt-2"
        >
            {{ pageError }}
        </AppPageAlert>

        <HomeLegalHomeView
            :summary="summary"
            :loading="loading"
            @open-module="handleOpenModule"
            @open-contract="handleOpenContract"
        />
    </div>
</template>
