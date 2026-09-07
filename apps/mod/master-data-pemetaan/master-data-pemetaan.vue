<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, ref } from 'vue';
import Tag from 'primevue/tag';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useUtils } from '@/composables/useUtils';
import PemetaanView from './components/PemetaanView.vue';
import '../_shared/eprocMasterData.css';

// ============================================================
// CONSTANTS
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'master-data-pemetaan';

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + format error halaman
const { module } = useApi();
const { formatUserFacingError } = useUtils();

// ============================================================
// LOCAL STATE
// ============================================================
/** Error muat halaman. */
const pageError = ref('');
/** Ringkasan jumlah dari data_list. */
const summary = ref(null);

/** KPI ringkasan pemetaan. */
const kpiItems = computed(() => {
  if (!summary.value) return [];
  return [{ key: 'metode_tahap', label: 'Pemetaan', value: summary.value.metode_tahap ?? 0 }];
});

/** Muat ringkasan modul. */
async function loadSummary() {
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'data', 'list', {});
    summary.value = res.result ?? res;
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    summary.value = null;
  }
}

onMounted(loadSummary);
</script>

<template>
  <div class="module-master-data module-master-data-pemetaan">
    <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

    <div class="emd-shell">
      <header class="emd-shell-header">
        <div class="emd-shell-header-text">
          <h1 class="emd-title">Pemetaan Metode–Tahap</h1>
          <p class="emd-subtitle">
            Hubungkan tahap katalog ke metode pengadaan per tenant. Atur urutan, kewajiban, dan visibilitas ke vendor.
          </p>
          <div v-if="kpiItems.length" class="emd-kpi" aria-label="Ringkasan pemetaan">
            <Tag
              v-for="item in kpiItems"
              :key="item.key"
              :value="`${item.label}: ${item.value}`"
              severity="secondary"
            />
          </div>
        </div>
      </header>

      <div class="emd-shell-body">
        <PemetaanView @changed="loadSummary" />
      </div>
    </div>
  </div>
</template>
