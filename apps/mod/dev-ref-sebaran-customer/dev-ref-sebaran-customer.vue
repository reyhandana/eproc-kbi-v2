<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { onMounted, ref, watch } from 'vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useUtils } from '@/composables/useUtils';
import { Chart as ChartJS, registerables } from 'chart.js';
import SebaranDashboardView from './components/SebaranDashboardView.vue';
import { defaultPeriodRange } from './helpers.ts';
import './dev-ref-sebaran-customer.css';

ChartJS.register(...registerables);

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'dev-ref-sebaran-customer';

// Dispatcher API + RBAC + formatter
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const { formatNumber, formatDate, formatUserFacingError } = useUtils();

// ============================================================
// LOCAL STATE
// ============================================================
/** Loading ringkasan. */
const loading = ref(false);
/** Error halaman. */
const pageError = ref('');
/** Payload summary. */
const summary = ref(null);
/** Opsi filter wilayah. */
const filterOptions = ref({ provinces: [], cities: [], country: 'Indonesia' });
/** Periode aktif. */
const period = ref(defaultPeriodRange());
/** Provinsi filter. */
const filterProvince = ref(null);
/** Kota filter. */
const filterCity = ref(null);
/** Mode peta. */
const mapMode = ref('sebaran');
/** Ref dashboard (invalidate map). */
const dashRef = ref(null);

// ============================================================
// HANDLERS
// ============================================================
/** Muat opsi filter. */
async function loadOptions() {
  if (!can('map_options')) return;
  try {
    const res = await module(MODULE_ID, 'map', 'options', {});
    const data = res.result ?? {};
    filterOptions.value = {
      provinces: Array.isArray(data.provinces) ? data.provinces : [],
      cities: Array.isArray(data.cities) ? data.cities : [],
      country: data.country || 'Indonesia',
    };
  } catch {
    // tetap lanjut tanpa picklist
  }
}

/** Muat ringkasan dashboard + peta. */
async function loadSummary() {
  if (!can('stats_summary') && !can('map_points') && !can('data_list')) {
    pageError.value = 'Anda tidak memiliki izin untuk melihat peta sebaran ini.';
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    let option = 'data';
    let action = 'list';
    if (can('stats_summary')) {
      option = 'stats';
      action = 'summary';
    } else if (can('map_points')) {
      option = 'map';
      action = 'points';
    }
    const res = await module(MODULE_ID, option, action, {
      period_from: period.value.from,
      period_to: period.value.to,
      province: filterProvince.value ?? '',
      city: filterCity.value ?? '',
    });
    summary.value = res.result ?? null;
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    summary.value = null;
  } finally {
    loading.value = false;
  }
}

/** Ubah periode. */
function onPeriodChange({ from, to }) {
  period.value = { from, to };
  void loadSummary();
}

/** Reset filter wilayah. */
function onResetFilters() {
  filterProvince.value = null;
  filterCity.value = null;
}

// ============================================================
// LIFECYCLE
// ============================================================
watch(filterProvince, (p) => {
  if (p && filterCity.value) {
    const city = (filterOptions.value.cities || []).find((c) => c.value === filterCity.value);
    if (city && city.province !== p) filterCity.value = null;
  }
});

watch([filterProvince, filterCity], () => {
  void loadSummary();
});

onMounted(() => {
  void loadOptions();
  void loadSummary();
});
</script>

<template>
  <div class="module-dev-ref-sebaran-customer">
    <AppPageAlert
      v-if="pageError"
      class="mb-2 shrink-0 mx-3 mt-2"
    >
      {{ pageError }}
    </AppPageAlert>

    <SebaranDashboardView
      ref="dashRef"
      v-model:province="filterProvince"
      v-model:city="filterCity"
      v-model:map-mode="mapMode"
      :summary="summary"
      :filter-options="filterOptions"
      :loading="loading"
      :format-number="formatNumber"
      :format-date="(d) => formatDate(d, 'DM3Y')"
      :period-from="period.from"
      :period-to="period.to"
      @period-change="onPeriodChange"
      @reset-filters="onResetFilters"
      @refresh="loadSummary"
    />
  </div>
</template>
