<script setup>
/**
 * Tampilan dashboard tender: filter, facet, ApexCharts, monitoring, dan pending approval.
 */
import { computed, reactive, ref, watch } from 'vue';
import VueApexCharts from 'vue3-apexcharts';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import DatePicker from 'primevue/datepicker';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import SelectButton from 'primevue/selectbutton';
import Tag from 'primevue/tag';
import ToggleSwitch from 'primevue/toggleswitch';
import { useProcReqView } from '@/composables/useProcReqView';
import { useProcurementProcess } from '@/composables/useProcurementProcess';

const props = defineProps({
  /** Judul dari fw_modules.name. */
  moduleTitle: { type: String, default: '' },
  /** Grup menu untuk breadcrumb. */
  breadcrumbGroup: { type: String, default: '' },
  /** Label breadcrumb terakhir. */
  breadcrumbCurrent: { type: String, default: '' },
  /** Opsi filter dari action data.list. */
  options: { type: Object, default: () => ({}) },
  /** Filter aktif milik orkestrator. */
  filter: { type: Object, required: true },
  /** Payload ringkasan tender. */
  summary: { type: Object, default: null },
  /** Baris monitoring tender. */
  rows: { type: Array, default: () => [] },
  /** Meta halaman monitoring. */
  page: { type: Object, required: true },
  /** Payload pending approval. */
  pending: { type: Object, default: null },
  /** Kata kunci yang sudah diterapkan. */
  appliedKeyword: { type: String, default: '' },
  /** Penanda pemuatan ringkasan. */
  loading: { type: Boolean, default: false },
  /** Penanda pemuatan tabel. */
  tableLoading: { type: Boolean, default: false },
  /** Sumber live atau demo. */
  dataSource: { type: String, default: 'live' },
  /** Pilihan sumber data dashboard. */
  sourceOptions: { type: Array, default: () => [] },
  /** Switcher demo tersedia pada lingkungan aktif. */
  dummySelectable: { type: Boolean, default: false },
  /** Data demo sedang dipakai. */
  isDummyActive: { type: Boolean, default: false },
  /** Izin menampilkan pending approval. */
  canPending: { type: Boolean, default: false },
  /** Formatter tanggal global. */
  formatDate: { type: Function, required: true },
  /** Formatter angka global. */
  formatNumber: { type: Function, required: true },
  /** Formatter rupiah global. */
  formatRupiah: { type: Function, required: true },
});

const emit = defineEmits([
  'update:dataSource',
  'apply-filter',
  'refresh',
  'page',
  'sort',
  'open-deep-link',
]);

/** ID sumber untuk navigasi tab tender. */
const MODULE_ID = 'dashboard-procurement';

// Navigasi shell ke detail; request API tetap memakai modul dashboard sendiri.
const { openProcReqView } = useProcReqView(MODULE_ID);
const { openProcurementProcess } = useProcurementProcess(MODULE_ID);

/** Tahun berjalan; tahun default tidak dihitung sebagai filter aktif. */
const CURRENT_YEAR = new Date().getFullYear();

/** Ubah yyyy-mm-dd menjadi Date lokal. */
function toDate(value) {
  return value ? new Date(`${value}T00:00:00`) : null;
}

/** Salin filter orkestrator ke objek draf dialog. */
function cloneFilter(value = {}) {
  return {
    tahun: Number(value.tahun) || CURRENT_YEAR,
    organisasi_id: value.organisasi_id ?? null,
    metode_id: value.metode_id ?? null,
    jenis_pengadaan_id: value.jenis_pengadaan_id ?? null,
    tahap_id: value.tahap_id ?? null,
    status: value.status ?? null,
    publish: value.publish ?? null,
    pic_user_id: value.pic_user_id ?? null,
    pic_saya: Boolean(value.pic_saya),
    q: String(value.q ?? ''),
    tgl_from: toDate(value.tgl_from),
    tgl_to: toDate(value.tgl_to),
  };
}

