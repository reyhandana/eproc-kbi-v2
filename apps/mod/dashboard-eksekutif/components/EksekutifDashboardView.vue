<script setup>
/**
 * Tampilan dashboard eksekutif: filter, KPI, ApexCharts, tabel, dan agenda.
 */
import { computed, reactive, ref, watch } from 'vue';
import VueApexCharts from 'vue3-apexcharts';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import DatePicker from 'primevue/datepicker';
import Select from 'primevue/select';
import SelectButton from 'primevue/selectbutton';
import Tag from 'primevue/tag';
import { useContractView } from '@/composables/useContractView';
import { useProcReqView } from '@/composables/useProcReqView';
import { useProcurementProcess } from '@/composables/useProcurementProcess';
import { useModulesStore } from '@/stores/modules';

const props = defineProps({
  /** Judul dari fw_modules.name. */
  moduleTitle: { type: String, default: '' },
  /** Grup menu untuk breadcrumb. */
  breadcrumbGroup: { type: String, default: '' },
  /** Label breadcrumb terakhir. */
  breadcrumbCurrent: { type: String, default: '' },
  /** Opsi filter data_list. */
  options: { type: Object, default: () => ({}) },
  /** Filter aktif milik orkestrator. */
  filter: { type: Object, required: true },
  /** Payload stats_summary. */
  summary: { type: Object, default: null },
  /** Daftar pengadaan aktif. */
  activeRows: { type: Array, default: () => [] },
  /** Daftar penetapan belum berkontrak. */
  pendingRows: { type: Array, default: () => [] },
  /** Meta pagination daftar aktif. */
  activePage: { type: Object, required: true },
  /** Meta pagination daftar belum berkontrak. */
  pendingPage: { type: Object, required: true },
  /** Pemuatan ringkasan. */
  loading: { type: Boolean, default: false },
  /** Pemuatan daftar aktif. */
  activeLoading: { type: Boolean, default: false },
  /** Pemuatan daftar belum berkontrak. */
  pendingLoading: { type: Boolean, default: false },
  /** Sumber live atau dummy. */
  dataSource: { type: String, default: 'live' },
  /** Opsi sumber dashboard. */
  sourceOptions: { type: Array, default: () => [] },
  /** Switcher dummy hanya tersedia di lingkungan dev. */
  dummySelectable: { type: Boolean, default: false },
  /** Data demo sedang dipakai. */
  isDummyActive: { type: Boolean, default: false },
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
  'active-page',
  'pending-page',
]);

/** ID sumber untuk deep-link antar layar. */
const MODULE_ID = 'dashboard-eksekutif';

// Navigasi shell ke layar sumber; API tetap hanya memakai module_id dashboard ini.
const modulesStore = useModulesStore();
const { openProcReqView } = useProcReqView(MODULE_ID);
const { openProcurementProcess } = useProcurementProcess(MODULE_ID);
const { openContractView } = useContractView(MODULE_ID);

/** Tahun berjalan; tahun default tidak dihitung sebagai filter aktif. */
const CURRENT_YEAR = new Date().getFullYear();
/** Dialog filter populasi dashboard. */
const filterOpen = ref(false);
/** Salinan filter di dialog; baru dipakai setelah Terapkan. */
const filterDraft = reactive({
  tahun: props.filter.tahun ?? CURRENT_YEAR,
  organisasi_id: props.filter.organisasi_id ?? null,
  metode_id: props.filter.metode_id ?? null,
  jenis_pengadaan_id: props.filter.jenis_pengadaan_id ?? null,
  sumber_anggaran: props.filter.sumber_anggaran ?? null,
  tgl_from: props.filter.tgl_from ? new Date(`${props.filter.tgl_from}T00:00:00`) : null,
  tgl_to: props.filter.tgl_to ? new Date(`${props.filter.tgl_to}T00:00:00`) : null,
});
/** Jumlah filter dialog yang membatasi ringkasan (tahun berjalan tidak dihitung). */
const activeFilterCount = computed(() => {
  let count = 0;
  if (Number(props.filter.tahun) !== CURRENT_YEAR) count += 1;
  if (props.filter.organisasi_id) count += 1;
  if (props.filter.metode_id) count += 1;
  if (props.filter.jenis_pengadaan_id) count += 1;
  if (props.filter.sumber_anggaran) count += 1;
  if (props.filter.tgl_from) count += 1;
  if (props.filter.tgl_to) count += 1;
  return count;
});

