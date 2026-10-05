<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { onMounted, ref, watch } from 'vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useFwDashboardSource } from '@/composables/useFwDashboardSource';
import { useRbac } from '@/composables/useRbac';
import { useUtils } from '@/composables/useUtils';
import { useVendorEdit } from '@/composables/useVendorEdit';
import { useModulesStore } from '@/stores/modules';
import VendorDashboardView from './components/VendorDashboardView.vue';
import './dashboard-vendor.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'dashboard-vendor';

// Dispatcher API + RBAC + sumber data dashboard (live di production)
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const { formatUserFacingError } = useUtils();
const { dataSource, sourceOptions, dummySelectable, isDummyActive, apiPayload } =
    useFwDashboardSource(MODULE_ID);
const modulesStore = useModulesStore();
const { openVendorCreate, openVendorEdit } = useVendorEdit(MODULE_ID);

// ============================================================
// LOCAL STATE
// ============================================================
/** Flag loading ringkasan. */
const loading = ref(false);
/** Pesan error muat halaman. */
const pageError = ref('');
/** Payload ringkasan dashboard vendor. */
const summary = ref(null);

// ============================================================
// HANDLERS
// ============================================================
/** Muat ringkasan dashboard vendor dari API. */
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
        const res = await module(MODULE_ID, option, action, apiPayload());
        summary.value = res.result ?? null;
    } catch (e) {
        pageError.value = formatUserFacingError(e);
        summary.value = null;
    } finally {
        loading.value = false;
    }
}

/** Buka modul profil penyedia untuk melengkapi data. */
function handleCompleteProfile() {
    const vendorId = summary.value?.vendor?.vendor_id;
    if (vendorId) {
        openVendorEdit({ vendor_id: vendorId, vendor_nama: summary.value?.vendor?.nama });
    } else {
        openVendorCreate();
    }
}

/** Buka modul lain lewat tab (navigasi akses cepat — bukan pemanggilan API modul lain); tab yang sudah terbuka diaktifkan ulang. */
function handleOpenModule(moduleId, name, icon) {
    modulesStore.openModule({ module_id: moduleId, name, icon });
}

// ============================================================
// LIFECYCLE
// ============================================================
watch(dataSource, () => {
    void loadSummary();
});

onMounted(() => {
    void loadSummary();
});
</script>

<template>
    <div class="module-dashboard-vendor">
        <AppPageAlert
            v-if="pageError"
            class="mb-2 shrink-0 mx-3 mt-2"
        >
            {{ pageError }}
        </AppPageAlert>

        <VendorDashboardView
            v-model:data-source="dataSource"
            :summary="summary"
            :loading="loading"
            :source-options="sourceOptions"
            :dummy-selectable="dummySelectable"
            :is-dummy-active="isDummyActive"
            @complete-profile="handleCompleteProfile"
            @open-module="handleOpenModule"
        />
    </div>
</template>
