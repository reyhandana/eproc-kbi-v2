<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, ref } from 'vue';
import Tag from 'primevue/tag';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useUtils } from '@/composables/useUtils';
import ProfilEvaluasiView from './components/ProfilEvaluasiView.vue';
import '../_shared/eprocMasterData.css';

// ============================================================
// CONSTANTS
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'master-data-profil-evaluasi';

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

/** KPI ringkasan profil evaluasi. */
const kpiItems = computed(() => {
  if (!summary.value) return [];
  return [
    { key: 'evaluasi_metode', label: 'Profil', value: summary.value.evaluasi_metode ?? 0 },
    { key: 'evaluasi_formula', label: 'Formula', value: summary.value.evaluasi_formula ?? 0 },
    { key: 'bidding_tipe_ronde', label: 'Tipe ronde', value: summary.value.bidding_tipe_ronde ?? 0 },
  ];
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
  <div class="module-master-data module-master-data-profil-evaluasi">
    <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

    <div class="emd-shell">
      <header class="emd-shell-header">
        <div class="emd-shell-header-text">
          <h1 class="emd-title">Profil Evaluasi</h1>
          <p class="emd-subtitle">
            Susun profil evaluasi dari katalog formula, atur komponen berbobot, dan tetapkan default pada metode atau jenis pengadaan.
          </p>
          <div v-if="kpiItems.length" class="emd-kpi" aria-label="Ringkasan profil evaluasi">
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
        <ProfilEvaluasiView @changed="loadSummary" />
      </div>
    </div>
  </div>
</template>
