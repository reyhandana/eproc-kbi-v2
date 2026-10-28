<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { onMounted, ref, watch } from 'vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useActorInstansiContext } from '@/composables/useActorInstansiContext';
import { useApi } from '@/composables/useApi';
import { useFwDashboardSource } from '@/composables/useFwDashboardSource';
import { useRbac } from '@/composables/useRbac';
import { useUtils } from '@/composables/useUtils';
import { useProcurementProcess } from '@/composables/useProcurementProcess';
import { useModulesStore } from '@/stores/modules';
import DashboardHomeView from './components/DashboardHomeView.vue';
import './dashboard.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'dashboard';

// Dispatcher API + RBAC + sumber data dashboard (live; tanpa switch demo di UI)
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const { formatUserFacingError } = useUtils();
/** Payload `data_source=live` untuk stats/list. */
const { apiPayload } = useFwDashboardSource(MODULE_ID, { defaultSource: 'live' });
/** Konteks instansi aktif untuk scope tenant dashboard. */
const {
    workContextReady,
    workContextError,
    loadInstansiOptions,
    withWorkContext,
} = useActorInstansiContext(MODULE_ID);
const modulesStore = useModulesStore();
/** Buka kertas kerja tahapan pengadaan. */
const { openProcurementProcess } = useProcurementProcess(MODULE_ID);

// ============================================================
// LOCAL STATE
// ============================================================
/** Flag loading ringkasan. */
const loading = ref(false);
/** Pesan error muat halaman. */
const pageError = ref('');
/** Payload ringkasan beranda pengadaan. */
const summary = ref(null);

// ============================================================
// HANDLERS
// ============================================================
/** Muat ringkasan beranda dari API modul ini. */
async function loadSummary() {
    if (!can('stats_summary') && !can('data_list')) {
        pageError.value = 'Anda tidak memiliki izin untuk melihat dashboard ini.';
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

/** Buka kertas kerja untuk satu paket prioritas. */
function handleOpenProcess(row) {
    if (!row?.paket_id) return;
    openProcurementProcess({
        ...row,
        paket_kode: row.kode,
        paket_judul: row.judul,
    });
}

/** Ambil module_id dari path /m/{id}. Salinan lokal — helpers.ts tidak diimpor ke browser. */
function moduleIdFromDeepLink(deepLink) {
    const m = String(deepLink ?? '').trim().match(/^\/m\/([^/?#]+)/);
    return m?.[1] ?? 'inbox';
}

/** Buka modul persetujuan dari deep_link baris antrian. */
function handleOpenApproval(row) {
    const moduleId = moduleIdFromDeepLink(row?.deep_link);
    modulesStore.openModule({
        module_id: moduleId,
        name: row?.tipe_label || 'Persetujuan',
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
    <div class="module-dashboard">
        <AppPageAlert
            v-if="pageError"
            class="mb-2 shrink-0 mx-3 mt-2"
        >
            {{ pageError }}
        </AppPageAlert>

        <DashboardHomeView
            :summary="summary"
            :loading="loading"
            @open-module="handleOpenModule"
            @open-process="handleOpenProcess"
            @open-approval="handleOpenApproval"
        />
    </div>
</template>