/** Alias ringkas payload ringkasan. */
const s = computed(() => props.summary ?? {});
/** True bila sumber demo dipilih atau respons bertanda is_dummy. */
const showDemoMode = computed(() => Boolean(props.isDummyActive || props.summary?.is_dummy));
/** Mode tema ApexCharts mengikuti class tema halaman. */
const chartTheme = computed(() =>
  document.documentElement.classList.contains('p-dark') ? 'dark' : 'light',
);

/** Ambil warna token CSS modul dengan fallback aman. */
function chartColor(token, fallback) {
  const value = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
  return value || fallback;
}

/** Opsi dasar seluruh ApexCharts. */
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
    legend: { position: 'bottom', fontSize: '12px' },
    grid: { borderColor: chartColor('--fw-border', '#e2e8f0'), strokeDashArray: 3 },
    noData: { text: 'Belum ada data pada filter ini.' },
    ...extra,
  };
}

/** Seri kolom perbandingan HPS dan nilai kontrak. */
const contractValueSeries = computed(() => [{
  name: 'Nilai',
  data: [
    Number(s.value?.kontrak?.hps ?? 0),
    Number(s.value?.kontrak?.nilai ?? 0),
    Number(s.value?.kontrak?.selisih ?? 0),
  ],
}]);
/** Opsi kolom perbandingan HPS dan kontrak. */
const contractValueOptions = computed(() => baseChartOptions({
  colors: [chartColor('--p-primary-color', '#2563eb')],
  plotOptions: { bar: { borderRadius: 5, columnWidth: '50%', distributed: true } },
  xaxis: { categories: ['HPS', 'Nilai kontrak', 'Selisih'] },
  yaxis: { labels: { formatter: (value) => moneyShort(value) } },
  tooltip: { y: { formatter: (value) => props.formatRupiah(value) } },
}));

/** Seri donut status paket. */
const statusSeries = computed(() => (s.value?.status_paket ?? []).map((row) => Number(row.jumlah ?? 0)));
/** Opsi donut status paket. */
const statusOptions = computed(() => baseChartOptions({
  labels: (s.value?.status_paket ?? []).map((row) => row.label),
  colors: ['#2563eb', '#16a34a', '#f59e0b', '#94a3b8'],
  plotOptions: { pie: { donut: { size: '65%' } } },
  tooltip: { y: { formatter: (value) => `${props.formatNumber(value)} paket` } },
}));

/** Seri donut metode pengadaan. */
const methodSeries = computed(() => (s.value?.metode ?? []).map((row) => Number(row.jumlah ?? 0)));
/** Opsi donut metode pengadaan. */
const methodOptions = computed(() => baseChartOptions({
  labels: (s.value?.metode ?? []).map((row) => row.label),
  colors: ['#7c3aed', '#0d9488', '#2563eb', '#ea580c', '#64748b'],
  plotOptions: { pie: { donut: { size: '65%' } } },
  tooltip: { y: { formatter: (value) => `${props.formatNumber(value)} paket` } },
}));

/** Seri bar top lima jenis berdasarkan nilai kontrak. */
const typeSeries = computed(() => [{
  name: 'Nilai kontrak',
  data: (s.value?.top_jenis ?? []).map((row) => Number(row.nilai ?? 0)),
}]);
/** Opsi bar horizontal top jenis pengadaan. */
const typeOptions = computed(() => baseChartOptions({
  colors: [chartColor('--p-primary-color', '#2563eb')],
  plotOptions: { bar: { horizontal: true, borderRadius: 4, barHeight: '58%' } },
  xaxis: {
    categories: (s.value?.top_jenis ?? []).map((row) => row.label),
    labels: { formatter: (value) => moneyShort(value) },
  },
  tooltip: { y: { formatter: (value) => props.formatRupiah(value) } },
}));