/** Dialog filter tender. */
const filterOpen = ref(false);
/** Salinan filter di dialog; baru dipakai setelah Terapkan. */
const filterDraft = reactive(cloneFilter(props.filter));
/** Filter aktif untuk facet metode/proses (langsung terapkan). */
const draft = reactive({ ...props.filter });
/** Alias payload ringkasan agar template ringkas. */
const s = computed(() => props.summary ?? {});
/** True bila sumber demo dipilih atau respons bertanda is_dummy. */
const showDemoMode = computed(() => Boolean(props.isDummyActive || props.summary?.is_dummy));
/** Jumlah filter dialog yang membatasi ringkasan (tahun berjalan tidak dihitung). */
const activeFilterCount = computed(() => {
  let count = 0;
  if (Number(props.filter.tahun) !== CURRENT_YEAR) count += 1;
  if (props.filter.organisasi_id) count += 1;
  if (props.filter.metode_id) count += 1;
  if (props.filter.jenis_pengadaan_id) count += 1;
  if (props.filter.tahap_id) count += 1;
  if (props.filter.status) count += 1;
  if (props.filter.publish) count += 1;
  if (props.filter.pic_user_id) count += 1;
  if (props.filter.pic_saya) count += 1;
  if (props.filter.tgl_from) count += 1;
  if (props.filter.tgl_to) count += 1;
  if (String(props.filter.q ?? '').trim()) count += 1;
  return count;
});
/** Mode tema chart mengikuti kelas tema PrimeVue. */
const chartTheme = computed(() =>
  document.documentElement.classList.contains('p-dark') ? 'dark' : 'light',
);

/** Ubah Date menjadi yyyy-mm-dd tanpa pergeseran zona waktu. */
function dateParam(value) {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) return null;
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Ambil warna token CSS dengan fallback yang tetap terbaca. */
function chartColor(token, fallback) {
  const value = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
  return value || fallback;
}

/** Opsi dasar bersama ApexCharts (toolbar, tema, font). */
function baseChartOptions(extra = {}) {
  return {
    chart: {
      fontFamily: 'inherit',
      toolbar: { show: false },
      background: 'transparent',
      animations: { speed: 350 },
    },
    theme: { mode: chartTheme.value },
    dataLabels: { enabled: false },
    legend: { position: 'bottom', fontSize: '11px' },
    grid: { borderColor: chartColor('--fw-border', '#e2e8f0'), strokeDashArray: 3 },
    noData: { text: 'Belum ada data pada filter ini.' },
    ...extra,
  };
}

