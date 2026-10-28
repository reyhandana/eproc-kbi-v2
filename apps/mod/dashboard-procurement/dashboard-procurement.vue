<script setup>
/**
 * Orkestrator dashboard tender: opsi, ringkasan, monitoring, dan pending approval.
 */
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import ProgressSpinner from 'primevue/progressspinner';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useActorInstansiContext } from '@/composables/useActorInstansiContext';
import { useApi } from '@/composables/useApi';
import { useFwDashboardSource } from '@/composables/useFwDashboardSource';
import { useRbac } from '@/composables/useRbac';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import ProcurementTenderDashboardView from './components/ProcurementTenderDashboardView.vue';
import './dashboard-procurement.css';

/** ID modul = folder, dispatcher, dan RBAC. */
const MODULE_ID = 'dashboard-procurement';

// Dispatcher, otorisasi, formatter, metadata, router, dan sumber live/demo.
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const { formatDate, formatNumber, formatRupiah, formatUserFacingError } = useUtils();
const auth = useAuthStore();
const router = useRouter();
const { dataSource, sourceOptions, dummySelectable, isDummyActive, apiPayload } =
  useFwDashboardSource(MODULE_ID, { defaultSource: 'live', forceInDev: true });
const {
  workContextReady,
  workContextError,
  loadInstansiOptions,
  withWorkContext,
} = useActorInstansiContext(MODULE_ID);

/** Opsi seluruh filter tender. */
const options = ref({
  tahun_options: [],
  organisasi: [],
  metode: [],
  jenis_pengadaan: [],
  tahap: [],
  status: [],
  pic: [],
});
/** Filter aktif yang dikirim ke seluruh action dashboard. */
const filter = reactive({
  tahun: new Date().getFullYear(),
  tgl_from: null,
  tgl_to: null,
  organisasi_id: null,
  metode_id: null,
  jenis_pengadaan_id: null,
  tahap_id: null,
  status: null,
  publish: null,
  pic_user_id: null,
  pic_saya: false,
  q: '',
});
/** Payload agregat, facet, chart, dan insight. */
const summary = ref(null);
/** Baris tabel monitoring tender. */
const rows = ref([]);
/** Payload tugas pending approval. */
const pending = ref(null);
/** Meta pagination dan pengurutan tabel. */
const page = reactive({
  page: 1,
  limit: 10,
  total: 0,
  sortField: '',
  sortOrder: 0,
});
/** Kata kunci yang benar-benar sudah diterapkan ke tabel. */
const appliedKeyword = ref('');
/** Penanda muat dashboard penuh. */
const loading = ref(false);
/** Penanda muat tabel monitoring. */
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
/** Judul layar dari metadata modul. */
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Dashboard Tender');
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

/** Gabungkan filter dengan metadata sumber data dashboard. */
function requestPayload(extra = {}) {
  return apiPayload(withWorkContext({ ...filter, ...extra }));
}

/** Muat opsi filter dan selaraskan tahun awal yang tersedia. */
async function loadOptions() {
  if (!can('data_list')) return;
  const res = await module(MODULE_ID, 'data', 'list', requestPayload());
  options.value = res.result ?? options.value;
  const years = Array.isArray(options.value?.tahun_options) ? options.value.tahun_options.map(Number) : [];
  if (years.length && !years.includes(Number(filter.tahun))) filter.tahun = years[0];
}

/** Muat ringkasan baru dengan fallback alias satu rilis. */
async function loadSummary() {
  if (can('stats_summary')) {
    try {
      const res = await module(MODULE_ID, 'stats', 'summary', requestPayload());
      summary.value = res.result ?? null;
      return;
    } catch (error) {
      if (!can('dash_procurement')) throw error;
    }
  }
  if (can('dash_procurement')) {
    const res = await module(MODULE_ID, 'dash', 'procurement', requestPayload());
    summary.value = res.result ?? null;
  }
}

/** Muat satu halaman monitoring tender. */
async function loadMonitoring() {
  if (!can('list_monitoring')) return;
  tableLoading.value = true;
  try {
    const res = await module(
      MODULE_ID,
      'list',
      'monitoring',
      requestPayload({
        page: page.page,
        limit: page.limit,
        sort_field: page.sortField,
        sort_order: page.sortOrder === 1 ? 'asc' : 'desc',
      }),
    );
    rows.value = Array.isArray(res.result) ? res.result : (res.result?.result ?? []);
    page.total = Number(res.total ?? res.result?.total ?? 0);
    page.page = Number(res.page ?? page.page);
    page.limit = Number(res.limit ?? page.limit);
  } finally {
    tableLoading.value = false;
  }
}

/** Muat daftar tugas approval bila user memiliki action terkait. */
async function loadPendingApproval() {
  if (!can('dash_pending_approval')) {
    pending.value = null;
    return;
  }
  const res = await module(MODULE_ID, 'dash', 'pending_approval', requestPayload());
  pending.value = res.result ?? null;
}

/** Muat seluruh bagian dashboard yang diizinkan. */
async function loadDashboard({ includeOptions = false } = {}) {
  if (!can('stats_summary') && !can('dash_procurement') && !can('data_list')) {
    pageError.value = 'Anda tidak memiliki izin untuk melihat dashboard tender.';
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    if (includeOptions) await loadOptions();
    await Promise.all([loadSummary(), loadMonitoring(), loadPendingApproval()]);
  } catch (error) {
    pageError.value = formatUserFacingError(error);
  } finally {
    loading.value = false;
  }
}

/** Terapkan filter baru lalu kembalikan monitoring ke halaman pertama. */
function applyFilter(nextFilter) {
  Object.assign(filter, nextFilter || {});
  page.page = 1;
  appliedKeyword.value = String(filter.q ?? '').trim();
  void loadDashboard();
}

/** Ganti halaman dan jumlah baris monitoring. */
function changePage(event) {
  page.page = Number(event.page ?? 0) + 1;
  page.limit = Number(event.rows ?? page.limit);
  void loadMonitoring().catch((error) => {
    pageError.value = formatUserFacingError(error);
  });
}

/** Terapkan urutan kolom server dari event DataTable. */
function changeSort(event) {
  page.sortField = event.sortField ? String(event.sortField) : '';
  page.sortOrder = Number(event.sortOrder ?? 0);
  page.page = 1;
  void loadMonitoring().catch((error) => {
    pageError.value = formatUserFacingError(error);
  });
}

/** Buka deep-link pending approval melalui router aplikasi. */
function openDeepLink(path) {
  if (!path) return;
  void router.push(path);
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
  <div class="module-dashboard-procurement">
    <AppPageAlert v-if="pageError" class="ddp-page-alert">{{ pageError }}</AppPageAlert>
    <div v-if="loading && !summary" class="ddp-loading">
      <ProgressSpinner style="width: 2.5rem; height: 2.5rem" />
    </div>
    <ProcurementTenderDashboardView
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
      :pending="pending"
      :applied-keyword="appliedKeyword"
      :loading="loading"
      :table-loading="tableLoading"
      :source-options="sourceOptions"
      :dummy-selectable="dummySelectable"
      :is-dummy-active="isDummyActive"
      :can-pending="can('dash_pending_approval')"
      :format-date="formatDate"
      :format-number="formatNumber"
      :format-rupiah="formatRupiah"
      @apply-filter="applyFilter"
      @refresh="loadDashboard({ includeOptions: true })"
      @page="changePage"
      @sort="changeSort"
      @open-deep-link="openDeepLink"
    />
  </div>
</template>
