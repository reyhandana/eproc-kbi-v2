<script setup>
/** Orkestrator dashboard harga: opsi, matriks, perbandingan, dan detail item. */
import { computed, onMounted, reactive, ref, watch } from 'vue';
import ProgressSpinner from 'primevue/progressspinner';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useActorInstansiContext } from '@/composables/useActorInstansiContext';
import { useApi } from '@/composables/useApi';
import { useFwDashboardSource } from '@/composables/useFwDashboardSource';
import { useRbac } from '@/composables/useRbac';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import HargaDashboardView from './components/HargaDashboardView.vue';
import HargaItemDetail from './components/HargaItemDetail.vue';
import './dashboard-harga.css';

/** ID tunggal modul untuk dispatcher dan RBAC. */
const MODULE_ID = 'dashboard-harga';

// Dispatcher, izin, formatter, metadata, dan pilihan live/demo.
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const { formatNumber, formatRupiah, formatUserFacingError } = useUtils();
const auth = useAuthStore();
const { dataSource, sourceOptions, dummySelectable, isDummyActive, apiPayload } =
  useFwDashboardSource(MODULE_ID, { defaultSource: 'live', forceInDev: true });
const {
  workContextReady,
  workContextError,
  loadInstansiOptions,
  withWorkContext,
} = useActorInstansiContext(MODULE_ID);

/** Opsi filter yang tersedia dari server. */
const options = ref({ tahun_options: [], wilayah: [], jenis_pengadaan: [], available: true });
/** Filter aktif dashboard. */
const filter = reactive({ tahun: new Date().getFullYear(), wilayah_list: [], jenis_pengadaan_id: null, semua: false });
/** Ringkasan KPI, matriks, dan kualitas. */
const summary = ref(null);
/** Item yang sedang dibandingkan lintas wilayah. */
const selectedItem = ref(null);
/** Hasil perbandingan item lintas wilayah. */
const comparison = ref(null);
/** Detail item dan wilayah terpilih. */
const detail = ref(null);
/** Penanda muat halaman utama. */
const loading = ref(false);
/** Penanda muat panel perbandingan. */
const compareLoading = ref(false);
/** Penanda muat panel detail. */
const detailLoading = ref(false);
/** Error tingkat halaman. */
const pageError = ref('');
/** Error panel perbandingan/detail. */
const panelError = ref('');

/** Cari metadata modul pada pohon boot. */
function findModule(nodes, moduleId) {
  if (!Array.isArray(nodes)) return null;
  for (const node of nodes) {
    if (String(node?.module_id ?? '') === moduleId) return node;
    const found = findModule(node?.children, moduleId);
    if (found) return found;
  }
  return null;
}

/** Metadata modul untuk judul dan deskripsi boot. */
const fwModule = computed(() => findModule(auth.modules, MODULE_ID));
/** Judul halaman dengan fallback stabil. */
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Dashboard Harga');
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
/** Teks pemberitahuan batas analitik + cara penggabungan item. */
const moduleSubtitle = computed(() => `${String(fwModule.value?.description ?? '').trim() || 'Perbandingan harga penawaran per wilayah dan kualitas datanya.'} Item digabung berdasarkan nama dan satuan yang sama.`);

/** Gabungkan payload bisnis dengan sumber live/demo. */
function requestPayload(extra = {}) {
  return apiPayload(withWorkContext({ ...filter, ...extra }));
}

/** Muat opsi filter. */
async function loadOptions() {
  if (!can('data_list')) return;
  const res = await module(MODULE_ID, 'data', 'list', requestPayload());
  options.value = res.result ?? options.value;
  const years = Array.isArray(options.value?.tahun_options) ? options.value.tahun_options.map(Number) : [];
  if (years.length && !years.includes(Number(filter.tahun))) filter.tahun = years[0];
}

/** Muat ringkasan dashboard. */
async function loadSummary() {
  if (!can('stats_summary')) return;
  const res = await module(MODULE_ID, 'stats', 'summary', requestPayload());
  summary.value = res.result ?? null;
}

/** Muat ulang opsi dan ringkasan tanpa menghapus filter. */
async function loadDashboard({ includeOptions = false } = {}) {
  loading.value = true;
  pageError.value = '';
  try {
    if (includeOptions) await loadOptions();
    await loadSummary();
  } catch (error) {
    pageError.value = formatUserFacingError(error);
  } finally {
    loading.value = false;
  }
}

/** Terapkan filter dan tutup drill-down lama. */
function applyFilter(next) {
  Object.assign(filter, next || {});
  selectedItem.value = null;
  comparison.value = null;
  detail.value = null;
  void loadDashboard();
}

/** Muat perbandingan wilayah untuk item matriks. */
async function compareItem(item) {
  if (!can('item_compare')) return;
  selectedItem.value = item;
  comparison.value = null;
  detail.value = null;
  panelError.value = '';
  compareLoading.value = true;
  try {
    const res = await module(MODULE_ID, 'item', 'compare', requestPayload({ nama: item.nama, satuan: item.satuan }));
    comparison.value = res.result ?? null;
  } catch (error) {
    panelError.value = formatUserFacingError(error);
  } finally {
    compareLoading.value = false;
  }
}

/** Muat rincian satu wilayah dari hasil perbandingan. */
async function openRegion(row) {
  if (!selectedItem.value || !can('item_detail')) return;
  panelError.value = '';
  detailLoading.value = true;
  try {
    const res = await module(MODULE_ID, 'item', 'detail', requestPayload({
      nama: selectedItem.value.nama,
      satuan: selectedItem.value.satuan,
      wilayah: row.wilayah,
    }));
    detail.value = res.result ?? null;
  } catch (error) {
    panelError.value = formatUserFacingError(error);
  } finally {
    detailLoading.value = false;
  }
}

watch(dataSource, () => {
  selectedItem.value = null;
  comparison.value = null;
  detail.value = null;
  void loadDashboard({ includeOptions: true });
});

onMounted(async () => {
  await loadInstansiOptions();
  if (workContextReady.value) {
    void loadDashboard({ includeOptions: true });
  } else if (workContextError.value) {
    pageError.value = workContextError.value;
  }
});

watch(workContextReady, (ready) => {
  if (ready) void loadDashboard({ includeOptions: true });
});
</script>

<template>
  <div class="module-dashboard-harga">
    <AppPageAlert v-if="pageError" class="dh-page-alert">{{ pageError }}</AppPageAlert>
    <div v-if="loading && !summary" class="dh-loading"><ProgressSpinner style="width: 2.5rem; height: 2.5rem" /></div>
    <HargaDashboardView
      v-else
      v-model:data-source="dataSource"
      :module-title="moduleTitle"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      :module-subtitle="moduleSubtitle"
      :options="options"
      :filter="filter"
      :summary="summary"
      :comparison="comparison"
      :selected-item="selectedItem"
      :loading="loading"
      :compare-loading="compareLoading"
      :source-options="sourceOptions"
      :dummy-selectable="dummySelectable"
      :is-dummy-active="isDummyActive"
      :format-number="formatNumber"
      :format-rupiah="formatRupiah"
      @apply-filter="applyFilter"
      @refresh="loadDashboard({ includeOptions: true })"
      @compare="compareItem"
      @region="openRegion"
    />
    <AppPageAlert v-if="panelError" class="dh-page-alert">{{ panelError }}</AppPageAlert>
    <HargaItemDetail
      v-if="selectedItem"
      :detail="detail"
      :loading="detailLoading"
      :format-rupiah="formatRupiah"
    />
  </div>
</template>
