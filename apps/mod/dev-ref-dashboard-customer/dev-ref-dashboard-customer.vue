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
import { Chart as ChartJS, registerables } from 'chart.js';
import DashboardView from './components/DashboardView.vue';
import { defaultPeriodRange } from './helpers.ts';
import './dev-ref-dashboard-customer.css';

ChartJS.register(...registerables);

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'dev-ref-dashboard-customer';

// Dispatcher API + RBAC + sumber data dashboard
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const { formatNumber, formatCurrency, formatDate, formatUserFacingError } = useUtils();
const { dataSource, sourceOptions, dummySelectable, isDummyActive, apiPayload } =
  useFwDashboardSource(MODULE_ID, { defaultSource: 'dummy', forceInDev: true });

// ============================================================
// LOCAL STATE
// ============================================================
/** Flag loading ringkasan. */
const loading = ref(false);
/** Pesan error muat halaman. */
const pageError = ref('');
/** Payload stats.summary. */
const summary = ref(null);
/** Periode filter aktif. */
const period = ref(defaultPeriodRange());

// ============================================================
// HANDLERS
// ============================================================
/** Muat ringkasan dashboard dari API. */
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
    const res = await module(
      MODULE_ID,
      option,
      action,
      apiPayload({
        period_from: period.value.from,
        period_to: period.value.to,
      }),
    );
    summary.value = res.result ?? null;
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    summary.value = null;
  } finally {
    loading.value = false;
  }
}

/** Ubah rentang periode dari UI. */
function onPeriodChange({ from, to }) {
  period.value = { from, to };
  void loadSummary();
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
  <div class="module-dev-ref-dashboard-customer">
    <AppPageAlert
      v-if="pageError"
      class="mb-2 shrink-0 mx-3 mt-2"
    >
      {{ pageError }}
    </AppPageAlert>

    <DashboardView
      v-model:data-source="dataSource"
      :summary="summary"
      :loading="loading"
      :format-number="formatNumber"
      :format-currency="formatCurrency"
      :format-date="(d) => formatDate(d, 'DM3Y')"
      :source-options="sourceOptions"
      :dummy-selectable="dummySelectable"
      :is-dummy-active="isDummyActive"
      @period-change="onPeriodChange"
    />
  </div>
</template>
