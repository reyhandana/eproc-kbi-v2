<script setup>
/** Dashboard statistik populasi penyedia untuk staf pengadaan dan pimpinan. */
import { computed, onMounted, reactive, ref, watch } from 'vue';
import VueApexCharts from 'vue3-apexcharts';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import DatePicker from 'primevue/datepicker';
import InputText from 'primevue/inputtext';
import ProgressSpinner from 'primevue/progressspinner';
import Select from 'primevue/select';
import SelectButton from 'primevue/selectbutton';
import Tag from 'primevue/tag';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useFwDashboardSource } from '@/composables/useFwDashboardSource';
import { useRbac } from '@/composables/useRbac';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import { useModulesStore } from '@/stores/modules';
import './dashboard-vendor.css';

/** ID modul yang sama untuk folder, dispatcher, dan RBAC. */
const MODULE_ID = 'dashboard-vendor';

// Dispatcher, izin, formatter, metadata, deep-link shell, dan pilihan live/demo.
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const { formatCurrency, formatDate, formatUserFacingError } = useUtils();
const auth = useAuthStore();
const modulesStore = useModulesStore();
const { dataSource, sourceOptions, dummySelectable, isDummyActive, apiPayload } =
  useFwDashboardSource(MODULE_ID, { defaultSource: 'live', forceInDev: true });

/** Opsi filter dari action data_list. */
const options = ref({ provinsi: [], tahun: [], status: [], klasifikasi: [], tipe: [] });
/** Filter populasi aktif; tahun hanya memengaruhi tren pendaftaran. */
const filter = reactive({
  q: '',
  status: '',
  klasifikasi: '',
  provinsi: '',
  tipe: '',
  tgl_from: null,
  tgl_to: null,
  tahun: new Date().getFullYear(),
});
/** Ringkasan KPI, chart, peta, dan daftar pendek. */
const summary = ref(null);
/** Baris daftar penyedia berhalaman. */
const rows = ref([]);
/** Meta paginasi dan urutan daftar penyedia. */
const listPage = reactive({ page: 1, limit: 10, total: 0, sortField: 'nama', sortOrder: 1 });
/** Halaman bidang usaha di dalam kartu. */
const kbliPage = ref(1);
/** Penanda pemuatan dashboard penuh. */
const loading = ref(false);
/** Penanda pemuatan tabel penyedia saja. */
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

/** Metadata fw_modules untuk judul dan subjudul. */
const fwModule = computed(() => findModule(auth.modules, MODULE_ID));
/** Judul layar dari metadata dengan fallback stabil. */
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Dashboard Penyedia');
/** Subjudul layar dari metadata dengan fallback informatif. */
const moduleSubtitle = computed(() => String(fwModule.value?.description ?? '').trim() || 'Statistik populasi penyedia terdaftar.');

/** Opsi status berlabel untuk Select. */
const statusOptions = computed(() => {
  const labels = { draft: 'Draf', pending: 'Menunggu', active: 'Terverifikasi', rejected: 'Ditolak', blacklisted: 'Daftar hitam', deactivated: 'Nonaktif' };
  return (options.value.status ?? []).map((value) => ({ value, label: labels[value] ?? value }));
});
/** Opsi klasifikasi berlabel untuk Select. */
const klasifikasiOptions = computed(() => (options.value.klasifikasi ?? []).map((value) => ({ value, label: value })));
/** Opsi provinsi berlabel untuk Select. */
const provinsiOptions = computed(() => (options.value.provinsi ?? []).map((value) => ({ value, label: value })));
/** Opsi tipe berlabel untuk Select. */
const tipeOptions = computed(() => {
  const labels = { badan: 'Badan usaha', perorangan: 'Perorangan' };
  return (options.value.tipe ?? []).map((value) => ({ value, label: labels[value] ?? value }));
});
/** Opsi tahun tren berlabel untuk Select. */
const tahunOptions = computed(() => (options.value.tahun ?? []).map((value) => ({ value: Number(value), label: String(value) })));