/** Seri bar jumlah paket per unit. */
const unitSeries = computed(() => [{
  name: 'Paket',
  data: (s.value?.unit ?? []).map((row) => Number(row.jumlah_paket ?? 0)),
}]);
/** Opsi bar unit organisasi. */
const unitOptions = computed(() => baseChartOptions({
  colors: ['#0d9488'],
  plotOptions: { bar: { horizontal: true, borderRadius: 4, barHeight: '55%' } },
  xaxis: { categories: (s.value?.unit ?? []).map((row) => row.organisasi_nama) },
  tooltip: { y: { formatter: (value) => `${props.formatNumber(value)} paket` } },
}));

/** Seri tren: tiga garis jumlah dan satu batang nilai kontrak. */
const trendSeries = computed(() => {
  const rows = s.value?.tren ?? [];
  return [
    { name: 'RUP baru', type: 'line', data: rows.map((row) => Number(row.rup_baru ?? 0)) },
    { name: 'PR baru', type: 'line', data: rows.map((row) => Number(row.pr_baru ?? 0)) },
    { name: 'Kontrak baru', type: 'line', data: rows.map((row) => Number(row.kontrak_baru ?? 0)) },
    { name: 'Nilai kontrak', type: 'bar', data: rows.map((row) => Number(row.nilai_kontrak ?? 0)) },
  ];
});
/** Opsi tren bulanan dengan sumbu nilai rupiah terpisah. */
const trendOptions = computed(() => baseChartOptions({
  colors: ['#2563eb', '#7c3aed', '#16a34a', '#f59e0b'],
  stroke: { width: [3, 3, 3, 0], curve: 'smooth' },
  plotOptions: { bar: { columnWidth: '42%', borderRadius: 3 } },
  xaxis: { categories: (s.value?.tren ?? []).map((row) => row.label) },
  yaxis: [
    { title: { text: 'Jumlah' }, min: 0, forceNiceScale: true },
    { show: false },
    { show: false },
    {
      opposite: true,
      title: { text: 'Nilai kontrak' },
      labels: { formatter: (value) => moneyShort(value) },
    },
  ],
  tooltip: {
    shared: true,
    y: {
      formatter: (value, context) =>
        context.seriesIndex === 3 ? props.formatRupiah(value) : props.formatNumber(value),
    },
  },
}));

/** Format uang ringkas untuk label sumbu chart. */
function moneyShort(value) {
  const amount = Number(value ?? 0);
  if (Math.abs(amount) >= 1_000_000_000_000) return `Rp${(amount / 1_000_000_000_000).toFixed(1)} T`;
  if (Math.abs(amount) >= 1_000_000_000) return `Rp${(amount / 1_000_000_000).toFixed(1)} M`;
  if (Math.abs(amount) >= 1_000_000) return `Rp${(amount / 1_000_000).toFixed(1)} jt`;
  return `Rp${props.formatNumber(amount)}`;
}

/** Teks persen atau tanda kosong untuk penyebut nol. */
function percentText(value) {
  return value == null ? '—' : `${props.formatNumber(value, 1)}%`;
}

/** Ubah Date menjadi yyyy-mm-dd tanpa pergeseran zona waktu. */
function dateParam(value) {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) return null;
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Salin filter aktif ke dialog. */
function openFilterDialog() {
  filterDraft.tahun = Number(props.filter.tahun) || CURRENT_YEAR;
  filterDraft.organisasi_id = props.filter.organisasi_id ?? null;
  filterDraft.metode_id = props.filter.metode_id ?? null;
  filterDraft.jenis_pengadaan_id = props.filter.jenis_pengadaan_id ?? null;
  filterDraft.sumber_anggaran = props.filter.sumber_anggaran ?? null;
  filterDraft.tgl_from = props.filter.tgl_from ? new Date(`${props.filter.tgl_from}T00:00:00`) : null;
  filterDraft.tgl_to = props.filter.tgl_to ? new Date(`${props.filter.tgl_to}T00:00:00`) : null;
  filterOpen.value = true;
}

/** Terapkan isian dialog ke orkestrator. */
function applyFilterDialog() {
  emit('apply-filter', {
    tahun: Number(filterDraft.tahun) || CURRENT_YEAR,
    organisasi_id: filterDraft.organisasi_id || null,
    metode_id: filterDraft.metode_id || null,
    jenis_pengadaan_id: filterDraft.jenis_pengadaan_id || null,
    sumber_anggaran: filterDraft.sumber_anggaran || null,
    tgl_from: dateParam(filterDraft.tgl_from),
    tgl_to: dateParam(filterDraft.tgl_to),
  });
  filterOpen.value = false;
}

