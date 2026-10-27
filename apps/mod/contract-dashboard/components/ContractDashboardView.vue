<script setup>
/**
 * Isi dashboard portofolio: kartu KPI, batang status, dan tautan ke kontrak.
 */
import { computed, reactive, ref, watch } from 'vue';
import VueApexCharts from 'vue3-apexcharts';
import Button from 'primevue/button';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import SelectButton from 'primevue/selectbutton';
import Tag from 'primevue/tag';
import { useContractView } from '@/composables/useContractView';
import { useModulesStore } from '@/stores/modules';

const props = defineProps({
  /** Payload ringkasan API. */
  summary: { type: Object, default: null },
  /** Filter aktif milik orkestrator. */
  filter: { type: Object, required: true },
  /** Sedang memuat ulang. */
  loading: { type: Boolean, default: false },
  /** Judul dari fw_modules.name. */
  moduleTitle: { type: String, default: '' },
  /** Grup menu untuk breadcrumb. */
  breadcrumbGroup: { type: String, default: '' },
  /** Label breadcrumb terakhir. */
  breadcrumbCurrent: { type: String, default: '' },
  /** Formatter angka. */
  formatNumber: { type: Function, required: true },
  /** Formatter rupiah penuh. */
  formatRupiah: { type: Function, required: true },
  /** Formatter rupiah ringkas (Juta / Milyar / Triliun). */
  formatRupiahCompact: { type: Function, required: true },
  /** Opsi live/demo. */
  sourceOptions: { type: Array, default: () => [] },
  /** Tampilkan switcher demo. */
  dummySelectable: { type: Boolean, default: false },
  /** Demo sedang aktif di klien. */
  isDummyActive: { type: Boolean, default: false },
  /** Sumber data terpilih. */
  dataSource: { type: String, default: 'live' },
});

const emit = defineEmits(['update:dataSource', 'refresh', 'apply-filter']);

/** Store tab untuk deep-link, bukan pemanggilan API modul lain. */
const modulesStore = useModulesStore();

/** ID modul layar ini, untuk jejak asal tab. */
const MODULE_ID = 'contract-dashboard';
/** Navigasi detail kontrak melalui shell, bukan request API lintas modul. */
const { openContractView } = useContractView(MODULE_ID);
/** Tahun berjalan; tahun default tidak dihitung sebagai filter aktif. */
const CURRENT_YEAR = new Date().getFullYear();
/** Dialog filter dashboard kontrak. */
const filterOpen = ref(false);
/** Draf filter agar pencarian hanya diterapkan saat diminta. */
const filterDraft = reactive({ ...props.filter });
/** True bila sumber demo dipilih atau respons bertanda is_dummy. */
const showDemoMode = computed(() => Boolean(props.isDummyActive || props.summary?.is_dummy));
/** Jumlah filter dialog yang membatasi ringkasan. */
const activeFilterCount = computed(() => {
  let count = 0;
  if (Number(props.filter.tahun) !== CURRENT_YEAR) count += 1;
  if (props.filter.status) count += 1;
  if (props.filter.pola) count += 1;
  if (String(props.filter.q ?? '').trim()) count += 1;
  return count;
});

/** Opsi status untuk daftar terbaru. */
const statusOptions = [
  { label: 'Semua status', value: '' },
  { label: 'Draf', value: 'draft' },
  { label: 'Aktif', value: 'active' },
  { label: 'Selesai', value: 'completed' },
  { label: 'Ditutup', value: 'closed' },
  { label: 'Kedaluwarsa', value: 'expired' },
];
/** Opsi pola memakai label baku kontrak. */
const patternOptions = [
  { label: 'Semua pola', value: '' },
  { label: 'Pola A — Handoff Legal', value: 'legal_handoff' },
  { label: 'Pola B — PO/Agreement/BAST', value: 'po_spk_agreement_bast' },
  { label: 'Pola C — SPK sederhana', value: 'simple_spk' },
];
/** Rentang tahun praktis di sekitar tahun berjalan. */
const yearOptions = Array.from({ length: 7 }, (_, index) => CURRENT_YEAR + 1 - index);

