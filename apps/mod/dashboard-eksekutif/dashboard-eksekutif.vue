<script setup>
/**
 * Orkestrator dashboard eksekutif: opsi, ringkasan, dan dua daftar berhalaman.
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
import EksekutifDashboardView from './components/EksekutifDashboardView.vue';
import './dashboard-eksekutif.css';

/** ID modul = folder, dispatcher, dan RBAC. */
const MODULE_ID = 'dashboard-eksekutif';

// Dispatcher, otorisasi, formatter, metadata modul, dan sumber live/demo.
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const { formatDate, formatNumber, formatRupiah, formatUserFacingError } = useUtils();
const auth = useAuthStore();
const { dataSource, sourceOptions, dummySelectable, isDummyActive, apiPayload } =
  useFwDashboardSource(MODULE_ID, { defaultSource: 'live', forceInDev: true });
const {
  workContextReady,
  workContextError,
  loadInstansiOptions,
  withWorkContext,
} = useActorInstansiContext(MODULE_ID);

/** Opsi seluruh filter dashboard. */
const options = ref({
  tahun: [],
  organisasi: [],
  metode: [],
  jenis_pengadaan: [],
  sumber_anggaran: [],
});
/** Filter aktif yang selalu dikirim melalui apiPayload. */
const filter = reactive({
  tahun: new Date().getFullYear(),
  tgl_from: null,
  tgl_to: null,
  organisasi_id: null,
  metode_id: null,
  jenis_pengadaan_id: null,
  sumber_anggaran: null,
});
/** Payload KPI dan chart. */
const summary = ref(null);
/** Baris daftar pengadaan aktif. */
const activeRows = ref([]);
/** Baris penetapan belum berkontrak. */
const pendingRows = ref([]);
/** Meta pagination daftar pengadaan aktif. */
const activePage = reactive({ page: 1, limit: 10, total: 0 });
/** Meta pagination daftar belum berkontrak. */
const pendingPage = reactive({ page: 1, limit: 10, total: 0 });
/** Penanda pemuatan awal atau muat ulang penuh. */
const loading = ref(false);
/** Penanda pemuatan tabel aktif. */
const activeLoading = ref(false);
/** Penanda pemuatan tabel belum berkontrak. */
const pendingLoading = ref(false);
/** Pesan error muat halaman. */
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
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Dashboard Eksekutif');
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

/** Data filter serializable untuk request API. */
function filterPayload(extra = {}) {
  return apiPayload(withWorkContext({ ...filter, ...extra }));
}

/** Muat opsi filter dan selaraskan tahun awal bila tersedia. */
async function loadOptions() {
  const res = await module(MODULE_ID, 'data', 'list', filterPayload());
  options.value = res.result ?? options.value;
  const years = Array.isArray(options.value?.tahun) ? options.value.tahun : [];
  if (years.length && !years.includes(filter.tahun)) filter.tahun = Number(years[0]);
}

/** Muat KPI, chart, insight, dan daftar pendek. */
async function loadSummary() {
  const res = await module(MODULE_ID, 'stats', 'summary', filterPayload());
  summary.value = res.result ?? null;
}

/** Muat halaman daftar pengadaan aktif. */
async function loadActive() {
  if (!can('list_aktif')) return;
  activeLoading.value = true;
  try {
    const res = await module(
      MODULE_ID,
      'list',
      'aktif',
      filterPayload({ page: activePage.page, limit: activePage.limit }),
    );
    activeRows.value = Array.isArray(res.result) ? res.result : [];
    activePage.total = Number(res.total ?? 0);
    activePage.page = Number(res.page ?? activePage.page);
    activePage.limit = Number(res.limit ?? activePage.limit);
  } finally {
    activeLoading.value = false;
  }
}

/** Muat halaman daftar penetapan belum berkontrak. */
async function loadPending() {
  if (!can('list_belum_kontrak')) return;
  pendingLoading.value = true;
  try {
    const res = await module(
      MODULE_ID,
      'list',
      'belum_kontrak',
      filterPayload({ page: pendingPage.page, limit: pendingPage.limit }),
    );
    pendingRows.value = Array.isArray(res.result) ? res.result : [];
    pendingPage.total = Number(res.total ?? 0);
    pendingPage.page = Number(res.page ?? pendingPage.page);
    pendingPage.limit = Number(res.limit ?? pendingPage.limit);
  } finally {
    pendingLoading.value = false;
  }
}

/** Muat seluruh bagian dashboard yang diizinkan. */
async function loadDashboard({ includeOptions = false } = {}) {
  if (!can('stats_summary') && !can('data_list')) {
    pageError.value = 'Anda tidak memiliki izin untuk melihat dashboard ini.';
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    if (includeOptions && can('data_list')) await loadOptions();
    await Promise.all([
      can('stats_summary') ? loadSummary() : Promise.resolve(),
      loadActive(),
      loadPending(),
    ]);
  } catch (error) {
    pageError.value = formatUserFacingError(error);
  } finally {
    loading.value = false;
  }
}

/** Terapkan filter baru dan kembali ke halaman pertama. */
function applyFilter(nextFilter) {
  Object.assign(filter, nextFilter || {});
  activePage.page = 1;
  pendingPage.page = 1;
  void loadDashboard();
}

/** Ganti halaman daftar aktif dari paginator. */
function changeActivePage(event) {
  activePage.page = Number(event.page ?? 0) + 1;
  activePage.limit = Number(event.rows ?? activePage.limit);
  void loadActive().catch((error) => {
    pageError.value = formatUserFacingError(error);
  });
}

/** Ganti halaman daftar belum berkontrak dari paginator. */
function changePendingPage(event) {
  pendingPage.page = Number(event.page ?? 0) + 1;
  pendingPage.limit = Number(event.rows ?? pendingPage.limit);
  void loadPending().catch((error) => {
    pageError.value = formatUserFacingError(error);
  });
}

watch(dataSource, () => {
  activePage.page = 1;
  pendingPage.page = 1;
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
  <div class="module-dashboard-eksekutif">
    <AppPageAlert v-if="pageError" class="de-page-alert">{{ pageError }}</AppPageAlert>
    <div v-if="loading && !summary" class="de-loading">
      <ProgressSpinner style="width: 2.5rem; height: 2.5rem" />
    </div>
    <EksekutifDashboardView
      v-else
      v-model:data-source="dataSource"
      :module-title="moduleTitle"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      :options="options"
      :filter="filter"
      :summary="summary"
      :active-rows="activeRows"
      :pending-rows="pendingRows"
      :active-page="activePage"
      :pending-page="pendingPage"
      :loading="loading"
      :active-loading="activeLoading"
      :pending-loading="pendingLoading"
      :source-options="sourceOptions"
      :dummy-selectable="dummySelectable"
      :is-dummy-active="isDummyActive"
      :format-date="formatDate"
      :format-number="formatNumber"
      :format-rupiah="formatRupiah"
      @apply-filter="applyFilter"
      @refresh="loadDashboard({ includeOptions: true })"
      @active-page="changeActivePage"
      @pending-page="changePendingPage"
    />
  </div>
</template>
