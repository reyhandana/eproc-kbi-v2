<script setup>
/**
 * Tampilan dashboard permintaan: filter dialog, KPI, facet, ApexCharts, insight, dan tabel.
 */
import { computed, reactive, ref, watch } from 'vue';
import VueApexCharts from 'vue3-apexcharts';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import DatePicker from 'primevue/datepicker';
import InputText from 'primevue/inputtext';
import Paginator from 'primevue/paginator';
import Select from 'primevue/select';
import SelectButton from 'primevue/selectbutton';
import Tag from 'primevue/tag';

/** Kontrak data dan callback dari orkestrator. */
const props = defineProps({
  /** Judul dari fw_modules.name. */
  moduleTitle: { type: String, default: '' },
  /** Grup menu untuk breadcrumb. */
  breadcrumbGroup: { type: String, default: '' },
  /** Label breadcrumb terakhir. */
  breadcrumbCurrent: { type: String, default: '' },
  /** Opsi filter dari action data.list. */
  options: { type: Object, required: true },
  /** Filter aktif milik orkestrator. */
  filter: { type: Object, required: true },
  /** Payload stats_summary. */
  summary: { type: Object, default: null },
  /** Baris monitoring permintaan. */
  rows: { type: Array, default: () => [] },
  /** Meta halaman monitoring. */
  page: { type: Object, required: true },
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
  /** Formatter tanggal global. */
  formatDate: { type: Function, required: true },
  /** Formatter angka global. */
  formatNumber: { type: Function, required: true },
  /** Formatter rupiah global. */
  formatRupiah: { type: Function, required: true },
});

/** Event aksi ke orkestrator. */
const emit = defineEmits([
  'update:dataSource',
  'apply-filter',
  'select-status',
  'select-method',
  'refresh',
  'page',
  'sort',
  'open-request',
]);

/** Tahun berjalan; tahun default tidak dihitung sebagai filter aktif. */
const CURRENT_YEAR = new Date().getFullYear();

/** Opsi status filter dialog. */
const STATUS_OPTIONS = [
  { label: 'Draft', value: 'draft' },
  { label: 'Perlu review', value: 'perlu_review' },
  { label: 'Koreksi', value: 'koreksi' },
  { label: 'Ditolak', value: 'ditolak' },
  { label: 'Disetujui', value: 'disetujui' },
];

/** Ubah yyyy-mm-dd menjadi Date lokal. */
function toDate(value) {
  return value ? new Date(`${value}T00:00:00`) : null;
}

/** Ubah Date menjadi yyyy-mm-dd tanpa pergeseran zona waktu. */
function dateParam(value) {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) return null;
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Salin filter orkestrator ke objek draf dialog. */
function cloneFilter(value = {}) {
  return {
    tahun: Number(value.tahun) || CURRENT_YEAR,
    organisasi_id: value.organisasi_id ?? null,
    metode_id: value.metode_id ?? null,
    status: value.status ?? null,
    q: String(value.q ?? ''),
    tgl_from: toDate(value.tgl_from),
    tgl_to: toDate(value.tgl_to),
  };
}

/** Dialog filter permintaan. */
const filterOpen = ref(false);
/** Salinan filter di dialog; baru dipakai setelah Terapkan. */
const filterDraft = reactive(cloneFilter(props.filter));
/** True bila sumber demo dipilih atau respons bertanda is_dummy. */
const showDemoMode = computed(() => Boolean(props.isDummyActive || props.summary?.is_dummy));
/** Jumlah filter dialog yang membatasi ringkasan (tahun berjalan tidak dihitung). */
const activeFilterCount = computed(() => {
  let count = 0;
  if (Number(props.filter.tahun) !== CURRENT_YEAR) count += 1;
  if (props.filter.organisasi_id) count += 1;
  if (props.filter.metode_id) count += 1;
  if (props.filter.status) count += 1;
  if (props.filter.tgl_from) count += 1;
  if (props.filter.tgl_to) count += 1;
  if (String(props.filter.q ?? '').trim()) count += 1;
  return count;
});

/** Empty state wajib untuk unit pemohon tanpa organisasi. */
const scopeEmpty = computed(() => Boolean(props.summary?.scope?.empty || props.options?.scope?.empty));
/** Pesan scope kosong dari server. */
const scopeMessage = computed(() => props.summary?.scope?.message || props.options?.scope?.message || 'Organisasi Anda belum tersedia.');

