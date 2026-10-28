<script setup>
/**
 * Orkestrator dashboard permintaan: opsi, ringkasan, dan monitoring berhalaman.
 */
import { computed, onMounted, reactive, ref, watch } from 'vue';
import ProgressSpinner from 'primevue/progressspinner';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useActorInstansiContext } from '@/composables/useActorInstansiContext';
import { useApi } from '@/composables/useApi';
import { useFwDashboardSource } from '@/composables/useFwDashboardSource';
import { useRbac } from '@/composables/useRbac';
import { useRequestView } from '@/composables/useRequestView';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import PermintaanDashboardView from './components/PermintaanDashboardView.vue';
import './dashboard-permintaan.css';

/** ID modul yang sama untuk folder, dispatcher, dan RBAC. */
const MODULE_ID = 'dashboard-permintaan';

// Dispatcher, izin, navigasi, formatter, metadata, dan pilihan live/demo.
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const { openRequestView } = useRequestView(MODULE_ID);
const { formatDate, formatNumber, formatRupiah, formatUserFacingError } = useUtils();
const auth = useAuthStore();
const { dataSource, sourceOptions, dummySelectable, isDummyActive, apiPayload } =
  useFwDashboardSource(MODULE_ID, { defaultSource: 'live', forceInDev: true });
/** Konteks jabatan aktif untuk scope tenant dashboard. */
const {
  workContextReady,
  workContextError,
  loadInstansiOptions,
  withWorkContext,
} = useActorInstansiContext(MODULE_ID);

/** Opsi filter dan scope akses dari server. */
const options = ref({ tahun_options: [], organisasi: [], metode: [], status: [], scope: null });
/** Filter aktif yang dikirim ke semua action dashboard. */
const filter = reactive({
  tahun: new Date().getFullYear(),
  organisasi_id: null,
  metode_id: null,
  status: null,
  tgl_from: null,
  tgl_to: null,
  q: '',
});
/** Ringkasan KPI, chart, highlight, dan insight. */
const summary = ref(null);
/** Baris tabel monitoring saat ini. */
const rows = ref([]);
/** Meta pagination dan sort server-side. */
const page = reactive({ page: 1, limit: 10, total: 0, sortField: 'created_at', sortOrder: -1 });
/** Kata kunci yang sudah diterapkan, terpisah dari input sementara. */
const appliedKeyword = ref('');
/** Penanda pemuatan dashboard penuh. */
const loading = ref(false);
/** Penanda pemuatan tabel saja. */
const tableLoading = ref(false);
/** Pesan error tingkat halaman. */
const pageError = ref('');

/** Cari node modul pada pohon boot. */
function findAuthModuleById(nodes, moduleId) {
  if (!Array.isArray(nodes)) return null;
  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue;
    if (String(node.module_id ?? '') === moduleId) return node;
    const found = findAuthModuleById(node.children, moduleId);
    if (found) return found;
  }
  return null;
}

/** Metadata fw_modules untuk judul dashboard. */
const fwModule = computed(() => findAuthModuleById(auth.modules, MODULE_ID));
/** Judul layar dari metadata dengan fallback stabil. */
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Dashboard Permintaan');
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

/** Gabungkan filter dengan metadata sumber dashboard. */
function requestPayload(extra = {}) {
  return apiPayload(withWorkContext({ ...filter, ...extra }));
}

/** Muat opsi filter serta scope akses pengguna. */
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

/** Muat satu halaman tabel monitoring. */
async function loadMonitoring() {
  if (!can('list_monitoring')) return;
  tableLoading.value = true;
  try {
    const res = await module(MODULE_ID, 'list', 'monitoring', requestPayload({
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

/** Muat semua bagian dashboard yang diizinkan. */
async function loadDashboard({ includeOptions = false } = {}) {
  if (!can('data_list') && !can('stats_summary') && !can('list_monitoring')) {
    pageError.value = 'Anda tidak memiliki izin untuk melihat dashboard permintaan.';
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    if (includeOptions) await loadOptions();
    await Promise.all([loadSummary(), loadMonitoring()]);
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

/** Ubah facet status langsung dari kartu KPI. */
function selectStatus(status) {
  applyFilter({ status: filter.status === status ? null : status });
}

/** Ubah facet metode langsung dari kartu metode. */
function selectMethod(methodId) {
  applyFilter({ metode_id: filter.metode_id === methodId ? null : (methodId || null) });
}

/** Ubah halaman atau jumlah baris tabel. */
function changePage(event) {
  page.page = Number(event.page ?? 0) + 1;
  page.limit = Number(event.rows ?? page.limit);
  void loadMonitoring().catch((error) => {
    pageError.value = formatUserFacingError(error);
  });
}

/** Terapkan urutan kolom dari DataTable ke server. */
function changeSort(event) {
  page.sortField = String(event.sortField ?? 'created_at');
  page.sortOrder = Number(event.sortOrder ?? -1);
  page.page = 1;
  void loadMonitoring().catch((error) => {
    pageError.value = formatUserFacingError(error);
  });
}

watch(dataSource, () => {
  page.page = 1;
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
  <div class="module-dashboard-permintaan">
    <AppPageAlert v-if="pageError" class="dpm-page-alert">{{ pageError }}</AppPageAlert>
    <div v-if="loading && !summary" class="dpm-loading">
      <ProgressSpinner style="width: 2.5rem; height: 2.5rem" />
    </div>
    <PermintaanDashboardView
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
      :format-date="formatDate"
      :format-number="formatNumber"
      :format-rupiah="formatRupiah"
      @apply-filter="applyFilter"
      @select-status="selectStatus"
      @select-method="selectMethod"
      @refresh="loadDashboard({ includeOptions: true })"
      @page="changePage"
      @sort="changeSort"
      @open-request="openRequestView"
    />
  </div>
</template>
