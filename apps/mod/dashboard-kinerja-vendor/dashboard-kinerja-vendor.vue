<script setup>
/**
 * Orkestrator dashboard kinerja penyedia: opsi, ringkasan, dan peringkat.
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
import { useModulesStore } from '@/stores/modules';
import KinerjaDashboardView from './components/KinerjaDashboardView.vue';
import './dashboard-kinerja-vendor.css';

/** ID modul yang sama untuk folder, dispatcher, dan RBAC. */
const MODULE_ID = 'dashboard-kinerja-vendor';

// Dispatcher, izin, navigasi, formatter, metadata, dan pilihan live/demo.
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const { formatDate, formatNumber, formatUserFacingError } = useUtils();
const auth = useAuthStore();
const modulesStore = useModulesStore();
const { dataSource, sourceOptions, dummySelectable, isDummyActive, apiPayload } =
  useFwDashboardSource(MODULE_ID, { defaultSource: 'live', forceInDev: true });
/** Konteks instansi aktif untuk tenant konfigurasi (bukan meta sesi). */
const {
  instansiOptions,
  activeInstansiId,
  workContextReady,
  workContextError,
  needsInstansiPicker,
  loadInstansiOptions,
  setActiveInstansiId,
  withWorkContext,
} = useActorInstansiContext(MODULE_ID);

/** Opsi tahun, predikat, jenis, dan lingkup akses. */
const options = ref({ tahun_options: [], predikat: [], jenis: [], scope: null });
/** Filter aktif yang dikirim ke semua action. */
const filter = reactive({
  tahun: new Date().getFullYear(),
  predikat: null,
  jenis: null,
  q: '',
});
/** Ringkasan KPI, chart, daftar singkat, dan insight. */
const summary = ref(null);
/** Baris peringkat pada halaman aktif. */
const rows = ref([]);
/** Meta pagination dan urutan server. */
const page = reactive({ page: 1, limit: 10, total: 0, sortField: 'skor', sortOrder: -1 });
/** Kata kunci yang sudah diterapkan, terpisah dari isian sementara. */
const appliedKeyword = ref('');
/** Penanda pemuatan dashboard penuh. */
const loading = ref(false);
/** Penanda pemuatan tabel saja. */
const tableLoading = ref(false);
/** Pesan galat tingkat halaman. */
const pageError = ref('');

/** Cari metadata modul pada pohon boot secara rekursif. */
function findModule(nodes, moduleId) {
  if (!Array.isArray(nodes)) return null;
  for (const node of nodes) {
    if (String(node?.module_id ?? '') === moduleId) return node;
    const found = findModule(node?.children, moduleId);
    if (found) return found;
  }
  return null;
}

/** Metadata fw_modules untuk judul layar. */
const fwModule = computed(() => findModule(auth.modules, MODULE_ID));
/** Judul layar dari metadata dengan fallback stabil. */
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Kinerja Penyedia');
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

/** Opsi Select instansi bila user punya lebih dari satu baris user_instansi. */
const instansiSelectOptions = computed(() =>
  instansiOptions.value.map((row) => ({
    instansi_id: row.instansi_id,
    label: String(row.instansi_singkat || row.instansi_nama || row.instansi_kode || row.instansi_id),
  })),
);

/** Gabungkan filter dengan jabatan aktif dan metadata sumber dashboard. */
function requestPayload(extra = {}) {
  return apiPayload(withWorkContext({ ...filter, ...extra }));
}

/** Ganti instansi aktif lalu muat ulang agregat tenant. */
function onInstansiChange(id) {
  setActiveInstansiId(id);
  void loadDashboard({ includeOptions: true });
}

/** Muat opsi filter serta lingkup akses. */
async function loadOptions() {
  if (!can('data_list')) return;
  const res = await module(MODULE_ID, 'data', 'list', requestPayload());
  options.value = res.result ?? options.value;
  const years = Array.isArray(options.value?.tahun_options) ? options.value.tahun_options.map(Number) : [];
  if (years.length && !years.includes(Number(filter.tahun))) filter.tahun = years[0];
}

/** Muat seluruh widget agregat. */
async function loadSummary() {
  if (!can('stats_summary')) return;
  const res = await module(MODULE_ID, 'stats', 'summary', requestPayload());
  summary.value = res.result ?? null;
}