/** Pilihan status kartu yang stabil. */
const statusCards = computed(() => {
  const card = props.summary?.kartu ?? {};
  return [
    { key: 'draft', label: 'Draft', value: Number(card.draft ?? 0), icon: 'pi pi-file', tone: 'neutral' },
    { key: 'perlu_review', label: 'Perlu review', value: Number(card.perlu_review ?? 0), icon: 'pi pi-clock', tone: 'info' },
    { key: 'koreksi', label: 'Koreksi', value: Number(card.koreksi ?? 0), icon: 'pi pi-replay', tone: 'warn' },
    { key: 'ditolak', label: 'Ditolak', value: Number(card.ditolak ?? 0), icon: 'pi pi-times-circle', tone: 'danger' },
    { key: 'disetujui', label: 'Disetujui', value: Number(card.disetujui ?? 0), icon: 'pi pi-check-circle', tone: 'success' },
  ];
});

/** Kartu metode dari facet yang mengabaikan filter metode sendiri. */
const methodCards = computed(() => (Array.isArray(props.summary?.metode_facet) ? props.summary.metode_facet : []));

/** Mode tema ApexCharts mengikuti kelas root aplikasi. */
const chartTheme = computed(() =>
  document.documentElement.classList.contains('p-dark') ? 'dark' : 'light',
);

/** Baca warna token tema dengan fallback agar chart selalu terlihat. */
function chartColor(token, fallback) {
  return getComputedStyle(document.documentElement).getPropertyValue(token).trim() || fallback;
}

/** Opsi umum ApexCharts tanpa toolbar. */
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
    tooltip: { theme: chartTheme.value },
    noData: { text: 'Belum ada data pada filter ini.' },
    ...extra,
  };
}

/** Seri donut distribusi metode. */
const methodSeries = computed(() => props.summary?.donut_metode?.series ?? []);
/** Opsi donut metode. */
const methodOptions = computed(() => baseChartOptions({
  labels: props.summary?.donut_metode?.labels ?? [],
  colors: ['#2563eb', '#16a34a', '#f59e0b', '#8b5cf6', '#0891b2', '#dc2626'],
}));

/** Seri bar horizontal status. */
const statusSeries = computed(() => [{ name: 'Permintaan', data: props.summary?.bar_status?.series ?? [] }]);
/** Opsi bar status berlabel Indonesia. */
const statusOptions = computed(() => baseChartOptions({
  colors: [chartColor('--p-primary-color', '#2563eb')],
  plotOptions: { bar: { horizontal: true, borderRadius: 4 } },
  xaxis: { categories: props.summary?.bar_status?.labels ?? [], title: { text: 'Jumlah permintaan' } },
}));

/** Seri garis tren dua belas bulan. */
const trendSeries = computed(() => [{ name: 'Permintaan', data: (props.summary?.tren_bulanan ?? []).map((item) => item.jumlah) }]);
/** Opsi garis tren tahunan. */
const trendOptions = computed(() => baseChartOptions({
  colors: [chartColor('--p-primary-color', '#2563eb')],
  stroke: { curve: 'smooth', width: 3 },
  markers: { size: 4 },
  xaxis: { categories: (props.summary?.tren_bulanan ?? []).map((item) => item.label) },
  yaxis: { min: 0, forceNiceScale: true, title: { text: 'Jumlah permintaan' } },
}));

/** Seri bar organisasi maksimal dua belas unit. */
const organisationSeries = computed(() => [{ name: 'Permintaan', data: (props.summary?.organisasi ?? []).map((item) => item.jumlah) }]);
/** Opsi bar horizontal organisasi. */
const organisationOptions = computed(() => baseChartOptions({
  colors: ['#16a34a'],
  plotOptions: { bar: { horizontal: true, borderRadius: 4 } },
  xaxis: { categories: (props.summary?.organisasi ?? []).map((item) => item.organisasi_nama), title: { text: 'Jumlah permintaan' } },
}));

/** Ubah status internal menjadi label tabel. */
function statusLabel(status) {
  const labels = {
    draft: 'Draft',
    dikirim: 'Dikirim',
    pending: 'Perlu review',
    dikembalikan: 'Koreksi',
    ditolak: 'Ditolak',
    disetujui: 'Disetujui',
  };
  return labels[String(status ?? '')] ?? String(status ?? '—');
}