/** Reset seluruh filter ke nilai default tahun berjalan. */
function resetFilters() {
  emit('apply-filter', {
    tahun: CURRENT_YEAR,
    organisasi_id: null,
    metode_id: null,
    jenis_pengadaan_id: null,
    sumber_anggaran: null,
    tgl_from: null,
    tgl_to: null,
  });
  filterOpen.value = false;
}

/** Buka baris paket sesuai status dan identitas yang tersedia. */
function openPackage(row) {
  if (row?.plan_item_id) {
    openPlan(row);
    return;
  }
  if (String(row?.paket_status ?? '') === 'draft') {
    openProcReqView({
      ...row,
      proc_req_id: row.proc_req_id ?? row.paket_id,
      proc_req_judul: row.proc_req_judul ?? row.paket_judul,
      proc_req_nomor: row.proc_req_nomor ?? row.paket_kode,
    });
    return;
  }
  openProcurementProcess(row);
}

/** Buka detail RUP pada modul plan melalui payload tab. */
function openPlan(row) {
  const id = String(row?.plan_item_id ?? '').trim();
  if (!id) return;
  void modulesStore.openModule(
    { module_id: 'plan', name: 'Rencana Umum Pengadaan', icon: 'ti ti-clipboard-list' },
    false,
    { plan_item_id: id, from_module_id: MODULE_ID },
    true,
  );
}

/** Buka profil kontrak dari daftar terbaru. */
function openContract(row) {
  openContractView({
    ...row,
    contract_title: row.paket_judul ?? row.contract_kode,
    contract_nomor: row.contract_kode,
  });
}

/** Severity visual status paket pada tabel. */
function packageSeverity(status) {
  if (status === 'selesai') return 'success';
  if (status === 'draft') return 'secondary';
  if (status === 'dibatalkan' || status === 'tender_ulang') return 'danger';
  return 'info';
}

watch(
  () => props.filter,
  (value) => {
    filterDraft.tahun = Number(value?.tahun) || CURRENT_YEAR;
    filterDraft.organisasi_id = value?.organisasi_id ?? null;
    filterDraft.metode_id = value?.metode_id ?? null;
    filterDraft.jenis_pengadaan_id = value?.jenis_pengadaan_id ?? null;
    filterDraft.sumber_anggaran = value?.sumber_anggaran ?? null;
    filterDraft.tgl_from = value?.tgl_from ? new Date(`${value.tgl_from}T00:00:00`) : null;
    filterDraft.tgl_to = value?.tgl_to ? new Date(`${value.tgl_to}T00:00:00`) : null;
  },
  { deep: true },
);
</script>