/** Seri donut metode. */
const methodSeries = computed(() => (s.value?.charts?.metode?.series ?? []).map(Number));
/** Opsi donut metode. */
const methodOptions = computed(() => baseChartOptions({
  labels: s.value?.charts?.metode?.labels ?? [],
  colors: ['#2563eb', '#7c3aed', '#0d9488', '#ea580c', '#64748b'],
  plotOptions: { pie: { donut: { size: '66%' } } },
  tooltip: { y: { formatter: (value) => `${props.formatNumber(value)} paket` } },
}));
/** Seri bar horizontal tahap berjalan. */
const stageSeries = computed(() => [{
  name: 'Paket',
  data: (s.value?.charts?.tahap?.series ?? []).map(Number),
}]);
/** Opsi bar horizontal tahap berjalan. */
const stageOptions = computed(() => baseChartOptions({
  colors: [chartColor('--p-primary-color', '#2563eb')],
  plotOptions: { bar: { horizontal: true, borderRadius: 4, barHeight: '55%' } },
  xaxis: { categories: s.value?.charts?.tahap?.labels ?? [] },
  tooltip: { y: { formatter: (value) => `${props.formatNumber(value)} paket` } },
}));
/** Seri donut status paket. */
const statusSeries = computed(() => (s.value?.charts?.status?.series ?? []).map(Number));
/** Opsi donut status paket. */
const statusOptions = computed(() => baseChartOptions({
  labels: s.value?.charts?.status?.labels ?? [],
  colors: ['#64748b', '#2563eb', '#0d9488', '#7c3aed', '#16a34a', '#dc2626'],
  plotOptions: { pie: { donut: { size: '66%' } } },
  tooltip: { y: { formatter: (value) => `${props.formatNumber(value)} paket` } },
}));
/** Seri donut status publish. */
const publishSeries = computed(() => (s.value?.charts?.publish?.series ?? []).map(Number));
/** Opsi donut status publish. */
const publishOptions = computed(() => baseChartOptions({
  labels: s.value?.charts?.publish?.labels ?? [],
  colors: ['#16a34a', '#f59e0b'],
  plotOptions: { pie: { donut: { size: '66%' } } },
  tooltip: { y: { formatter: (value) => `${props.formatNumber(value)} paket` } },
}));
/** Seri combo bar+line paket masuk vs selesai per bulan. */
const masukSelesaiSeries = computed(() => [
  {
    name: 'Masuk',
    type: 'column',
    data: (s.value?.charts?.masuk_selesai?.masuk ?? []).map(Number),
  },
  {
    name: 'Selesai',
    type: 'line',
    data: (s.value?.charts?.masuk_selesai?.selesai ?? []).map(Number),
  },
]);
/** Opsi combo masuk vs selesai. */
const masukSelesaiOptions = computed(() => {
  const base = baseChartOptions({
    colors: [chartColor('--p-primary-color', '#2563eb'), '#16a34a'],
    stroke: { width: [0, 3], curve: 'smooth' },
    markers: { size: [0, 3] },
    plotOptions: { bar: { columnWidth: '55%', borderRadius: 3 } },
    xaxis: { categories: s.value?.charts?.masuk_selesai?.labels ?? [] },
    yaxis: { min: 0, forceNiceScale: true, labels: { formatter: (v) => props.formatNumber(v) } },
    tooltip: { y: { formatter: (value) => `${props.formatNumber(value)} paket` } },
  });
  return { ...base, chart: { ...base.chart, type: 'line', stacked: false } };
});
/** Seri bar grup pagu dan HPS per bulan. */
const paguHpsSeries = computed(() => [
  { name: 'Pagu', data: (s.value?.charts?.pagu_hps?.pagu ?? []).map(Number) },
  { name: 'HPS', data: (s.value?.charts?.pagu_hps?.hps ?? []).map(Number) },
]);
/** Opsi bar pagu vs HPS bulanan. */
const paguHpsOptions = computed(() => baseChartOptions({
  colors: [chartColor('--p-primary-color', '#2563eb'), '#0d9488'],
  plotOptions: { bar: { columnWidth: '62%', borderRadius: 3 } },
  xaxis: { categories: s.value?.charts?.pagu_hps?.labels ?? [] },
  yaxis: {
    labels: {
      formatter: (value) => {
        const n = Number(value);
        if (!Number.isFinite(n)) return '';
        if (Math.abs(n) >= 1_000_000_000) return `${props.formatNumber(n / 1_000_000_000, 1)} M`;
        if (Math.abs(n) >= 1_000_000) return `${props.formatNumber(n / 1_000_000, 0)} jt`;
        return props.formatNumber(n);
      },
    },
  },
  tooltip: { y: { formatter: (value) => props.formatRupiah(value) } },
}));
/** Seri donut jenis pengadaan. */
const jenisSeries = computed(() => (s.value?.charts?.jenis?.series ?? []).map(Number));
/** Opsi donut jenis pengadaan. */
const jenisOptions = computed(() => baseChartOptions({
  labels: s.value?.charts?.jenis?.labels ?? [],
  colors: ['#2563eb', '#7c3aed', '#0d9488', '#ea580c', '#64748b', '#16a34a'],
  plotOptions: { pie: { donut: { size: '66%' } } },
  tooltip: { y: { formatter: (value) => `${props.formatNumber(value)} paket` } },
}));
/** Seri bar horizontal beban paket per PIC. */
const picSeries = computed(() => [{
  name: 'Paket aktif',
  data: (s.value?.charts?.pic?.series ?? []).map(Number),
}]);
/** Opsi bar horizontal PIC. */
const picOptions = computed(() => baseChartOptions({
  colors: [chartColor('--p-primary-color', '#2563eb')],
  plotOptions: { bar: { horizontal: true, borderRadius: 4, barHeight: '55%' } },
  xaxis: { categories: s.value?.charts?.pic?.labels ?? [] },
  tooltip: { y: { formatter: (value) => `${props.formatNumber(value)} paket` } },
}));
/** Seri bar horizontal akumulasi HPS per metode. */
const hpsMetodeSeries = computed(() => [{
  name: 'HPS',
  data: (s.value?.charts?.hps_metode?.series ?? []).map(Number),
}]);
/** Opsi bar horizontal HPS per metode. */
const hpsMetodeOptions = computed(() => baseChartOptions({
  colors: ['#0d9488'],
  plotOptions: { bar: { horizontal: true, borderRadius: 4, barHeight: '55%' } },
  xaxis: { categories: s.value?.charts?.hps_metode?.labels ?? [] },
  tooltip: { y: { formatter: (value) => props.formatRupiah(value) } },
}));

