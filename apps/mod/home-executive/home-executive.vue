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
import { useProcReqView } from '@/composables/useProcReqView';
import { useRbac } from '@/composables/useRbac';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import HomeExecutiveHomeView from './components/HomeExecutiveHomeView.vue';
import './home-executive.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'home-executive';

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
/** Buka detail paket pengadaan di tab procurement-paket-view. */
const { openProcReqView } = useProcReqView(MODULE_ID);
/** Buka detail kontrak di tab contract-view. */
const { openContractView } = useContractView(MODULE_ID);

// ============================================================
// LOCAL STATE
// ============================================================
/** Flag loading ringkasan. */
const loading = ref(false);
/** Pesan error muat halaman. */
const pageError = ref('');
/** Payload ringkasan beranda eksekutif. */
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

/** Buka detail paket dari daftar kerja. */
function handleOpenPaket(row) {
    if (!row?.paket_id) return;
    openProcReqView({
        proc_req_id: row.paket_id,
        proc_req_judul: row.judul,
        proc_req_nomor: row.kode,
    });
}

/** Buka detail kontrak dari antrian kontrak aktif. */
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
    <div class="module-home-executive">
        <AppPageAlert
            v-if="pageError"
            class="mb-2 shrink-0 mx-3 mt-2"
        >
            {{ pageError }}
        </AppPageAlert>

        <HomeExecutiveHomeView
            :summary="summary"
            :loading="loading"
            @open-module="handleOpenModule"
            @open-paket="handleOpenPaket"
            @open-contract="handleOpenContract"
        />
    </div>
</template>