<template>
  <div class="de-scroll">
    <nav v-if="breadcrumbCurrent" class="de-crumbs" aria-label="Breadcrumb">
      <i class="pi pi-home" aria-hidden="true" />
      <template v-if="breadcrumbGroup">
        <i class="pi pi-angle-right" aria-hidden="true" />
        <span>{{ breadcrumbGroup }}</span>
      </template>
      <span class="de-crumbs-sep">/</span>
      <strong>{{ breadcrumbCurrent }}</strong>
    </nav>

    <header class="de-head">
      <div class="min-w-0">
        <h1 class="de-title">{{ moduleTitle }}</h1>
      </div>
      <div class="de-head-actions">
        <span
          class="de-mode"
          :class="showDemoMode ? 'de-mode--demo' : 'de-mode--live'"
          role="status"
        >
          <span class="de-mode-lamp" aria-hidden="true" />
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
          <span v-if="activeFilterCount" class="de-filter-count">{{ activeFilterCount }}</span>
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

    <section class="de-kpi-section" aria-label="Ringkasan RUP dan PR">
      <article class="de-kpi-group de-card">
        <div class="de-group-head">
          <div>
            <span class="de-eyebrow">Rencana Umum Pengadaan</span>
            <h3>RUP</h3>
          </div>
          <span class="de-section-icon de-blue"><i class="pi pi-clipboard" aria-hidden="true" /></span>
        </div>
        <div class="de-mini-grid de-mini-grid-five">
          <div><span>Item</span><strong>{{ formatNumber(s.rup?.jumlah ?? 0) }}</strong></div>
          <div><span>Nilai</span><strong>{{ moneyShort(s.rup?.nilai) }}</strong></div>
          <div><span>Disetujui</span><strong>{{ formatNumber(s.rup?.disetujui ?? 0) }}</strong><small>{{ percentText(s.rup?.disetujui_persen) }}</small></div>
          <div><span>Ditolak</span><strong>{{ formatNumber(s.rup?.ditolak ?? 0) }}</strong><small>{{ percentText(s.rup?.ditolak_persen) }}</small></div>
          <div><span>Sudah pengadaan</span><strong>{{ formatNumber(s.rup?.sudah_pengadaan ?? 0) }}</strong></div>
        </div>
      </article>
      <article class="de-kpi-group de-card">
        <div class="de-group-head">
          <div>
            <span class="de-eyebrow">Purchase Request</span>
            <h3>PR</h3>
          </div>
          <span class="de-section-icon de-purple"><i class="pi pi-file" aria-hidden="true" /></span>
        </div>
        <div class="de-mini-grid">
          <div><span>Jumlah PR</span><strong>{{ formatNumber(s.pr?.jumlah ?? 0) }}</strong></div>
          <div><span>Nilai PR</span><strong>{{ moneyShort(s.pr?.nilai) }}</strong></div>
        </div>
      </article>
    </section>

    <header class="de-section-head">
      <h2>Portofolio paket &amp; kontrak</h2>
      <span>Status pelaksanaan dan nilai</span>
    </header>
    <section class="de-kpi-grid" aria-label="Ringkasan paket dan kontrak">
      <article class="de-card de-metric">
        <span>Total paket</span>
        <strong>{{ formatNumber(s.paket?.jumlah ?? 0) }}</strong>
        <small>{{ s.paket?.nilai_label ?? 'Pagu' }} {{ moneyShort(s.paket?.nilai) }}</small>
      </article>
      <button type="button" class="de-card de-metric de-clickable" @click="$refs.activeSection?.scrollIntoView({ behavior: 'smooth' })">
        <span>Dalam proses</span>
        <strong>{{ formatNumber(s.paket?.dalam_proses ?? 0) }}</strong>
        <small>lihat daftar pengadaan aktif</small>
      </button>
      <article class="de-card de-metric">
        <span>Sudah berkontrak</span>
        <strong>{{ formatNumber(s.paket?.berkontrak ?? 0) }}</strong>
        <small>Paket dengan kontrak</small>
      </article>
      <button type="button" class="de-card de-metric de-clickable de-warn" @click="$refs.pendingSection?.scrollIntoView({ behavior: 'smooth' })">
        <span>Belum berkontrak</span>
        <strong>{{ formatNumber(s.paket?.belum_kontrak ?? 0) }}</strong>
        <small>lihat daftar penetapan</small>
      </button>
      <article class="de-card de-metric">
        <span>Pekerjaan aktif</span>
        <strong>{{ formatNumber(s.kontrak?.pekerjaan_aktif ?? 0) }}</strong>
        <small>Kontrak berjalan</small>
      </article>
      <article class="de-card de-metric">
        <span>Kontrak selesai</span>
        <strong>{{ formatNumber(s.kontrak?.selesai ?? 0) }}</strong>
        <small>{{ percentText(s.kontrak?.selesai_persen) }} dari kontrak</small>
      </article>
    </section>

    <section class="de-card de-contract-strip">
      <div><span>Total HPS</span><strong>{{ formatRupiah(s.kontrak?.hps ?? 0) }}</strong></div>
      <div><span>Nilai kontrak</span><strong>{{ formatRupiah(s.kontrak?.nilai ?? 0) }}</strong></div>
      <div><span>Selisih</span><strong>{{ formatRupiah(s.kontrak?.selisih ?? 0) }}</strong><small>{{ percentText(s.kontrak?.persen) }}</small></div>
      <p>{{ s.catatan_selisih }}</p>
    </section>

    <header class="de-section-head">
      <h2>Analisis &amp; tren</h2>
      <span>Distribusi, capaian, dan insight</span>
    </header>
    <section v-if="s.insight?.length" class="de-insights">
      <article v-for="(item, index) in s.insight" :key="index" class="de-insight">
        <i class="pi pi-lightbulb" aria-hidden="true" />
        <span>{{ item }}</span>
      </article>
    </section>

    <div class="de-chart-grid">
      <section class="de-card de-chart-card">
        <header><div><h2>Capaian nilai kontrak</h2><p>Perbandingan HPS, nilai kontrak, dan selisih</p></div></header>
        <VueApexCharts type="bar" height="280" :options="contractValueOptions" :series="contractValueSeries" />
        <small class="de-chart-note">{{ s.catatan_selisih }}</small>
      </section>
      <section class="de-card de-chart-card">
        <header><div><h2>Distribusi status paket</h2><p>Kelompok tahap portofolio pengadaan</p></div></header>
        <VueApexCharts type="donut" height="280" :options="statusOptions" :series="statusSeries" />
      </section>
      <section class="de-card de-chart-card">
        <header><div><h2>Metode pengadaan</h2><p>Komposisi paket menurut metode</p></div></header>
        <VueApexCharts type="donut" height="280" :options="methodOptions" :series="methodSeries" />
      </section>
      <section class="de-card de-chart-card de-chart-half">
        <header><div><h2>Top 5 jenis pengadaan</h2><p>Urutan berdasarkan nilai kontrak</p></div></header>
        <VueApexCharts type="bar" height="280" :options="typeOptions" :series="typeSeries" />
      </section>
      <section class="de-card de-chart-card de-chart-half">
        <header><div><h2>Kinerja per organisasi</h2><p>Jumlah paket pada unit kerja</p></div></header>
        <VueApexCharts type="bar" height="280" :options="unitOptions" :series="unitSeries" />
      </section>
      <section class="de-card de-chart-card de-chart-wide">
        <header><div><h2>Tren 12 bulan</h2><p>RUP, PR, kontrak baru, dan nilai kontrak</p></div></header>
        <VueApexCharts type="line" height="280" :options="trendOptions" :series="trendSeries" />
      </section>
    </div>

    <header class="de-section-head">
      <h2>Fokus operasional</h2>
      <span>Kontrak, penyedia, dan daftar tindak lanjut</span>
    </header>
    <div class="de-data-grid">
      <section class="de-card">
        <header><div><h2>Kontrak terbaru</h2><p>Lima kontrak terakhir pada filter</p></div></header>
        <ul v-if="s.kontrak_baru?.length" class="de-list">
          <li v-for="row in s.kontrak_baru" :key="row.contract_id">
            <button type="button" @click="openContract(row)">
              <span><strong>{{ row.contract_kode }}</strong>{{ row.paket_judul }}</span>
              <span><strong>{{ moneyShort(row.nilai) }}</strong>{{ formatDate(row.created_at, 'DM3Y') }}</span>
            </button>
          </li>
        </ul>
        <p v-else class="de-empty">Belum ada kontrak pada filter ini.</p>
      </section>
      <section class="de-card">
        <header><div><h2>Top penyedia</h2><p>Menurut akumulasi nilai kontrak</p></div></header>
        <ul v-if="s.top_vendor_nilai?.length" class="de-ranked-list">
          <li v-for="(row, index) in s.top_vendor_nilai" :key="row.vendor_id">
            <span class="de-rank">{{ index + 1 }}</span>
            <span><strong>{{ row.vendor_nama }}</strong><small>{{ formatNumber(row.jumlah_kontrak) }} kontrak</small></span>
            <strong>{{ moneyShort(row.nilai) }}</strong>
          </li>
        </ul>
        <p v-else class="de-empty">Belum ada data penyedia.</p>
      </section>
      <section class="de-card">
        <header><div><h2>Penetapan belum berkontrak</h2><p>Agregat menurut unit dan metode</p></div></header>
        <div class="de-two-lists">
          <div><h3>Unit</h3><p v-for="row in s.belum_unit ?? []" :key="row.label"><span>{{ row.label }}</span><strong>{{ formatNumber(row.jumlah) }}</strong></p></div>
          <div><h3>Metode</h3><p v-for="row in s.belum_metode ?? []" :key="row.label"><span>{{ row.label }}</span><strong>{{ formatNumber(row.jumlah) }}</strong></p></div>
        </div>
      </section>
      <section v-if="!s.kinerja_sembunyi" class="de-card">
        <header><div><h2>Kinerja penyedia</h2><p>Review final dengan skor tertinggi</p></div></header>
        <ul class="de-ranked-list">
          <li v-for="(row, index) in s.top_kinerja ?? []" :key="row.vendor_id">
            <span class="de-rank">{{ index + 1 }}</span>
            <span><strong>{{ row.vendor_nama }}</strong><small>{{ row.predikat }}</small></span>
            <strong>{{ formatNumber(row.skor, 1) }}</strong>
          </li>
        </ul>
      </section>
    </div>

    <section ref="activeSection" class="de-card de-table-card">
      <header class="de-card-head">
        <div><h2>Pengadaan aktif</h2><p>{{ formatNumber(s.aktif?.jumlah ?? 0) }} paket · {{ formatNumber(s.aktif?.tahap_7_hari ?? 0) }} tahap dalam 7 hari · progres rata-rata {{ percentText(s.aktif?.progress_rata) }}</p></div>
        <strong>{{ moneyShort(s.aktif?.nilai_hps) }}</strong>
      </header>
      <DataTable :value="activeRows" data-key="paket_id" lazy size="small" :loading="activeLoading" striped-rows @row-click="openPackage($event.data)">
        <Column field="paket_kode" header="Kode" />
        <Column field="paket_judul" header="Paket">
          <template #body="{ data }"><button type="button" class="de-table-link" @click.stop="openPackage(data)">{{ data.paket_judul }}</button></template>
        </Column>
        <Column field="metode_nama" header="Metode" />
        <Column field="tahap_nama" header="Tahap" />
        <Column field="paket_hps" header="HPS"><template #body="{ data }">{{ formatRupiah(data.paket_hps) }}</template></Column>
        <Column field="progress" header="Progres"><template #body="{ data }">{{ percentText(data.progress) }}</template></Column>
        <Column field="paket_status" header="Status"><template #body="{ data }"><Tag :value="data.paket_status" :severity="packageSeverity(data.paket_status)" /></template></Column>
        <template #empty><div class="de-empty">Tidak ada pengadaan aktif pada filter ini.</div></template>
        <template #footer>
          <AppPaginatorBar
            :first="(activePage.page - 1) * activePage.limit"
            :rows="activePage.limit"
            :total-records="activePage.total"
            :rows-per-page-options="[10, 20, 50]"
            record-label="paket"
            @page="emit('active-page', $event)"
          />
        </template>
      </DataTable>
    </section>

    <section ref="pendingSection" class="de-card de-table-card">
      <header><div><h2>Penetapan belum berkontrak</h2><p>Paket yang telah ditetapkan namun kontraknya belum final</p></div></header>
      <DataTable :value="pendingRows" data-key="paket_id" lazy size="small" :loading="pendingLoading" striped-rows @row-click="openPackage($event.data)">
        <Column field="paket_judul" header="Paket">
          <template #body="{ data }"><button type="button" class="de-table-link" @click.stop="openPackage(data)">{{ data.paket_judul }}</button></template>
        </Column>
        <Column field="organisasi_nama" header="Organisasi" />
        <Column field="metode_nama" header="Metode" />
        <Column field="vendor_nama" header="Penyedia" />
        <Column field="nilai" header="Nilai"><template #body="{ data }">{{ formatRupiah(data.nilai) }}</template></Column>
        <Column field="penetapan_pada" header="Ditetapkan"><template #body="{ data }">{{ formatDate(data.penetapan_pada, 'DM3Y') }}</template></Column>
        <template #empty><div class="de-empty">Tidak ada penetapan yang menunggu kontrak.</div></template>
        <template #footer>
          <AppPaginatorBar
            :first="(pendingPage.page - 1) * pendingPage.limit"
            :rows="pendingPage.limit"
            :total-records="pendingPage.total"
            :rows-per-page-options="[10, 20, 50]"
            record-label="penetapan"
            @page="emit('pending-page', $event)"
          />
        </template>
      </DataTable>
    </section>

    <header class="de-section-head">
      <h2>Agenda pengadaan</h2>
      <span>Jadwal tahap minggu ini</span>
    </header>
    <section class="de-card de-agenda">
      <div class="de-agenda-kpis">
        <div><span>Hari ini</span><strong>{{ formatNumber(s.agenda?.hari_ini ?? 0) }}</strong></div>
        <div><span>7 hari</span><strong>{{ formatNumber(s.agenda?.tujuh_hari ?? 0) }}</strong></div>
        <div><span>Mendatang</span><strong>{{ formatNumber(s.agenda?.mendatang ?? 0) }}</strong></div>
        <div><span>Selesai bulan ini</span><strong>{{ formatNumber(s.agenda?.selesai_bulan_ini ?? 0) }}</strong></div>
      </div>
      <DataTable :value="s.agenda?.minggu_ini ?? []" data-key="paket_id" size="small" striped-rows @row-click="openPackage($event.data)">
        <Column field="paket_tahap_mulai" header="Tanggal"><template #body="{ data }">{{ formatDate(data.paket_tahap_mulai, 'DM3Y') }}</template></Column>
        <Column field="paket_judul" header="Paket"><template #body="{ data }"><button type="button" class="de-table-link" @click.stop="openPackage(data)">{{ data.paket_judul }}</button></template></Column>
        <Column field="tahap_nama" header="Tahap" />
        <Column field="organisasi_nama" header="Organisasi" />
        <Column field="pic_nama" header="PIC" />
        <template #empty><div class="de-empty">Tidak ada agenda pada minggu ini.</div></template>
      </DataTable>
    </section>

    <AppModalDialog
      v-model:visible="filterOpen"
      dialog-class="de-filter-dialog"
      variant="primary"
      icon="pi pi-filter"
      title="Filter dashboard"
      subtitle="Saring ringkasan, chart, dan daftar tindak lanjut"
      size="form"
    >
      <div class="de-filter-grid">
        <div class="de-field">
          <label for="de-f-tahun">Tahun</label>
          <Select
            v-model="filterDraft.tahun"
            input-id="de-f-tahun"
            :options="options.tahun ?? []"
            placeholder="Pilih tahun"
            size="small"
          />
        </div>
        <div class="de-field">
          <label for="de-f-from">Dari tanggal</label>
          <DatePicker
            v-model="filterDraft.tgl_from"
            input-id="de-f-from"
            date-format="dd M yy"
            placeholder="Pilih tanggal"
            show-icon
            show-clear
            size="small"
          />
        </div>
        <div class="de-field">
          <label for="de-f-to">Sampai tanggal</label>
          <DatePicker
            v-model="filterDraft.tgl_to"
            input-id="de-f-to"
            date-format="dd M yy"
            placeholder="Pilih tanggal"
            show-icon
            show-clear
            size="small"
          />
        </div>
        <div class="de-field">
          <label for="de-f-org">Organisasi</label>
          <Select
            v-model="filterDraft.organisasi_id"
            input-id="de-f-org"
            :options="options.organisasi ?? []"
            option-label="organisasi_nama"
            option-value="organisasi_id"
            placeholder="Semua organisasi"
            show-clear
            filter
            size="small"
          />
        </div>
        <div class="de-field">
          <label for="de-f-metode">Metode</label>
          <Select
            v-model="filterDraft.metode_id"
            input-id="de-f-metode"
            :options="options.metode ?? []"
            option-label="metode_nama"
            option-value="metode_id"
            placeholder="Semua metode"
            show-clear
            size="small"
          />
        </div>
        <div class="de-field">
          <label for="de-f-jenis">Jenis pengadaan</label>
          <Select
            v-model="filterDraft.jenis_pengadaan_id"
            input-id="de-f-jenis"
            :options="options.jenis_pengadaan ?? []"
            option-label="jenis_pengadaan_nama"
            option-value="jenis_pengadaan_id"
            placeholder="Semua jenis"
            show-clear
            size="small"
          />
        </div>
        <div class="de-field">
          <label for="de-f-sumber">Sumber anggaran</label>
          <Select
            v-model="filterDraft.sumber_anggaran"
            input-id="de-f-sumber"
            :options="options.sumber_anggaran ?? []"
            placeholder="Semua sumber"
            show-clear
            size="small"
          />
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