/** Kirim filter aktif (facet atau dialog) ke orkestrator. */
function applyFilters(patch = {}) {
  Object.assign(draft, patch);
  emit('apply-filter', {
    ...draft,
    tgl_from: dateParam(draft.tgl_from instanceof Date ? draft.tgl_from : toDate(draft.tgl_from)),
    tgl_to: dateParam(draft.tgl_to instanceof Date ? draft.tgl_to : toDate(draft.tgl_to)),
    q: String(draft.q ?? '').trim(),
  });
}

/** Salin filter aktif ke dialog. */
function openFilterDialog() {
  Object.assign(filterDraft, cloneFilter(props.filter));
  filterOpen.value = true;
}

/** Terapkan isian dialog ke orkestrator. */
function applyFilterDialog() {
  applyFilters({
    tahun: Number(filterDraft.tahun) || CURRENT_YEAR,
    organisasi_id: filterDraft.organisasi_id || null,
    metode_id: filterDraft.metode_id || null,
    jenis_pengadaan_id: filterDraft.jenis_pengadaan_id || null,
    tahap_id: filterDraft.tahap_id || null,
    status: filterDraft.status || null,
    publish: filterDraft.publish || null,
    pic_user_id: filterDraft.pic_saya ? null : (filterDraft.pic_user_id || null),
    pic_saya: Boolean(filterDraft.pic_saya),
    q: String(filterDraft.q ?? '').trim(),
    tgl_from: filterDraft.tgl_from,
    tgl_to: filterDraft.tgl_to,
  });
  filterOpen.value = false;
}

/** Reset seluruh filter ke tahun berjalan. */
function resetFilters() {
  applyFilters({
    tahun: CURRENT_YEAR,
    organisasi_id: null,
    metode_id: null,
    jenis_pengadaan_id: null,
    tahap_id: null,
    status: null,
    publish: null,
    pic_user_id: null,
    pic_saya: false,
    q: '',
    tgl_from: null,
    tgl_to: null,
  });
  filterOpen.value = false;
}

/** Pilih kartu metode atau kosongkan lewat kartu Semua. */
function selectMethod(methodId) {
  applyFilters({ metode_id: methodId || null });
}

/** Pilih facet proses dan bersihkan dimensi proses yang berlawanan. */
function selectProcess(type) {
  if (type === 'sudah_publish' || type === 'belum_publish') {
    applyFilters({ publish: type === 'sudah_publish' ? 'sudah' : 'belum', status: null });
    return;
  }
  applyFilters({ publish: null, status: type });
}

/** Buka detail tender menurut status draft atau proses aktif. */
function openTender(row) {
  if (String(row?.paket_status ?? '') === 'draft') {
    openProcReqView({
      ...row,
      proc_req_id: row?.paket_id,
      proc_req_judul: row?.paket_judul,
      proc_req_nomor: row?.paket_kode,
    });
    return;
  }
  openProcurementProcess(row);
}

/** Label status paket yang ramah dibaca. */
function statusLabel(status) {
  return String(status ?? '—').replace(/_/g, ' ');
}

/** Teks tenggat prioritas: hari relatif / tanggal atau em dash. */
function tenggatText(row) {
  if (!row?.tenggat && !row?.hari_relatif) return '—';
  const rel = String(row.hari_relatif ?? '').trim();
  if (!row?.tenggat) return rel || '—';
  const datePart = props.formatDate(row.tenggat, 'DM3Y');
  return rel ? `${rel} / ${datePart}` : datePart;
}

/** Nada tag status tindakan prioritas. */
function tindakanSeverity(perluTindakan) {
  return perluTindakan ? 'warn' : 'success';
}

watch(
  () => props.filter,
  (value) => {
    Object.assign(draft, value || {});
    Object.assign(filterDraft, cloneFilter(value || {}));
  },
  { deep: true },
);
</script>