/** Label status header. */
const STATUS_LABEL = {
  draft: 'Draf',
  pending_approval: 'Menunggu',
  active: 'Aktif',
  completed: 'Selesai',
  closed: 'Ditutup',
  suspended: 'Ditangguhkan',
  terminated: 'Dihentikan',
  expired: 'Kedaluwarsa',
  cancelled: 'Dibatalkan',
};

/** KPI angka yang diklik membuka modul terkait. */
const cards = computed(() => {
  const k = props.summary?.kpis;
  if (!k) return [];
  const n = props.formatNumber;
  const rp = props.formatRupiahCompact;
  return [
    { key: 'active', label: 'Kontrak aktif', value: n(k.active), tone: 'info', icon: 'pi pi-briefcase', moduleId: 'contract', moduleName: 'Pelaksanaan Kontrak', moduleIcon: 'ti ti-file-check' },
    { key: 'late', label: 'Terlambat', value: n(k.late), tone: 'danger', icon: 'pi pi-clock', moduleId: 'contract', moduleName: 'Pelaksanaan Kontrak', moduleIcon: 'ti ti-file-check' },
    { key: 'due', label: 'Hampir jatuh tempo', value: n(k.due_soon), tone: 'warn', icon: 'pi pi-calendar', moduleId: 'contract', moduleName: 'Pelaksanaan Kontrak', moduleIcon: 'ti ti-file-check' },
    { key: 'done', label: 'Selesai', value: n(k.completed), tone: 'success', icon: 'pi pi-check-circle', moduleId: 'contract', moduleName: 'Pelaksanaan Kontrak', moduleIcon: 'ti ti-file-check' },
    { key: 'value', label: 'Nilai kontrak aktif', value: rp(k.active_value), tone: 'info', icon: 'pi pi-wallet', moduleId: 'contract', moduleName: 'Pelaksanaan Kontrak', moduleIcon: 'ti ti-file-check' },
    { key: 'out', label: 'Outstanding', value: rp(k.outstanding), tone: 'warn', icon: 'pi pi-money-bill', moduleId: 'contract-payment', moduleName: 'Termin & Pembayaran', moduleIcon: 'ti ti-wallet' },
    { key: 'bast', label: 'BAST menunggu', value: n((k.bast_pending_inspection || 0) + (k.bast_pending_approval || 0)), tone: 'warn', icon: 'pi pi-clipboard', moduleId: 'contract-bast', moduleName: 'Pemeriksaan & BAST', moduleIcon: 'ti ti-clipboard' },
    { key: 'claim', label: 'Klaim garansi terbuka', value: n(k.warranty_open), tone: 'danger', icon: 'pi pi-shield', moduleId: 'contract-warranty', moduleName: 'Garansi & Pemeliharaan', moduleIcon: 'ti ti-shield' },
  ];
});

/** Kartu enrichment portofolio tahunan. */
const portfolioCards = computed(() => {
  const p = props.summary?.portfolio;
  if (!p) return [];
  return [
    { key: 'total', label: 'Total dokumen', value: props.formatNumber(p.total_dokumen), icon: 'pi pi-file', tone: 'info' },
    { key: 'nilai', label: 'Total nilai', value: props.formatRupiahCompact(p.total_nilai), icon: 'pi pi-wallet', tone: 'info' },
    { key: 'draft', label: 'Draf', value: props.formatNumber(p.draft), icon: 'pi pi-pencil', tone: 'warn' },
    { key: 'aktif', label: 'Aktif', value: props.formatNumber(p.aktif), icon: 'pi pi-play-circle', tone: 'success' },
    { key: 'due', label: 'Akan berakhir', value: props.formatNumber(p.akan_berakhir), icon: 'pi pi-calendar-clock', tone: 'warn' },
    { key: 'selesai', label: 'Selesai', value: props.formatNumber(p.selesai), icon: 'pi pi-check-circle', tone: 'success' },
  ];
});