/** Ubah status menjadi severity PrimeVue. */
function statusSeverity(status) {
  const severity = {
    draft: 'secondary',
    dikirim: 'info',
    pending: 'info',
    dikembalikan: 'warn',
    ditolak: 'danger',
    disetujui: 'success',
  };
  return severity[String(status ?? '')] ?? 'secondary';
}

/** Salin filter aktif ke dialog. */
function openFilterDialog() {
  Object.assign(filterDraft, cloneFilter(props.filter));
  filterOpen.value = true;
}

/** Terapkan isian dialog ke orkestrator. */
function applyFilterDialog() {
  emit('apply-filter', {
    tahun: Number(filterDraft.tahun) || CURRENT_YEAR,
    organisasi_id: filterDraft.organisasi_id || null,
    metode_id: filterDraft.metode_id || null,
    status: filterDraft.status || null,
    q: String(filterDraft.q ?? '').trim(),
    tgl_from: dateParam(filterDraft.tgl_from),
    tgl_to: dateParam(filterDraft.tgl_to),
  });
  filterOpen.value = false;
}

/** Reset seluruh filter ke tahun berjalan. */
function resetFilters() {
  emit('apply-filter', {
    tahun: CURRENT_YEAR,
    organisasi_id: null,
    metode_id: null,
    status: null,
    tgl_from: null,
    tgl_to: null,
    q: '',
  });
  filterOpen.value = false;
}

watch(
  () => props.filter,
  (value) => {
    Object.assign(filterDraft, cloneFilter(value || {}));
  },
  { deep: true },
);
</script>