<template>
  <div class="ddp-scroll">
    <nav v-if="breadcrumbCurrent" class="ddp-crumbs" aria-label="Breadcrumb">
      <i class="pi pi-home" aria-hidden="true" />
      <template v-if="breadcrumbGroup">
        <i class="pi pi-angle-right" aria-hidden="true" />
        <span>{{ breadcrumbGroup }}</span>
      </template>
      <span class="ddp-crumbs-sep">/</span>
      <strong>{{ breadcrumbCurrent }}</strong>
    </nav>

    <header class="ddp-head">
      <div class="min-w-0">
        <h1 class="ddp-title">{{ moduleTitle }}</h1>
      </div>
      <div class="ddp-head-actions">
        <span
          class="ddp-mode"
          :class="showDemoMode ? 'ddp-mode--demo' : 'ddp-mode--live'"
          role="status"
        >
          <span class="ddp-mode-lamp" aria-hidden="true" />
          {{ showDemoMode ? 'DATA DEMO' : 'REAL-TIME' }}
        </span>
        <SelectButton
          v-if="dummySelectable"
          :model-value="dataSource"
          :options="sourceOptions"
          option-label="label"
          option-value="value"
          size="small"
          @update:model-value="emit('update:dataSource', $event)"
        />
        <Button severity="secondary" outlined size="small" aria-haspopup="dialog" @click="openFilterDialog">
          <i class="pi pi-filter" aria-hidden="true" />
          <span>Filter</span>
          <span v-if="activeFilterCount" class="ddp-filter-count">{{ activeFilterCount }}</span>
        </Button>
        <Button
          icon="pi pi-refresh"
          severity="secondary"
          outlined
          size="small"
          aria-label="Muat ulang dashboard"
          :loading="loading"
          @click="emit('refresh')"
        />
      </div>
    </header>

    <section class="ddp-method-grid" aria-label="Paket menurut metode">
      <button
        v-for="method in s.kartu_metode ?? []"
        :key="method.metode_id || 'semua'"
        type="button"
        class="ddp-card ddp-facet"
        :class="{ 'ddp-selected': String(draft.metode_id ?? '') === String(method.metode_id ?? '') }"
        @click="selectMethod(method.metode_id)"
      >
        <span>{{ method.nama }}</span>
        <strong>{{ formatNumber(method.jumlah ?? 0) }}</strong>
        <small>paket</small>
      </button>
    </section>

    <header class="ddp-section-head">
      <h2>Status proses</h2>
      <span>Publikasi dan tahap berjalan</span>
    </header>
    <section class="ddp-process-grid" aria-label="Status proses tender">
      <button type="button" class="ddp-card ddp-process ddp-success" @click="selectProcess('sudah_publish')">
        <i class="pi pi-megaphone" aria-hidden="true" />
        <span>Sudah publish</span>
        <strong>{{ formatNumber(s.proses?.sudah_publish ?? 0) }}</strong>
      </button>
      <button type="button" class="ddp-card ddp-process ddp-warning" @click="selectProcess('belum_publish')">
        <i class="pi pi-clock" aria-hidden="true" />
        <span>Belum publish</span>
        <strong>{{ formatNumber(s.proses?.belum_publish ?? 0) }}</strong>
      </button>
      <button type="button" class="ddp-card ddp-process ddp-danger" @click="selectProcess('gagal')">
        <i class="pi pi-times-circle" aria-hidden="true" />
        <span>Gagal / diulang</span>
        <strong>{{ formatNumber(s.proses?.gagal ?? 0) }}</strong>
      </button>
      <button type="button" class="ddp-card ddp-process ddp-primary" @click="selectProcess('berjalan')">
        <i class="pi pi-play-circle" aria-hidden="true" />
        <span>Sedang berjalan</span>
        <strong>{{ formatNumber(s.proses?.berjalan ?? 0) }}</strong>
      </button>
    </section>

    <header class="ddp-section-head">
      <h2>Sorotan &amp; analisis</h2>
      <span>Nilai, distribusi, dan tren</span>
    </header>
    <section class="ddp-highlight-grid" aria-label="Sorotan tender">
      <article class="ddp-card ddp-highlight">
        <span>Metode teratas</span>
        <strong>{{ s.highlight?.metode_teratas ?? '—' }}</strong>
        <small>{{ s.highlight?.persen_metode == null ? 'Belum ada persentase' : `${formatNumber(s.highlight.persen_metode, 1)}% paket` }}</small>
      </article>
      <article class="ddp-card ddp-highlight">
        <span>Tahap teramai</span>
        <strong>{{ s.highlight?.tahap_teratas ?? '—' }}</strong>
        <small>Tahap ongoing terbanyak</small>
      </article>
      <article class="ddp-card ddp-highlight">
        <span>Total pagu</span>
        <strong>{{ formatRupiah(s.highlight?.total_pagu ?? 0) }}</strong>
        <small>Menurut filter aktif</small>
      </article>
      <article class="ddp-card ddp-highlight">
        <span>Total HPS</span>
        <strong>{{ formatRupiah(s.highlight?.total_hps ?? 0) }}</strong>
        <small>Menurut filter aktif</small>
      </article>
    </section>

    <section v-if="s.insight?.length" class="ddp-insights" aria-label="Insight tender">
      <article v-for="(text, index) in s.insight" :key="index" class="ddp-insight">
        <i class="pi pi-lightbulb" aria-hidden="true" />
        <span>{{ text }}</span>
      </article>
    </section>

    <div class="ddp-chart-grid">
      <section class="ddp-card ddp-chart-card">
        <header><div><h2>Metode pengadaan</h2><p>Komposisi paket menurut metode</p></div></header>
        <VueApexCharts type="donut" height="280" :options="methodOptions" :series="methodSeries" />
      </section>
      <section class="ddp-card ddp-chart-card ddp-chart-span4">
        <header><div><h2>Tahap berjalan</h2><p>Jumlah paket pada tahap ongoing</p></div></header>
        <VueApexCharts type="bar" height="280" :options="stageOptions" :series="stageSeries" />
      </section>
      <section class="ddp-card ddp-chart-card ddp-chart-half">
        <header><div><h2>Status paket</h2><p>Distribusi status portofolio tender</p></div></header>
        <VueApexCharts type="donut" height="280" :options="statusOptions" :series="statusSeries" />
      </section>
      <section class="ddp-card ddp-chart-card ddp-chart-half">
        <header><div><h2>Status publish</h2><p>Paket yang sudah dan belum diumumkan</p></div></header>
        <VueApexCharts type="donut" height="280" :options="publishOptions" :series="publishSeries" />
      </section>
      <section class="ddp-card ddp-chart-card ddp-chart-wide">
        <header><div><h2>Paket masuk vs selesai</h2><p>Tren bulanan portofolio tahun {{ s.tahun ?? draft.tahun }}</p></div></header>
        <VueApexCharts type="line" height="280" :options="masukSelesaiOptions" :series="masukSelesaiSeries" />
      </section>
      <section class="ddp-card ddp-chart-card ddp-chart-wide">
        <header><div><h2>Pagu vs HPS</h2><p>Agregat nilai paket per bulan (tahun {{ s.tahun ?? draft.tahun }})</p></div></header>
        <VueApexCharts type="bar" height="280" :options="paguHpsOptions" :series="paguHpsSeries" />
      </section>
      <section class="ddp-card ddp-chart-card">
        <header><div><h2>Jenis pengadaan</h2><p>Komposisi paket menurut jenis</p></div></header>
        <VueApexCharts type="donut" height="280" :options="jenisOptions" :series="jenisSeries" />
      </section>
      <section class="ddp-card ddp-chart-card ddp-chart-span4">
        <header><div><h2>Beban per PIC</h2><p>Paket aktif per penanggung jawab (top 10)</p></div></header>
        <VueApexCharts type="bar" height="280" :options="picOptions" :series="picSeries" />
      </section>
      <section class="ddp-card ddp-chart-card ddp-chart-wide">
        <header><div><h2>Nilai HPS per metode</h2><p>Akumulasi HPS portofolio menurut metode</p></div></header>
        <VueApexCharts type="bar" height="280" :options="hpsMetodeOptions" :series="hpsMetodeSeries" />
      </section>
    </div>

    <header class="ddp-section-head">
      <h2>Prioritas &amp; tugas</h2>
      <span>Daftar paket dan pending approval</span>
    </header>
    <section class="ddp-card ddp-table-card">
      <header class="ddp-card-head">
        <div>
          <h2>Daftar Paket Prioritas</h2>
          <p>Paket dengan tenggat terdekat dan yang perlu tindakan — urut otomatis menurut prioritas</p>
        </div>
        <span class="ddp-badge-aktif">{{ formatNumber(page.total ?? 0) }} paket aktif</span>
      </header>
      <DataTable
        :value="rows"
        data-key="paket_id"
        lazy
        removable-sort
        size="small"
        striped-rows
        :loading="tableLoading"
        :sort-field="page.sortField || undefined"
        :sort-order="page.sortField ? page.sortOrder : undefined"
        @sort="emit('sort', $event)"
        @row-click="openTender($event.data)"
      >
        <Column field="paket_judul" header="Paket" sortable>
          <template #body="{ data }">
            <button type="button" class="ddp-table-link" @click.stop="openTender(data)">
              <small><AppHighlightText :text="data.paket_kode || '—'" :keyword="appliedKeyword" /></small>
              <AppHighlightText :text="data.paket_judul" :keyword="appliedKeyword" />
            </button>
          </template>
        </Column>
        <Column field="organisasi_nama" header="Unit / PIC">
          <template #body="{ data }">
            <AppHighlightText :text="data.organisasi_nama || '—'" :keyword="appliedKeyword" />
            <small class="ddp-cell-sub"><AppHighlightText :text="data.pic_nama || '—'" :keyword="appliedKeyword" /></small>
          </template>
        </Column>
        <Column field="metode_nama" header="Metode">
          <template #body="{ data }"><AppHighlightText :text="data.metode_nama || '—'" :keyword="appliedKeyword" /></template>
        </Column>
        <Column field="paket_hps" header="HPS" sortable>
          <template #body="{ data }">
            <span class="ddp-money">{{ formatRupiah(data.paket_hps ?? 0) }}</span>
          </template>
        </Column>
        <Column field="tahap_nama" header="Tahap">
          <template #body="{ data }"><AppHighlightText :text="data.tahap_nama || '—'" :keyword="appliedKeyword" /></template>
        </Column>
        <Column field="perlu_tindakan" header="Status" sortable>
          <template #body="{ data }">
            <Tag
              :value="data.perlu_tindakan ? 'Perlu tindakan' : 'Dalam jadwal'"
              :severity="tindakanSeverity(data.perlu_tindakan)"
            />
          </template>
        </Column>
        <Column field="tenggat" header="Tenggat" sortable>
          <template #body="{ data }">{{ tenggatText(data) }}</template>
        </Column>
        <Column header="Detail" style="width: 5.5rem">
          <template #body="{ data }">
            <Button
              label="Detail"
              icon="pi pi-eye"
              size="small"
              text
              aria-label="Buka detail paket"
              @click.stop="openTender(data)"
            />
          </template>
        </Column>
        <template #empty><div class="ddp-empty">Tidak ada paket prioritas pada filter ini.</div></template>
        <template #footer>
          <AppPaginatorBar
            :first="(page.page - 1) * page.limit"
            :rows="page.limit"
            :total-records="page.total"
            :rows-per-page-options="[10, 20, 50, 100]"
            record-label="paket"
            @page="emit('page', $event)"
          />
        </template>
      </DataTable>
    </section>

    <section v-if="canPending" class="ddp-card ddp-pending-card">
      <header class="ddp-card-head">
        <div><h2>Menunggu keputusan Anda</h2><p>Tugas persetujuan dari modul sumber</p></div>
        <strong>{{ formatNumber(pending?.total ?? 0) }} tugas</strong>
      </header>
      <DataTable :value="pending?.rows ?? []" data-key="approval_tugas_id" size="small" striped-rows>
        <Column field="tipe_label" header="Dokumen" />
        <Column field="created_at" header="Dibuat">
          <template #body="{ data }">{{ data.created_at ? formatDate(data.created_at, 'DM3Y') : '—' }}</template>
        </Column>
        <Column field="status_instance" header="Status">
          <template #body="{ data }"><Tag :value="statusLabel(data.status_instance)" severity="warn" /></template>
        </Column>
        <Column header="Aksi">
          <template #body="{ data }">
            <Button
              label="Buka modul"
              icon="pi pi-external-link"
              size="small"
              text
              @click="emit('open-deep-link', data.deep_link)"
            />
          </template>
        </Column>
        <template #empty><div class="ddp-empty">Tidak ada dokumen yang menunggu keputusan Anda.</div></template>
      </DataTable>
    </section>

    <AppModalDialog
      v-model:visible="filterOpen"
      dialog-class="ddp-filter-dialog"
      variant="primary"
      icon="pi pi-filter"
      title="Filter tender"
      subtitle="Saring ringkasan, chart, dan daftar monitoring"
      size="form"
    >
      <div class="ddp-filter-grid">
        <div class="ddp-field">
          <label for="ddp-f-tahun">Tahun</label>
          <Select v-model="filterDraft.tahun" input-id="ddp-f-tahun" :options="options.tahun_options ?? []" placeholder="Pilih tahun" size="small" />
        </div>
        <div class="ddp-field">
          <label for="ddp-f-org">Organisasi</label>
          <Select
            v-model="filterDraft.organisasi_id"
            input-id="ddp-f-org"
            :options="options.organisasi ?? []"
            option-label="organisasi_nama"
            option-value="organisasi_id"
            placeholder="Semua organisasi"
            filter
            show-clear
            size="small"
          />
        </div>
        <div class="ddp-field">
          <label for="ddp-f-status">Status</label>
          <Select v-model="filterDraft.status" input-id="ddp-f-status" :options="options.status ?? []" placeholder="Semua status" show-clear size="small" />
        </div>
        <div class="ddp-field">
          <label for="ddp-f-tahap">Tahap berjalan</label>
          <Select
            v-model="filterDraft.tahap_id"
            input-id="ddp-f-tahap"
            :options="options.tahap ?? []"
            option-label="tahap_nama"
            option-value="tahap_id"
            placeholder="Semua tahap"
            show-clear
            size="small"
          />
        </div>
        <div class="ddp-field">
          <label for="ddp-f-jenis">Jenis pengadaan</label>
          <Select
            v-model="filterDraft.jenis_pengadaan_id"
            input-id="ddp-f-jenis"
            :options="options.jenis_pengadaan ?? []"
            option-label="jenis_pengadaan_nama"
            option-value="jenis_pengadaan_id"
            placeholder="Semua jenis"
            show-clear
            size="small"
          />
        </div>
        <div class="ddp-field">
          <label for="ddp-f-publish">Publish</label>
          <Select
            v-model="filterDraft.publish"
            input-id="ddp-f-publish"
            :options="[{ label: 'Sudah publish', value: 'sudah' }, { label: 'Belum publish', value: 'belum' }]"
            option-label="label"
            option-value="value"
            placeholder="Semua publish"
            show-clear
            size="small"
          />
        </div>
        <div class="ddp-field">
          <label for="ddp-f-pic">PIC</label>
          <Select
            v-model="filterDraft.pic_user_id"
            input-id="ddp-f-pic"
            :options="options.pic ?? []"
            option-label="nama"
            option-value="user_id"
            placeholder="Semua PIC"
            filter
            show-clear
            :disabled="filterDraft.pic_saya"
            size="small"
          />
        </div>
        <div class="ddp-field">
          <label for="ddp-f-from">Dari tanggal</label>
          <DatePicker v-model="filterDraft.tgl_from" input-id="ddp-f-from" date-format="dd M yy" placeholder="Pilih tanggal" show-icon show-clear size="small" />
        </div>
        <div class="ddp-field">
          <label for="ddp-f-to">Sampai tanggal</label>
          <DatePicker v-model="filterDraft.tgl_to" input-id="ddp-f-to" date-format="dd M yy" placeholder="Pilih tanggal" show-icon show-clear size="small" />
        </div>
        <div class="ddp-field ddp-toggle-field">
          <label for="ddp-f-pic-saya">PIC saya</label>
          <ToggleSwitch v-model="filterDraft.pic_saya" input-id="ddp-f-pic-saya" />
        </div>
        <div class="ddp-field ddp-search-field">
          <label for="ddp-f-q">Cari paket</label>
          <span class="ddp-search">
            <i class="pi pi-search" aria-hidden="true" />
            <InputText v-model="filterDraft.q" input-id="ddp-f-q" size="small" placeholder="Judul, kode, metode, PIC..." />
          </span>
        </div>
      </div>
      <template #footer>
        <Button label="Reset" icon="pi pi-filter-slash" severity="secondary" text @click="resetFilters" />
        <Button label="Batal" severity="secondary" outlined @click="filterOpen = false" />
        <Button label="Terapkan" icon="pi pi-check" @click="applyFilterDialog" />
      </template>
    </AppModalDialog>
  </div>
</template>