/** Irisan status untuk batang ringan. */
const statusBars = computed(() => {
  const rows = props.summary?.by_status ?? [];
  const max = rows.reduce((acc, row) => Math.max(acc, Number(row.count) || 0), 0) || 1;
  return rows.map((row) => ({
    status: row.status,
    label: STATUS_LABEL[row.status] || row.status,
    count: Number(row.count) || 0,
    width: `${Math.round(((Number(row.count) || 0) / max) * 100)}%`,
  }));
});

/** Persen tampilan; kosong bila belum ada angka. */
function formatPct(value) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  return `${props.formatNumber(value, 1)}%`;
}

/** Lebar batang progres, dijepit 0–100. */
function barWidth(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '0%';
  return `${Math.min(100, Math.max(0, n))}%`;
}

/** Warna token tema untuk ApexCharts dengan fallback aman. */
function chartColor(token, fallback) {
  return getComputedStyle(document.documentElement).getPropertyValue(token).trim() || fallback;
}

/** Opsi dasar chart tanpa toolbar dan dengan tema halaman. */
function baseChartOptions(extra = {}) {
  return {
    chart: { fontFamily: 'inherit', toolbar: { show: false }, background: 'transparent' },
    theme: { mode: document.documentElement.classList.contains('p-dark') ? 'dark' : 'light' },
    dataLabels: { enabled: false },
    legend: { position: 'bottom', fontSize: '12px' },
    grid: { borderColor: chartColor('--fw-border', '#e2e8f0'), strokeDashArray: 3 },
    noData: { text: 'Belum ada data pada filter ini.' },
    ...extra,
  };
}

/** Seri tren nilai kontrak dua belas bulan. */
const trendSeries = computed(() => [{
  name: 'Nilai kontrak',
  data: (props.summary?.tren_nilai ?? []).map((row) => Number(row.nilai) || 0),
}]);
/** Opsi area tren nilai dalam rupiah. */
const trendOptions = computed(() => baseChartOptions({
  colors: [chartColor('--p-primary-color', '#2563eb')],
  xaxis: { categories: (props.summary?.tren_nilai ?? []).map((row) => row.bulan) },
  yaxis: { labels: { formatter: (value) => props.formatRupiahCompact(value) } },
  tooltip: { y: { formatter: (value) => props.formatRupiah(value) } },
  stroke: { curve: 'smooth', width: 3 },
  fill: { opacity: 0.2 },
}));
/** Seri donut komposisi pola. */
const patternSeries = computed(() => (props.summary?.komposisi_pola ?? []).map((row) => Number(row.jumlah) || 0));
/** Opsi donut pola kontrak. */
const patternOptionsChart = computed(() => baseChartOptions({
  labels: (props.summary?.komposisi_pola ?? []).map((row) => row.label),
  colors: ['#2563eb', '#16a34a', '#d97706', '#64748b'],
  tooltip: { y: { formatter: (value) => `${props.formatNumber(value)} kontrak` } },
}));
/** Seri bucket jatuh tempo. */
const dueSeries = computed(() => [{
  name: 'Kontrak',
  data: (props.summary?.jatuh_tempo?.buckets ?? []).map((row) => Number(row.jumlah) || 0),
}]);
/** Opsi batang horizontal jatuh tempo. */
const dueOptions = computed(() => baseChartOptions({
  colors: [chartColor('--cdd-warn', '#d97706')],
  plotOptions: { bar: { horizontal: true, borderRadius: 4 } },
  xaxis: { categories: (props.summary?.jatuh_tempo?.buckets ?? []).map((row) => row.label), labels: { formatter: (value) => props.formatNumber(value) } },
  tooltip: { y: { formatter: (value) => `${props.formatNumber(value)} kontrak` } },
}));
/** Seri nilai lima penyedia aktif teratas. */
const vendorSeries = computed(() => [{
  name: 'Nilai kontrak aktif',
  data: (props.summary?.top_vendor_aktif ?? []).map((row) => Number(row.nilai) || 0),
}]);
/** Opsi batang horizontal penyedia aktif. */
const vendorOptions = computed(() => baseChartOptions({
  colors: [chartColor('--cdd-success', '#16a34a')],
  plotOptions: { bar: { horizontal: true, borderRadius: 4 } },
  xaxis: {
    categories: (props.summary?.top_vendor_aktif ?? []).map((row) => row.vendor_nama),
    labels: { formatter: (value) => props.formatRupiahCompact(value) },
  },
  tooltip: { y: { formatter: (value) => props.formatRupiah(value) } },
}));