/** Ubah tanggal UI menjadi tanggal ISO tanpa zona waktu. */
function isoDate(value) {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Gabungkan filter dengan metadata sumber dashboard. */
function requestPayload(extra = {}) {
  return apiPayload({
    ...filter,
    tgl_from: isoDate(filter.tgl_from),
    tgl_to: isoDate(filter.tgl_to),
    ...extra,
  });
}

/** Ambil warna token modul untuk seri chart dengan fallback. */
function chartColor(index) {
  const fallbacks = ['#2563eb', '#16a34a', '#f59e0b', '#dc2626', '#7c3aed'];
  const root = document.querySelector('.module-dashboard-vendor');
  const token = root ? getComputedStyle(root).getPropertyValue(`--dv-chart-${index + 1}`).trim() : '';
  return token || fallbacks[index % fallbacks.length];
}

/** Opsi dasar ApexCharts yang mengikuti tema dan mematikan toolbar. */
function baseChart(type = 'bar') {
  return {
    chart: { type, fontFamily: 'inherit', toolbar: { show: false }, background: 'transparent' },
    theme: { mode: document.documentElement.classList.contains('p-dark') ? 'dark' : 'light' },
    colors: [0, 1, 2, 3, 4].map(chartColor),
    dataLabels: { enabled: false },
    legend: { position: 'bottom', fontSize: '12px' },
    noData: { text: 'Belum ada data' },
    tooltip: { theme: document.documentElement.classList.contains('p-dark') ? 'dark' : 'light' },
  };
}

/** Seri donut klasifikasi usaha. */
const klasifikasiChart = computed(() => ({
  series: (summary.value?.donut_klasifikasi ?? []).map((row) => row.jumlah),
  options: { ...baseChart('donut'), labels: (summary.value?.donut_klasifikasi ?? []).map((row) => row.label) },
}));
/** Seri donut status penyedia. */
const statusChart = computed(() => ({
  series: (summary.value?.donut_status ?? []).map((row) => row.jumlah),
  options: { ...baseChart('donut'), labels: (summary.value?.donut_status ?? []).map((row) => row.label) },
}));
/** Seri garis tren pendaftaran bulanan. */
const trendChart = computed(() => ({
  series: [{ name: 'Pendaftaran', data: (summary.value?.tren_daftar ?? []).map((row) => row.jumlah) }],
  options: {
    ...baseChart('line'),
    stroke: { curve: 'smooth', width: 3 },
    markers: { size: 4 },
    xaxis: { categories: (summary.value?.tren_daftar ?? []).map((row) => row.bulan) },
    yaxis: { min: 0, forceNiceScale: true, title: { text: 'Penyedia' } },
  },
}));
/** Seri batang jumlah penyedia per provinsi. */
const provinsiChart = computed(() => {
  const data = (summary.value?.provinsi ?? []).slice(0, 12);
  return {
    series: [{ name: 'Penyedia', data: data.map((row) => row.jumlah) }],
    options: {
      ...baseChart('bar'),
      plotOptions: { bar: { horizontal: true, borderRadius: 4 } },
      xaxis: { categories: data.map((row) => row.label) },
    },
  };
});
/** Seri donut predikat review final. */
const kinerjaChart = computed(() => ({
  series: (summary.value?.kinerja?.donut ?? []).map((row) => row.jumlah),
  options: { ...baseChart('donut'), labels: (summary.value?.kinerja?.donut ?? []).map((row) => row.label) },
}));

/** Muat opsi filter dashboard. */
async function loadOptions() {
  if (!can('data_list')) return;
  const res = await module(MODULE_ID, 'data', 'list', requestPayload());
  options.value = res.result ?? options.value;
  const years = (options.value.tahun ?? []).map(Number);
  if (years.length && !years.includes(Number(filter.tahun))) filter.tahun = years[0];
}

/** Muat KPI, chart, peta, dan daftar pendek. */
async function loadSummary() {
  if (!can('stats_summary')) return;
  const res = await module(MODULE_ID, 'stats', 'summary', requestPayload({ kbli_page: kbliPage.value, kbli_limit: 8 }));
  summary.value = res.result ?? null;
}

/** Muat satu halaman tabel penyedia. */
async function loadVendorList() {
  if (!can('list_vendor')) return;
  tableLoading.value = true;
  try {
    const res = await module(MODULE_ID, 'list', 'vendor', requestPayload({
      page: listPage.page,
      limit: listPage.limit,
      sort_field: listPage.sortField,
      sort_order: listPage.sortOrder === -1 ? 'desc' : 'asc',
    }));
    rows.value = Array.isArray(res.result) ? res.result : (res.result?.result ?? []);
    listPage.total = Number(res.total ?? res.result?.total ?? 0);
    listPage.page = Number(res.page ?? listPage.page);
    listPage.limit = Number(res.limit ?? listPage.limit);
  } finally {
    tableLoading.value = false;
  }
}

/** Muat semua bagian dashboard yang diizinkan. */
async function loadDashboard({ includeOptions = false } = {}) {
  if (!can('data_list') && !can('stats_summary') && !can('list_vendor')) {
    pageError.value = 'Anda tidak memiliki izin untuk melihat statistik penyedia.';
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    if (includeOptions) await loadOptions();
    await Promise.all([loadSummary(), loadVendorList()]);
  } catch (error) {
    pageError.value = formatUserFacingError(error);
  } finally {
    loading.value = false;
  }
}

/** Terapkan filter dan kembali ke halaman pertama. */
function applyFilters() {
  listPage.page = 1;
  kbliPage.value = 1;
  void loadDashboard();
}

/** Reset seluruh filter populasi. */
function resetFilters() {
  Object.assign(filter, {
    q: '',
    status: '',
    klasifikasi: '',
    provinsi: '',
    tipe: '',
    tgl_from: null,
    tgl_to: null,
    tahun: new Date().getFullYear(),
  });
  applyFilters();
}

/** Tangani perubahan halaman tabel dari DataTable. */
function onPageChange(event) {
  listPage.page = Number(event.page ?? 0) + 1;
  listPage.limit = Number(event.rows ?? listPage.limit);
  void loadVendorList();
}

/** Tangani urutan tabel melalui whitelist backend. */
function onSort(event) {
  listPage.sortField = String(event.sortField ?? 'nama');
  listPage.sortOrder = Number(event.sortOrder ?? 1);
  listPage.page = 1;
  void loadVendorList();
}

/** Pindah halaman bidang usaha di dalam ringkasan. */
function changeKbliPage(delta) {
  const pages = Math.max(Math.ceil(Number(summary.value?.kbli?.total ?? 0) / Number(summary.value?.kbli?.limit ?? 8)), 1);
  kbliPage.value = Math.min(Math.max(kbliPage.value + delta, 1), pages);
  void loadSummary();
}

/** Buka modul staf vendor dengan pola deep-link yang dipakai UI vendor saat ini. */
function openVendor(row) {
  const vendorId = String(row?.vendor_id ?? '').trim();
  if (!vendorId) return;
  void modulesStore.openModule(
    { module_id: 'vendor', name: 'Manajemen Penyedia', icon: 'ti ti-building' },
    false,
    { vendor_id: vendorId, from_module_id: MODULE_ID },
    true,
  );
}

/** Buka daftar evaluasi kinerja penyedia. */
function openPerformance(row = null) {
  void modulesStore.openModule(
    { module_id: 'contract-vendor-eval', name: 'Evaluasi Kinerja Penyedia', icon: 'ti ti-star' },
    false,
    { ...(row?.vendor_id ? { vendor_id: row.vendor_id } : {}), from_module_id: MODULE_ID },
    true,
  );
}

/** Posisi marker relatif terhadap batas koordinat yang sedang tampil. */
function markerStyle(point) {
  const points = summary.value?.peta?.titik ?? [];
  const latitudes = points.map((item) => Number(item.lat));
  const longitudes = points.map((item) => Number(item.lng));
  const minLat = Math.min(...latitudes);
  const maxLat = Math.max(...latitudes);
  const minLng = Math.min(...longitudes);
  const maxLng = Math.max(...longitudes);
  const x = maxLng === minLng ? 50 : ((Number(point.lng) - minLng) / (maxLng - minLng)) * 94 + 3;
  const y = maxLat === minLat ? 50 : (1 - (Number(point.lat) - minLat) / (maxLat - minLat)) * 88 + 6;
  return { left: `${x}%`, top: `${y}%` };
}

/** Kelas warna marker berdasarkan predikat kinerja. */
function markerClass(point) {
  const key = String(point?.predikat ?? '').toLowerCase().replace(/\s+/g, '-');
  return key ? `dv-map-dot--${key}` : 'dv-map-dot--unrated';
}

/** Opsi sparkline nilai kontrak enam bulan. */
function sparkOptions() {
  return {
    ...baseChart('area'),
    chart: { ...baseChart('area').chart, sparkline: { enabled: true } },
    stroke: { curve: 'smooth', width: 2 },
    fill: { opacity: 0.16 },
    tooltip: { enabled: false },
  };
}

/** Severity Tag status penyedia. */
function statusSeverity(label) {
  if (label === 'Terverifikasi') return 'success';
  if (label === 'Menunggu' || label === 'Draf') return 'warn';
  if (label === 'Ditolak' || label === 'Daftar hitam') return 'danger';
  return 'secondary';
}

/** Label persen kartu yang aman saat penyebut nol. */
function percentLabel(value) {
  return value == null ? '—' : `${value}% dari total`;
}

watch(dataSource, () => {
  listPage.page = 1;
  kbliPage.value = 1;
  void loadDashboard({ includeOptions: true });
});

onMounted(() => loadDashboard({ includeOptions: true }));
</script>

<template>
  <div class="module-dashboard-vendor">
    <main class="dv-scroll">
      <header class="dv-header">
        <div>
          <div class="dv-title-row">
            <span class="dv-title-icon"><i class="ti ti-building" aria-hidden="true" /></span>
            <div>
              <h1>{{ moduleTitle }}</h1>
              <p>{{ moduleSubtitle }}</p>
            </div>
          </div>
        </div>
        <div class="dv-header-actions">
          <Tag v-if="isDummyActive || summary?.is_dummy" value="Data demo" severity="warn" />
          <SelectButton
            v-if="dummySelectable"
            v-model="dataSource"
            :options="sourceOptions"
            option-label="label"
            option-value="value"
            size="small"
          />
          <Button icon="pi pi-refresh" text rounded aria-label="Muat ulang dashboard" :loading="loading" @click="loadDashboard()" />
        </div>
      </header>

      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

      <section class="dv-filter-card" aria-label="Filter statistik penyedia">
        <div class="dv-search">
          <i class="pi pi-search" aria-hidden="true" />
          <InputText v-model="filter.q" placeholder="Cari nama atau kode penyedia" size="small" @keyup.enter="applyFilters" />
        </div>
        <Select v-model="filter.status" :options="statusOptions" option-label="label" option-value="value" placeholder="Semua status" show-clear size="small" @change="applyFilters" />
        <Select v-model="filter.klasifikasi" :options="klasifikasiOptions" option-label="label" option-value="value" placeholder="Semua klasifikasi" show-clear size="small" @change="applyFilters" />
        <Select v-model="filter.provinsi" :options="provinsiOptions" option-label="label" option-value="value" placeholder="Semua provinsi" filter show-clear size="small" @change="applyFilters" />
        <Select v-model="filter.tipe" :options="tipeOptions" option-label="label" option-value="value" placeholder="Semua tipe" show-clear size="small" @change="applyFilters" />
        <DatePicker v-model="filter.tgl_from" date-format="dd M yy" placeholder="Terdaftar dari" show-icon show-clear size="small" @date-select="applyFilters" @clear-click="applyFilters" />
        <DatePicker v-model="filter.tgl_to" date-format="dd M yy" placeholder="Terdaftar sampai" show-icon show-clear size="small" @date-select="applyFilters" @clear-click="applyFilters" />
        <Select v-model="filter.tahun" :options="tahunOptions" option-label="label" option-value="value" placeholder="Tahun tren" size="small" @change="applyFilters" />
        <Button label="Reset" icon="pi pi-filter-slash" severity="secondary" outlined size="small" @click="resetFilters" />
      </section>

      <div v-if="loading && !summary" class="dv-loading"><ProgressSpinner /></div>

      <template v-else-if="summary">
        <section class="dv-kpi-grid" aria-label="Ringkasan populasi penyedia">
          <article class="dv-kpi-card dv-kpi-card--primary">
            <span class="dv-kpi-icon"><i class="pi pi-users" aria-hidden="true" /></span>
            <div><span>Total penyedia</span><strong>{{ summary.kartu.total }}</strong><small>Populasi pada filter non-status</small></div>
          </article>
          <article class="dv-kpi-card dv-kpi-card--success">
            <span class="dv-kpi-icon"><i class="pi pi-verified" aria-hidden="true" /></span>
            <div><span>Terverifikasi</span><strong>{{ summary.kartu.terverifikasi }}</strong><small>{{ percentLabel(summary.kartu.persen.terverifikasi) }}</small></div>
          </article>
          <article class="dv-kpi-card dv-kpi-card--warn">
            <span class="dv-kpi-icon"><i class="pi pi-clock" aria-hidden="true" /></span>
            <div><span>Dalam verifikasi</span><strong>{{ summary.kartu.dalam_verifikasi }}</strong><small>{{ percentLabel(summary.kartu.persen.dalam_verifikasi) }}</small></div>
          </article>
          <article class="dv-kpi-card dv-kpi-card--muted">
            <span class="dv-kpi-icon"><i class="pi pi-pause-circle" aria-hidden="true" /></span>
            <div><span>Nonaktif</span><strong>{{ summary.kartu.nonaktif }}</strong><small>{{ percentLabel(summary.kartu.persen.nonaktif) }}</small></div>
          </article>
          <article class="dv-kpi-card dv-kpi-card--danger">
            <span class="dv-kpi-icon"><i class="pi pi-ban" aria-hidden="true" /></span>
            <div><span>Daftar hitam aktif</span><strong>{{ summary.kartu.blacklist }}</strong><small>{{ percentLabel(summary.kartu.persen.blacklist) }}</small></div>
          </article>
        </section>

        <section v-if="summary.insight?.length" class="dv-insights">
          <p v-for="(item, index) in summary.insight" :key="index"><i class="pi pi-sparkles" aria-hidden="true" />{{ item }}</p>
        </section>

        <section class="dv-chart-grid">
          <article class="dv-card">
            <header><div><h2>Klasifikasi usaha</h2><p>Komposisi skala penyedia</p></div></header>
            <VueApexCharts type="donut" height="250" :options="klasifikasiChart.options" :series="klasifikasiChart.series" />
          </article>
          <article class="dv-card">
            <header><div><h2>Status penyedia</h2><p>Facet status pada filter non-status</p></div></header>
            <VueApexCharts type="donut" height="250" :options="statusChart.options" :series="statusChart.series" />
          </article>
          <article class="dv-card dv-card--wide">
            <header>
              <div><h2>Tren pendaftaran {{ filter.tahun }}</h2><p v-if="summary.tren_puncak">Puncak {{ summary.tren_puncak.bulan }} · {{ summary.tren_puncak.jumlah }} penyedia</p></div>
            </header>
            <VueApexCharts type="line" height="250" :options="trendChart.options" :series="trendChart.series" />
          </article>
          <article class="dv-card dv-card--wide">
            <header><div><h2>Sebaran provinsi</h2><p>12 provinsi dengan populasi terbesar</p></div></header>
            <VueApexCharts type="bar" height="280" :options="provinsiChart.options" :series="provinsiChart.series" />
          </article>
        </section>

        <section class="dv-widget-grid">
          <article class="dv-card">
            <header><div><h2>Top nilai kontrak</h2><p>Kontrak selain draf dan dibatalkan</p></div></header>
            <div v-if="summary.top_kontrak?.length" class="dv-rank-list">
              <button v-for="(row, index) in summary.top_kontrak" :key="row.vendor_id" type="button" @click="openVendor(row)">
                <span class="dv-rank">{{ index + 1 }}</span><span><strong>{{ row.nama }}</strong><small>{{ row.jumlah }} kontrak</small></span><b>{{ formatCurrency(row.nilai) }}</b>
              </button>
            </div>
            <p v-else class="dv-empty">Belum ada nilai kontrak pada filter ini.</p>
          </article>

          <article v-if="summary.kinerja?.tampil" class="dv-card">
            <header>
              <div><h2>Kinerja penyedia</h2><p>Rata-rata review yang sudah final</p></div>
              <Button label="Lihat semua" link size="small" @click="openPerformance()" />
            </header>
            <VueApexCharts type="donut" height="210" :options="kinerjaChart.options" :series="kinerjaChart.series" />
            <div class="dv-performance-list">
              <button v-for="row in summary.kinerja.top" :key="row.vendor_id" type="button" @click="openPerformance(row)">
                <span>{{ row.nama }}</span><Tag :value="`${row.predikat} · ${row.skor}`" severity="info" />
              </button>
            </div>
          </article>

          <article class="dv-card dv-card--wide">
            <header><div><h2>Sebaran koordinat</h2><p>Visual relatif, bukan peta geografis presisi · {{ summary.peta.tanpa_koordinat }} tanpa koordinat</p></div></header>
            <div v-if="summary.peta.titik?.length" class="dv-map" role="img" aria-label="Sebaran relatif koordinat penyedia">
              <button
                v-for="point in summary.peta.titik"
                :key="point.vendor_id"
                type="button"
                class="dv-map-dot"
                :class="markerClass(point)"
                :style="markerStyle(point)"
                :aria-label="`Buka ${point.nama}`"
                :title="`${point.nama} · ${point.tipe || 'Tipe belum diisi'} · ${point.klasifikasi} · ${point.jumlah_kontrak} kontrak · ${point.predikat || 'Belum dinilai'}`"
                @click="openVendor(point)"
              />
              <span class="dv-map-label dv-map-label--north">Utara</span>
              <span class="dv-map-label dv-map-label--south">Selatan</span>
            </div>
            <p v-else class="dv-empty">Belum ada pasangan koordinat yang dapat ditampilkan.</p>
          </article>
        </section>

        <section class="dv-widget-grid">
          <article class="dv-card">
            <header>
              <div><h2>Bidang usaha</h2><p>KBLI yang digunakan populasi penyedia</p></div>
              <span class="dv-pager">
                <Button icon="pi pi-chevron-left" text rounded size="small" aria-label="Bidang usaha sebelumnya" :disabled="kbliPage <= 1" @click="changeKbliPage(-1)" />
                <small>{{ summary.kbli.page }} / {{ Math.max(Math.ceil(summary.kbli.total / summary.kbli.limit), 1) }}</small>
                <Button icon="pi pi-chevron-right" text rounded size="small" aria-label="Bidang usaha berikutnya" :disabled="summary.kbli.page * summary.kbli.limit >= summary.kbli.total" @click="changeKbliPage(1)" />
              </span>
            </header>
            <div v-if="summary.kbli.rows?.length" class="dv-simple-list">
              <div v-for="row in summary.kbli.rows" :key="row.kode"><code>{{ row.kode }}</code><span>{{ row.nama }}</span><b>{{ row.jumlah }}</b></div>
            </div>
            <p v-else class="dv-empty">Belum ada bidang usaha pada filter ini.</p>
          </article>

          <article class="dv-card">
            <header><div><h2>Penyedia terbaru</h2><p>10 pendaftaran paling baru</p></div></header>
            <div v-if="summary.terbaru?.length" class="dv-simple-list">
              <button v-for="row in summary.terbaru" :key="row.vendor_id" type="button" @click="openVendor(row)">
                <span><strong>{{ row.nama }}</strong><small>{{ formatDate(row.dibuat, 'DM3Y') }}</small></span><Tag :value="row.status" :severity="statusSeverity(row.status)" />
              </button>
            </div>
            <p v-else class="dv-empty">Belum ada pendaftaran penyedia.</p>
          </article>

          <article class="dv-card">
            <header><div><h2>Aktivitas terbaru</h2><p>15 catatan pengelolaan terakhir</p></div></header>
            <div v-if="summary.aktivitas?.length" class="dv-activity-list">
              <div v-for="(row, index) in summary.aktivitas" :key="`${row.waktu}-${index}`">
                <i class="pi pi-history" aria-hidden="true" /><span><strong>{{ row.vendor_nama }}</strong><small>{{ row.kejadian }}<template v-if="row.catatan"> · {{ row.catatan }}</template></small></span><time>{{ formatDate(row.waktu, 'DM3Y') }}</time>
              </div>
            </div>
            <p v-else class="dv-empty">Belum ada aktivitas penyedia.</p>
          </article>
        </section>

        <article class="dv-card">
          <header><div><h2>Top transaksi penyedia</h2><p>Nilai kontrak dan tren enam bulan berdasarkan tanggal mulai kontrak</p></div></header>
          <div class="dv-table-scroll">
            <table v-if="summary.transaksi?.length" class="dv-table">
              <thead><tr><th>Penyedia</th><th>Kontrak</th><th>Nilai</th><th>Predikat</th><th>Tren 6 bulan</th></tr></thead>
              <tbody>
                <tr v-for="row in summary.transaksi" :key="row.vendor_id">
                  <td><button type="button" class="dv-link" @click="openVendor(row)">{{ row.nama }}</button></td>
                  <td>{{ row.jumlah }}</td><td>{{ formatCurrency(row.nilai) }}</td><td>{{ row.predikat || 'Belum dinilai' }}</td>
                  <td class="dv-spark"><VueApexCharts type="area" height="36" width="120" :options="sparkOptions()" :series="[{ name: 'Nilai', data: row.tren }]" /></td>
                </tr>
              </tbody>
            </table>
            <p v-else class="dv-empty">Belum ada transaksi kontrak pada filter ini.</p>
          </div>
        </article>

        <article class="dv-card">
          <header><div><h2>Daftar penyedia</h2><p>{{ listPage.total }} penyedia ditemukan</p></div></header>
          <DataTable
            :value="rows"
            data-key="vendor_id"
            lazy
            paginator
            :loading="tableLoading"
            :rows="listPage.limit"
            :first="(listPage.page - 1) * listPage.limit"
            :total-records="listPage.total"
            :rows-per-page-options="[10, 20, 50]"
            :sort-field="listPage.sortField"
            :sort-order="listPage.sortOrder"
            striped-rows
            size="small"
            @page="onPageChange"
            @sort="onSort"
          >
            <Column field="kode" header="Kode" sortable />
            <Column field="nama" header="Penyedia" sortable>
              <template #body="{ data }"><button type="button" class="dv-link" @click="openVendor(data)">{{ data.nama }}</button></template>
            </Column>
            <Column field="klasifikasi" header="Klasifikasi" />
            <Column field="tipe" header="Tipe" sortable />
            <Column field="provinsi" header="Provinsi" sortable />
            <Column field="dibuat" sort-field="created_at" header="Terdaftar" sortable>
              <template #body="{ data }">{{ formatDate(data.dibuat, 'DM3Y') }}</template>
            </Column>
            <Column field="status" header="Status" sortable>
              <template #body="{ data }"><Tag :value="data.status" :severity="statusSeverity(data.status)" /></template>
            </Column>
            <template #empty><div class="dv-empty">Tidak ada penyedia yang sesuai filter.</div></template>
          </DataTable>
        </article>
      </template>
    </main>
  </div>
</template>