/** Muat satu halaman peringkat penyedia. */
async function loadRanking() {
  if (!can('list_ranking')) return;
  tableLoading.value = true;
  try {
    const res = await module(MODULE_ID, 'list', 'ranking', requestPayload({
      page: page.page,
      limit: page.limit,
      sort_field: page.sortField,
      sort_order: page.sortOrder === 1 ? 'asc' : 'desc',
    }));
    rows.value = Array.isArray(res.result) ? res.result : (res.result?.result ?? []);
    page.total = Number(res.total ?? res.result?.total ?? 0);
    page.page = Number(res.page ?? page.page);
    page.limit = Number(res.limit ?? page.limit);
  } finally {
    tableLoading.value = false;
  }
}

/** Muat bagian dashboard yang diizinkan. */
async function loadDashboard({ includeOptions = false } = {}) {
  if (!can('data_list') && !can('stats_summary') && !can('list_ranking')) {
    pageError.value = 'Anda tidak memiliki izin untuk melihat kinerja penyedia.';
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    if (includeOptions) await loadOptions();
    await Promise.all([loadSummary(), loadRanking()]);
  } catch (error) {
    pageError.value = formatUserFacingError(error);
  } finally {
    loading.value = false;
  }
}

/** Terapkan filter baru dan kembali ke halaman pertama. */
function applyFilter(nextFilter) {
  Object.assign(filter, nextFilter || {});
  page.page = 1;
  appliedKeyword.value = String(filter.q ?? '').trim();
  void loadDashboard();
}

/** Ubah facet predikat dari kartu. Nilai kosong menampilkan seluruh predikat. */
function selectPredikat(predikat) {
  applyFilter({ predikat: predikat && filter.predikat === predikat ? null : (predikat || null) });
}

/** Ubah halaman atau jumlah baris tabel. */
function changePage(event) {
  page.page = Number(event.page ?? 0) + 1;
  page.limit = Number(event.rows ?? page.limit);
  void loadRanking().catch((error) => {
    pageError.value = formatUserFacingError(error);
  });
}

/** Terapkan urutan kolom dari tabel ke server. */
function changeSort(event) {
  page.sortField = String(event.sortField ?? 'skor');
  page.sortOrder = Number(event.sortOrder ?? -1);
  page.page = 1;
  void loadRanking().catch((error) => {
    pageError.value = formatUserFacingError(error);
  });
}

/** Buka daftar penilaian penyedia. Ini navigasi shell, bukan panggilan API modul lain. */
function openEval(row) {
  const vendorId = String(row?.vendor_id ?? '').trim();
  const contractId = String(row?.contract_id ?? '').trim();
  void modulesStore.openModule(
    { module_id: 'contract-vendor-eval', name: 'Evaluasi Kinerja Penyedia', icon: 'ti ti-star' },
    false,
    {
      ...(vendorId ? { vendor_id: vendorId } : {}),
      ...(contractId ? { contract_id: contractId } : {}),
      from_module_id: MODULE_ID,
    },
    true,
  );
}

watch(dataSource, () => {
  page.page = 1;
  if (workContextReady.value) void loadDashboard({ includeOptions: true });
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
  <div class="module-dashboard-kinerja-vendor">
    <AppPageAlert v-if="pageError" class="dkv-page-alert">{{ pageError }}</AppPageAlert>
    <div v-if="loading && !summary" class="dkv-loading">
      <ProgressSpinner style="width: 2.5rem; height: 2.5rem" />
    </div>
    <KinerjaDashboardView
      v-else
      v-model:data-source="dataSource"
      :module-title="moduleTitle"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      :options="options"
      :filter="filter"
      :summary="summary"
      :rows="rows"
      :page="page"
      :applied-keyword="appliedKeyword"
      :loading="loading"
      :table-loading="tableLoading"
      :source-options="sourceOptions"
      :dummy-selectable="dummySelectable"
      :is-dummy-active="isDummyActive"
      :needs-instansi-picker="needsInstansiPicker"
      :instansi-options="instansiSelectOptions"
      :active-instansi-id="activeInstansiId"
      :format-date="formatDate"
      :format-number="formatNumber"
      @instansi-change="onInstansiChange"
      @apply-filter="applyFilter"
      @select-predikat="selectPredikat"
      @refresh="loadDashboard({ includeOptions: true })"
      @page="changePage"
      @sort="changeSort"
      @open-eval="openEval"
    />
  </div>
</template>