/** Salin filter aktif ke dialog. */
function openFilterDialog() {
  Object.assign(filterDraft, {
    tahun: Number(props.filter.tahun) || CURRENT_YEAR,
    status: props.filter.status || '',
    pola: props.filter.pola || '',
    q: String(props.filter.q ?? ''),
  });
  filterOpen.value = true;
}

/** Terapkan draf filter ke orkestrator. */
function applyFilterDialog() {
  emit('apply-filter', {
    tahun: Number(filterDraft.tahun) || CURRENT_YEAR,
    status: filterDraft.status || '',
    pola: filterDraft.pola || '',
    q: String(filterDraft.q ?? '').trim(),
  });
  filterOpen.value = false;
}

/** Reset filter daftar dan pertahankan tahun berjalan. */
function resetFilter() {
  emit('apply-filter', { tahun: CURRENT_YEAR, status: '', pola: '', q: '' });
  filterOpen.value = false;
}

/** Tanggal ISO menjadi teks singkat Indonesia. */
function formatShortDate(value) {
  if (!value) return 'Tanggal belum ditentukan';
  const date = new Date(`${String(value).slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime()) ? 'Tanggal belum ditentukan' : new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
}

/** Buka modul lain sebagai tab. */
function openModule(moduleId, name, icon, extra) {
  modulesStore.openModule(
    { module_id: moduleId, name, icon },
    false,
    { from_module_id: MODULE_ID, ...(extra || {}) },
  );
}

/** Buka detail kontrak dari baris perhatian. */
function openContract(row) {
  openContractView(row);
}

watch(() => props.filter, (value) => Object.assign(filterDraft, value || {}), { deep: true });
</script>

<template>
  <div class="cdd-scroll">
    <nav v-if="breadcrumbCurrent" class="cdd-crumbs" aria-label="Breadcrumb">
      <i class="pi pi-home" aria-hidden="true" />
      <template v-if="breadcrumbGroup">
        <i class="pi pi-angle-right" aria-hidden="true" />
        <span>{{ breadcrumbGroup }}</span>
      </template>
      <span class="cdd-crumbs-sep">/</span>
      <strong>{{ breadcrumbCurrent }}</strong>
    </nav>

    <header class="cdd-head">
      <div class="min-w-0">
        <h1 class="cdd-title">{{ moduleTitle }}</h1>
      </div>
      <div class="cdd-head-actions">
        <span
          class="cdd-mode"
          :class="showDemoMode ? 'cdd-mode--demo' : 'cdd-mode--live'"
          role="status"
        >
          <span class="cdd-mode-lamp" aria-hidden="true" />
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
          <span v-if="activeFilterCount" class="cdd-filter-count">{{ activeFilterCount }}</span>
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

    <section class="cdd-portfolio-grid" aria-label="Portofolio tahun terpilih">
      <article v-for="card in portfolioCards" :key="card.key" class="cdd-kpi cdd-kpi-static" :class="`cdd-tone-${card.tone}`">
        <span class="cdd-kpi-icon" aria-hidden="true"><i :class="card.icon" /></span>
        <span class="cdd-kpi-label">{{ card.label }} {{ filter.tahun }}</span>
        <strong class="cdd-kpi-value">{{ card.value }}</strong>
      </article>
    </section>

    <section class="cdd-kpi-grid" aria-label="Ringkasan KPI">
      <button
        v-for="card in cards"
        :key="card.key"
        type="button"
        class="cdd-kpi"
        :class="`cdd-tone-${card.tone}`"
        @click="openModule(card.moduleId, card.moduleName, card.moduleIcon)"
      >
        <span class="cdd-kpi-icon" aria-hidden="true"><i :class="card.icon" /></span>
        <span class="cdd-kpi-label">{{ card.label }}</span>
        <strong class="cdd-kpi-value">{{ card.value }}</strong>
      </button>
    </section>

    <header class="cdd-section-head">
      <h2>Progres &amp; pembayaran</h2>
      <span>Realisasi dan termin</span>
    </header>
    <div class="cdd-split">
      <section class="cdd-card">
        <header><div><h2>Progres rencana vs realisasi</h2><p>Persen progres tidak dipakai sebagai pengganti persen pembayaran</p></div></header>
        <div class="cdd-meter">
          <div class="cdd-meter-row">
            <span>Rencana</span>
            <span>{{ formatPct(summary?.kpis?.progress_plan) }}</span>
          </div>
          <div class="cdd-track"><div class="cdd-fill cdd-fill-plan" :style="{ width: barWidth(summary?.kpis?.progress_plan) }" /></div>
          <div class="cdd-meter-row">
            <span>Realisasi</span>
            <span>{{ formatPct(summary?.kpis?.progress_actual) }}</span>
          </div>
          <div class="cdd-track"><div class="cdd-fill cdd-fill-actual" :style="{ width: barWidth(summary?.kpis?.progress_actual) }" /></div>
          <p class="cdd-gap">Selisih {{ formatPct(summary?.kpis?.progress_gap) }} · keterlambatan rata-rata {{ summary?.kpis?.late_days_avg == null ? '—' : formatNumber(summary.kpis.late_days_avg, 0) + ' hari' }}</p>
          <p class="cdd-meta">
            Milestone selesai {{ formatNumber(summary?.kpis?.milestones_done || 0) }},
            terlambat {{ formatNumber(summary?.kpis?.milestones_late || 0) }},
            menunggu verifikasi {{ formatNumber(summary?.kpis?.milestones_awaiting || 0) }}.
            Nilai addendum {{ formatRupiahCompact(summary?.kpis?.amendment_value || 0) }}.
          </p>
          <Button
            label="Buka progres"
            icon="pi pi-chart-line"
            size="small"
            outlined
            @click="openModule('contract-progress', 'Monitoring Progres', 'ti ti-chart-line')"
          />
        </div>
      </section>

      <section class="cdd-card">
        <header><div><h2>Pembayaran</h2><p>Tertagih hingga outstanding</p></div></header>
        <dl class="cdd-dl">
          <div><dt>Tertagih</dt><dd>{{ formatRupiahCompact(summary?.kpis?.billed || 0) }}</dd></div>
          <div><dt>Disetujui</dt><dd>{{ formatRupiahCompact(summary?.kpis?.approved || 0) }}</dd></div>
          <div><dt>Dibayar</dt><dd>{{ formatRupiahCompact(summary?.kpis?.paid || 0) }}</dd></div>
          <div><dt>Outstanding</dt><dd>{{ formatRupiahCompact(summary?.kpis?.outstanding || 0) }}</dd></div>
          <div><dt>Termin jatuh tempo</dt><dd>{{ formatNumber(summary?.kpis?.terms_due || 0) }}</dd></div>
          <div><dt>Invoice tertahan</dt><dd>{{ formatNumber(summary?.kpis?.invoices_held || 0) }}</dd></div>
        </dl>
        <Button
          label="Buka pembayaran"
          icon="pi pi-wallet"
          size="small"
          outlined
          @click="openModule('contract-payment', 'Termin & Pembayaran', 'ti ti-wallet')"
        />
      </section>
    </div>

    <header class="cdd-section-head">
      <h2>Status &amp; kinerja</h2>
      <span>Komposisi dan penilaian penyedia</span>
    </header>
    <div class="cdd-split">
      <section class="cdd-card">
        <header><div><h2>Status kontrak</h2><p>Jumlah dokumen menurut status</p></div></header>
        <ul v-if="statusBars.length" class="cdd-bars">
          <li v-for="bar in statusBars" :key="bar.status">
            <span>{{ bar.label }}</span>
            <span class="cdd-track"><span class="cdd-fill cdd-fill-status" :style="{ width: bar.width }" /></span>
            <strong>{{ formatNumber(bar.count) }}</strong>
          </li>
        </ul>
        <p v-else class="cdd-empty">Belum ada kontrak pada lingkup Anda.</p>
      </section>

      <section class="cdd-card">
        <header>
          <div>
            <h2>Nilai kinerja penyedia</h2>
            <p>
              Rata-rata final {{ formatPct(summary?.kpis?.vendor_average) }}
              dari {{ formatNumber(summary?.kpis?.vendor_finalized || 0) }} penilaian ·
              di bawah ambang {{ formatNumber(summary?.kpis?.vendor_below_passing || 0) }}
            </p>
          </div>
        </header>
        <ul v-if="summary?.vendor_scores?.length" class="cdd-scores">
          <li v-for="row in summary.vendor_scores" :key="row.vendor_nama">
            <span>{{ row.vendor_nama }}</span>
            <strong>{{ formatPct(row.average) }}</strong>
          </li>
        </ul>
        <p v-else class="cdd-empty">Belum ada penilaian final.</p>
        <Button
          label="Buka evaluasi"
          icon="pi pi-star"
          size="small"
          outlined
          @click="openModule('contract-vendor-eval', 'Evaluasi Kinerja Vendor', 'ti ti-star')"
        />
      </section>
    </div>

    <header class="cdd-section-head">
      <h2>Analisis &amp; tren</h2>
      <span>Nilai, pola, dan jatuh tempo</span>
    </header>
    <div class="cdd-chart-grid">
      <section class="cdd-card cdd-chart-card cdd-chart-half">
        <header><div><h2>Tren nilai kontrak {{ filter.tahun }}</h2><p>Akumulasi nilai menurut bulan</p></div></header>
        <VueApexCharts type="area" height="280" :options="trendOptions" :series="trendSeries" />
      </section>
      <section class="cdd-card cdd-chart-card cdd-chart-half">
        <header><div><h2>Komposisi pola kontrak</h2><p>Porsi dokumen menurut pola</p></div></header>
        <VueApexCharts type="donut" height="280" :options="patternOptionsChart" :series="patternSeries" />
      </section>
      <section class="cdd-card cdd-chart-card cdd-chart-half">
        <header><div><h2>Jatuh tempo 90 hari</h2><p>Bucket sisa masa berlaku</p></div></header>
        <VueApexCharts type="bar" height="280" :options="dueOptions" :series="dueSeries" />
      </section>
      <section class="cdd-card cdd-chart-card cdd-chart-half">
        <header><div><h2>Penyedia aktif berdasarkan nilai</h2><p>Lima penyedia dengan nilai terbesar</p></div></header>
        <VueApexCharts type="bar" height="280" :options="vendorOptions" :series="vendorSeries" />
      </section>
    </div>

    <header class="cdd-section-head">
      <h2>Daftar tindak lanjut</h2>
      <span>Jatuh tempo, terbaru, dan perhatian</span>
    </header>
    <div class="cdd-split">
      <section class="cdd-card">
        <header><div><h2>Jatuh tempo terdekat</h2><p>Kontrak aktif dalam 90 hari</p></div></header>
        <ul v-if="summary?.jatuh_tempo?.terdekat?.length" class="cdd-contract-list">
          <li v-for="row in summary.jatuh_tempo.terdekat" :key="row.contract_id">
            <button type="button" @click="openContract(row)">
              <strong>{{ row.contract_nomor }}</strong>
              <span>{{ row.contract_title }}</span>
            </button>
            <span class="cdd-list-meta">{{ formatShortDate(row.contract_selesai) }} · {{ formatNumber(row.sisa_hari) }} hari</span>
          </li>
        </ul>
        <p v-else class="cdd-empty">Tidak ada kontrak aktif yang jatuh tempo dalam 90 hari.</p>
      </section>
      <section class="cdd-card">
        <header><div><h2>Kontrak terbaru</h2><p>Menurut filter daftar terbaru</p></div></header>
        <ul v-if="summary?.kontrak_terbaru?.rows?.length" class="cdd-contract-list">
          <li v-for="row in summary.kontrak_terbaru.rows" :key="row.contract_id">
            <button type="button" @click="openContract(row)">
              <strong>{{ row.contract_nomor }}</strong>
              <span>{{ row.contract_title }}</span>
            </button>
            <span class="cdd-list-meta">{{ row.vendor_nama || 'Penyedia belum ditentukan' }} · {{ row.pola_label }}</span>
          </li>
        </ul>
        <p v-else class="cdd-empty">Belum ada kontrak terbaru sesuai filter.</p>
      </section>
    </div>

    <section class="cdd-card">
      <header><div><h2>Perlu perhatian</h2><p>Draf dan kontrak aktif yang memerlukan tindak lanjut</p></div></header>
      <ul v-if="(summary?.perlu_perhatian?.length || summary?.attention?.length)" class="cdd-attention">
        <li v-for="row in (summary?.perlu_perhatian?.length ? summary.perlu_perhatian : summary.attention)" :key="row.contract_id">
          <button type="button" class="cdd-attention-main" @click="openContract(row)">
            <strong>{{ row.contract_nomor }}</strong>
            <span>{{ row.contract_title }}</span>
            <span class="cdd-muted">{{ row.vendor_nama }}</span>
          </button>
          <Tag :severity="row.alasan === 'Terlambat' ? 'danger' : 'warn'" :value="row.alasan" />
        </li>
      </ul>
      <p v-else class="cdd-empty">Tidak ada draf atau kontrak aktif yang memerlukan perhatian.</p>
    </section>

    <AppModalDialog
      v-model:visible="filterOpen"
      dialog-class="cdd-filter-dialog"
      variant="primary"
      icon="pi pi-filter"
      title="Filter dashboard kontrak"
      subtitle="Saring portofolio, chart, dan daftar terbaru"
      size="form"
    >
      <div class="cdd-filter-grid">
        <div class="cdd-field">
          <label for="cdd-year">Tahun</label>
          <Select id="cdd-year" v-model="filterDraft.tahun" :options="yearOptions" size="small" />
        </div>
        <div class="cdd-field">
          <label for="cdd-status">Status daftar terbaru</label>
          <Select id="cdd-status" v-model="filterDraft.status" :options="statusOptions" option-label="label" option-value="value" placeholder="Semua status" show-clear size="small" />
        </div>
        <div class="cdd-field">
          <label for="cdd-pattern">Pola daftar terbaru</label>
          <Select id="cdd-pattern" v-model="filterDraft.pola" :options="patternOptions" option-label="label" option-value="value" placeholder="Semua pola" show-clear size="small" />
        </div>
        <div class="cdd-field cdd-field--full">
          <label for="cdd-query">Cari kontrak terbaru</label>
          <InputText id="cdd-query" v-model="filterDraft.q" placeholder="Nomor, judul, atau penyedia" size="small" />
        </div>
      </div>
      <template #footer>
        <Button label="Reset" icon="pi pi-filter-slash" severity="secondary" text @click="resetFilter" />
        <Button label="Batal" severity="secondary" outlined @click="filterOpen = false" />
        <Button label="Terapkan" icon="pi pi-check" :loading="loading" @click="applyFilterDialog" />
      </template>
    </AppModalDialog>
  </div>
</template>
