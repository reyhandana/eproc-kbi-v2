<script setup>
/**
 * Layar dashboard portofolio kontrak — KPI baca-saja, tanpa shell CRUD.
 */
import { computed, onMounted, reactive, ref, watch } from 'vue';
import ProgressSpinner from 'primevue/progressspinner';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useActorInstansiContext } from '@/composables/useActorInstansiContext';
import { useApi } from '@/composables/useApi';
import { useFwDashboardSource } from '@/composables/useFwDashboardSource';
import { useRbac } from '@/composables/useRbac';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import ContractDashboardView from './components/ContractDashboardView.vue';
import './contract-dashboard.css';

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'contract-dashboard';

// Dispatcher API + RBAC + sumber data
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const { formatNumber, formatRupiah, formatRupiahCompact, formatUserFacingError } = useUtils();
const auth = useAuthStore();
const { dataSource, sourceOptions, dummySelectable, isDummyActive, apiPayload } =
  useFwDashboardSource(MODULE_ID, { defaultSource: 'live', forceInDev: true });
const {
  workContextReady,
  workContextError,
  loadInstansiOptions,
  withWorkContext,
} = useActorInstansiContext(MODULE_ID);

/** Flag loading ringkasan. */
const loading = ref(false);
/** Pesan error muat halaman. */
const pageError = ref('');
/** Payload KPI. */
const summary = ref(null);
/** Filter tahun yang berlaku ke seluruh widget enrichment. */
const filter = reactive({
  tahun: new Date().getFullYear(),
  status: '',
  pola: '',
  q: '',
});

/** Cari node modul di pohon boot. */
function findAuthModuleById(nodes, moduleId) {
  const id = String(moduleId ?? '').trim();
  if (!id || !Array.isArray(nodes)) return null;
  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue;
    if (String(node.module_id ?? '') === id) return node;
    const found = findAuthModuleById(node.children, moduleId);
    if (found) return found;
  }
  return null;
}

/** Baris fw_modules untuk judul layar. */
const fwModule = computed(() => findAuthModuleById(auth.modules, MODULE_ID));
/** Judul dari metadata modul. */
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Dashboard Kontrak');
/** Grup menu untuk breadcrumb: segmen nama pada fw_modules.menu. */
const breadcrumbGroup = computed(() => {
  const head = String(fwModule.value?.menu ?? '').split('/')[0];
  const parts = head.split(';');
  return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});
/** Breadcrumb terakhir: singkatan dalam kurung pada nama modul, atau nama utuh. */
const breadcrumbCurrent = computed(() => {
  const match = moduleTitle.value.match(/\(([^)]+)\)\s*$/);
  return match ? match[1] : moduleTitle.value;
});

/** Muat ringkasan dari action yang diizinkan. */
async function loadSummary() {
  if (!can('stats_summary') && !can('data_list')) {
    pageError.value = 'Anda tidak memiliki izin untuk melihat dashboard ini.';
    summary.value = null;
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    const option = can('stats_summary') ? 'stats' : 'data';
    const action = can('stats_summary') ? 'summary' : 'list';
    const res = await module(MODULE_ID, option, action, apiPayload(withWorkContext({ ...filter })));
    summary.value = res.result ?? null;
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    summary.value = null;
  } finally {
    loading.value = false;
  }
}

/** Terapkan filter eksplisit agar kata kunci tidak memicu request per ketikan. */
function applyFilter(nextFilter) {
  Object.assign(filter, nextFilter || {});
  void loadSummary();
}

watch(dataSource, () => {
  void loadSummary();
});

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
  <div class="module-contract-dashboard">
    <AppPageAlert v-if="pageError" class="mb-2 shrink-0 mx-3 mt-2">{{ pageError }}</AppPageAlert>
    <div v-if="loading && !summary" class="cdd-loading">
      <ProgressSpinner style="width: 2rem; height: 2rem" />
    </div>
    <ContractDashboardView
      v-else
      v-model:data-source="dataSource"
      :summary="summary"
      :filter="filter"
      :loading="loading"
      :module-title="moduleTitle"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      :format-number="formatNumber"
      :format-rupiah="formatRupiah"
      :format-rupiah-compact="formatRupiahCompact"
      :source-options="sourceOptions"
      :dummy-selectable="dummySelectable"
      :is-dummy-active="isDummyActive"
      @refresh="loadSummary"
      @apply-filter="applyFilter"
    />
  </div>
</template>