<template>
  <div class="dpm-scroll">
    <nav v-if="breadcrumbCurrent" class="dpm-crumbs" aria-label="Breadcrumb">
      <i class="pi pi-home" aria-hidden="true" />
      <template v-if="breadcrumbGroup">
        <i class="pi pi-angle-right" aria-hidden="true" />
        <span>{{ breadcrumbGroup }}</span>
      </template>
      <span class="dpm-crumbs-sep">/</span>
      <strong>{{ breadcrumbCurrent }}</strong>
    </nav>

    <header class="dpm-head">
      <div class="min-w-0">
        <h1 class="dpm-title">{{ moduleTitle }}</h1>
      </div>
      <div class="dpm-head-actions">
        <span
          class="dpm-mode"
          :class="showDemoMode ? 'dpm-mode--demo' : 'dpm-mode--live'"
          role="status"
        >
          <span class="dpm-mode-lamp" aria-hidden="true" />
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
          <span v-if="activeFilterCount" class="dpm-filter-count">{{ activeFilterCount }}</span>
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

    <section v-if="scopeEmpty" class="dpm-scope-empty">
      <i class="pi pi-building" aria-hidden="true" />
      <div>
        <h2>Organisasi belum tersedia</h2>
        <p>{{ scopeMessage }}</p>
      </div>
    </section>

    <template v-else>
      <section class="dpm-status-grid" aria-label="Ringkasan status">
        <button
          v-for="card in statusCards"
          :key="card.key"
          type="button"
          class="dpm-kpi"
          :class="[`dpm-tone-${card.tone}`, { 'is-active': filter.status === card.key }]"
          @click="emit('select-status', card.key)"
        >
          <span class="dpm-kpi-icon"><i :class="card.icon" aria-hidden="true" /></span>
          <span><small>{{ card.label }}</small><strong>{{ formatNumber(card.value) }}</strong></span>
        </button>
        <article class="dpm-kpi dpm-tone-value">
          <span class="dpm-kpi-icon"><i class="pi pi-wallet" aria-hidden="true" /></span>
          <span><small>Total nilai</small><strong>{{ formatRupiah(summary?.kartu?.total_nilai || 0) }}</strong></span>
        </article>
      </section>

      <header class="dpm-section-head">
        <h2>Metode Pengadaan</h2>
        <span>Klik kartu untuk memfilter seluruh dashboard</span>
      </header>
      <section class="dpm-method-grid" aria-label="Permintaan menurut metode">
        <button
          v-for="method in methodCards"
          :key="method.metode_id || 'all'"
          type="button"
          class="dpm-method-card"
          :class="{ 'is-active': (filter.metode_id || '') === method.metode_id }"
          @click="emit('select-method', method.metode_id)"
        >
          <span>{{ method.nama }}</span>
          <strong>{{ formatNumber(method.jumlah) }}</strong>
        </button>
      </section>

      <header class="dpm-section-head">
        <h2>Sorotan &amp; analisis</h2>
        <span>Nilai, distribusi, dan tren</span>
      </header>
      <section class="dpm-highlight-grid" aria-label="Sorotan dashboard">
        <article>
          <i class="pi pi-sitemap" aria-hidden="true" />
          <span>Metode terbanyak<small>{{ summary?.highlight?.metode_teratas || 'Belum ada' }}</small></span>
        </article>
        <article>
          <i class="pi pi-chart-bar" aria-hidden="true" />
          <span>Status terbanyak<small>{{ statusLabel(summary?.highlight?.status_teratas) }}</small></span>
        </article>
        <article>
          <i class="pi pi-exclamation-circle" aria-hidden="true" />
          <span>Perlu tindak lanjut<small>{{ formatNumber(summary?.highlight?.perlu_tindak_lanjut || 0) }} permintaan</small></span>
        </article>
        <article>
          <i class="pi pi-money-bill" aria-hidden="true" />
          <span>Total HPS<small>{{ formatRupiah(summary?.highlight?.total_hps || 0) }}</small></span>
        </article>
      </section>

      <div class="dpm-chart-grid">
        <article class="dpm-card dpm-chart-half">
          <header><div><h2>Distribusi Metode</h2><p>Komposisi permintaan menurut metode</p></div></header>
          <VueApexCharts type="donut" height="280" :options="methodOptions" :series="methodSeries" />
        </article>
        <article class="dpm-card dpm-chart-half">
          <header><div><h2>Status Permintaan</h2><p>Jumlah dokumen pada status aktif</p></div></header>
          <VueApexCharts type="bar" height="280" :options="statusOptions" :series="statusSeries" />
        </article>
        <article class="dpm-card dpm-chart-half">
          <header><div><h2>Tren Bulanan</h2><p>Jumlah permintaan baru sepanjang tahun</p></div></header>
          <VueApexCharts type="line" height="280" :options="trendOptions" :series="trendSeries" />
        </article>
        <article class="dpm-card dpm-chart-half">
          <header><div><h2>Permintaan per Organisasi</h2><p>Maksimal dua belas organisasi teratas</p></div></header>
          <VueApexCharts type="bar" height="280" :options="organisationOptions" :series="organisationSeries" />
        </article>
      </div>

      <section v-if="summary?.insight?.length" class="dpm-card dpm-insight">
        <header><div><h2>Insight</h2><p>Ringkasan otomatis dari agregat pada filter aktif</p></div></header>
        <ol>
          <li v-for="(item, index) in summary.insight" :key="index">{{ item }}</li>
        </ol>
      </section>

      <header class="dpm-section-head">
        <h2>Monitoring permintaan</h2>
        <span>Daftar Purchase Request berhalaman</span>
      </header>
      <section class="dpm-card dpm-table-card">
        <header class="dpm-table-head">
          <div>
            <h2>Monitoring Permintaan</h2>
            <p>{{ formatNumber(page.total) }} dokumen ditemukan.</p>
          </div>
          <Tag v-if="appliedKeyword" :value="`Pencarian: ${appliedKeyword}`" severity="info" />
        </header>
        <div class="dpm-table-scroll">
          <DataTable
            :value="rows"
            :loading="tableLoading"
            lazy
            removable-sort
            :sort-field="page.sortField"
            :sort-order="page.sortOrder"
            data-key="request_id"
            @sort="emit('sort', $event)"
          >
            <template #empty>
              <div class="dpm-table-empty">
                <i class="pi pi-inbox" aria-hidden="true" />
                <span>Belum ada permintaan pada filter ini.</span>
              </div>
            </template>
            <Column header="Permintaan">
              <template #body="{ data }">
                <button type="button" class="dpm-title-link" @click="emit('open-request', data)">
                  <AppHighlightText :text="data.request_judul || 'Tanpa judul'" :keyword="appliedKeyword" />
                </button>
                <small>
                  <AppHighlightText :text="data.request_nomor || 'Tanpa nomor'" :keyword="appliedKeyword" />
                </small>
              </template>
            </Column>
            <Column field="organisasi_nama" header="Organisasi" sortable sort-field="organisasi_nama">
              <template #body="{ data }">
                <AppHighlightText :text="data.organisasi_nama || '—'" :keyword="appliedKeyword" />
              </template>
            </Column>
            <Column field="metode_nama" header="Metode" sortable sort-field="metode_nama">
              <template #body="{ data }">
                <AppHighlightText :text="data.metode_nama || '—'" :keyword="appliedKeyword" />
              </template>
            </Column>
            <Column field="created_at" header="Dibuat" sortable sort-field="created_at">
              <template #body="{ data }">{{ formatDate(data.created_at, 'DM3Y') }}</template>
            </Column>
            <Column field="request_hps" header="Nilai" sortable sort-field="request_hps">
              <template #body="{ data }"><strong>{{ formatRupiah(data.request_hps || 0) }}</strong></template>
            </Column>
            <Column field="request_status" header="Status">
              <template #body="{ data }">
                <Tag :value="statusLabel(data.request_status)" :severity="statusSeverity(data.request_status)" />
              </template>
            </Column>
            <Column header="Aksi" :exportable="false">
              <template #body="{ data }">
                <Button
                  icon="pi pi-eye"
                  size="small"
                  text
                  rounded
                  aria-label="Lihat detail permintaan"
                  @click="emit('open-request', data)"
                />
              </template>
            </Column>
          </DataTable>
        </div>
        <Paginator
          :first="(page.page - 1) * page.limit"
          :rows="page.limit"
          :total-records="page.total"
          :rows-per-page-options="[10, 25, 50, 100]"
          @page="emit('page', $event)"
        />
      </section>
    </template>

    <AppModalDialog
      v-model:visible="filterOpen"
      dialog-class="dpm-filter-dialog"
      variant="primary"
      icon="pi pi-filter"
      title="Filter permintaan"
      subtitle="Saring ringkasan, chart, dan daftar monitoring"
      size="form"
    >
      <div class="dpm-filter-grid">
        <div class="dpm-field">
          <label for="dpm-f-tahun">Tahun</label>
          <Select
            v-model="filterDraft.tahun"
            input-id="dpm-f-tahun"
            :options="options.tahun_options ?? []"
            placeholder="Pilih tahun"
            size="small"
          />
        </div>
        <div class="dpm-field">
          <label for="dpm-f-org">Organisasi</label>
          <Select
            v-model="filterDraft.organisasi_id"
            input-id="dpm-f-org"
            :options="options.organisasi ?? []"
            option-label="organisasi_nama"
            option-value="organisasi_id"
            placeholder="Semua organisasi"
            filter
            show-clear
            size="small"
          />
        </div>
        <div class="dpm-field">
          <label for="dpm-f-metode">Metode</label>
          <Select
            v-model="filterDraft.metode_id"
            input-id="dpm-f-metode"
            :options="options.metode ?? []"
            option-label="metode_nama"
            option-value="metode_id"
            placeholder="Semua metode"
            show-clear
            size="small"
          />
        </div>
        <div class="dpm-field">
          <label for="dpm-f-status">Status</label>
          <Select
            v-model="filterDraft.status"
            input-id="dpm-f-status"
            :options="STATUS_OPTIONS"
            option-label="label"
            option-value="value"
            placeholder="Semua status"
            show-clear
            size="small"
          />
        </div>
        <div class="dpm-field">
          <label for="dpm-f-from">Dari tanggal</label>
          <DatePicker
            v-model="filterDraft.tgl_from"
            input-id="dpm-f-from"
            date-format="dd M yy"
            placeholder="Pilih tanggal"
            show-icon
            show-clear
            size="small"
          />
        </div>
        <div class="dpm-field">
          <label for="dpm-f-to">Sampai tanggal</label>
          <DatePicker
            v-model="filterDraft.tgl_to"
            input-id="dpm-f-to"
            date-format="dd M yy"
            placeholder="Pilih tanggal"
            show-icon
            show-clear
            size="small"
          />
        </div>
        <div class="dpm-field dpm-search-field">
          <label for="dpm-f-q">Cari permintaan</label>
          <span class="dpm-search">
            <i class="pi pi-search" aria-hidden="true" />
            <InputText
              v-model="filterDraft.q"
              input-id="dpm-f-q"
              size="small"
              placeholder="Nomor, judul, organisasi…"
            />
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
