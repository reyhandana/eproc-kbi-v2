<script setup>
/** Presentasi dashboard permintaan: filter, KPI, chart, insight, dan tabel. */
import { computed, reactive, watch } from 'vue';
import VueApexCharts from 'vue3-apexcharts';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import InputText from 'primevue/inputtext';
import Paginator from 'primevue/paginator';
import Select from 'primevue/select';
import Tag from 'primevue/tag';

/** Kontrak data dan callback dari orkestrator. */
const props = defineProps({
  dataSource: { type: String, default: 'live' },
  moduleTitle: { type: String, required: true },
  moduleSubtitle: { type: String, default: '' },
  options: { type: Object, required: true },
  filter: { type: Object, required: true },
  summary: { type: Object, default: null },
  rows: { type: Array, default: () => [] },
  page: { type: Object, required: true },
  appliedKeyword: { type: String, default: '' },
  loading: { type: Boolean, default: false },
  tableLoading: { type: Boolean, default: false },
  sourceOptions: { type: Array, default: () => [] },
  dummySelectable: { type: Boolean, default: false },
  isDummyActive: { type: Boolean, default: false },
  formatDate: { type: Function, required: true },
  formatNumber: { type: Function, required: true },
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

/** Filter lokal agar perubahan kontrol baru berlaku saat diterapkan. */
const draft = reactive({ ...props.filter });

/** Sinkronkan perubahan facet dari kartu kembali ke kontrol filter. */
watch(
  () => props.filter,
  (value) => Object.assign(draft, value || {}),
  { deep: true },
);

/** Model sumber live/demo yang meneruskan perubahan ke parent. */
const sourceModel = computed({
  get: () => props.dataSource,
  set: (value) => emit('update:dataSource', value),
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
const methodCards = computed(() => Array.isArray(props.summary?.metode_facet) ? props.summary.metode_facet : []);

/** Mode tema ApexCharts mengikuti kelas root aplikasi. */
function chartTheme() {
  return document.documentElement.classList.contains('p-dark') ? 'dark' : 'light';
}

/** Baca warna token tema dengan fallback agar chart selalu terlihat. */
function chartColor(token, fallback) {
  return getComputedStyle(document.documentElement).getPropertyValue(token).trim() || fallback;
}

/** Opsi umum ApexCharts tanpa toolbar. */
function baseChartOptions() {
  return {
    chart: { fontFamily: 'inherit', toolbar: { show: false }, background: 'transparent' },
    theme: { mode: chartTheme() },
    dataLabels: { enabled: false },
    grid: { borderColor: chartColor('--fw-border', '#e2e8f0'), strokeDashArray: 3 },
    tooltip: { theme: chartTheme() },
  };
}

/** Seri donut distribusi metode. */
const methodSeries = computed(() => props.summary?.donut_metode?.series ?? []);
/** Opsi donut metode. */
const methodOptions = computed(() => ({
  ...baseChartOptions(),
  labels: props.summary?.donut_metode?.labels ?? [],
  colors: ['#2563eb', '#16a34a', '#f59e0b', '#8b5cf6', '#0891b2', '#dc2626'],
  legend: { position: 'bottom' },
}));

/** Seri bar horizontal status. */
const statusSeries = computed(() => [{ name: 'Permintaan', data: props.summary?.bar_status?.series ?? [] }]);
/** Opsi bar status berlabel Indonesia. */
const statusOptions = computed(() => ({
  ...baseChartOptions(),
  colors: [chartColor('--p-primary-color', '#2563eb')],
  plotOptions: { bar: { horizontal: true, borderRadius: 4 } },
  xaxis: { categories: props.summary?.bar_status?.labels ?? [], title: { text: 'Jumlah permintaan' } },
}));

/** Seri garis tren dua belas bulan. */
const trendSeries = computed(() => [{ name: 'Permintaan', data: (props.summary?.tren_bulanan ?? []).map((item) => item.jumlah) }]);
/** Opsi garis tren tahunan. */
const trendOptions = computed(() => ({
  ...baseChartOptions(),
  colors: [chartColor('--p-primary-color', '#2563eb')],
  stroke: { curve: 'smooth', width: 3 },
  markers: { size: 4 },
  xaxis: { categories: (props.summary?.tren_bulanan ?? []).map((item) => item.label) },
  yaxis: { min: 0, forceNiceScale: true, title: { text: 'Jumlah permintaan' } },
}));

/** Seri bar organisasi maksimal dua belas unit. */
const organisationSeries = computed(() => [{ name: 'Permintaan', data: (props.summary?.organisasi ?? []).map((item) => item.jumlah) }]);
/** Opsi bar horizontal organisasi. */
const organisationOptions = computed(() => ({
  ...baseChartOptions(),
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
  const severity = { draft: 'secondary', dikirim: 'info', pending: 'info', dikembalikan: 'warn', ditolak: 'danger', disetujui: 'success' };
  return severity[String(status ?? '')] ?? 'secondary';
}

/** Terapkan seluruh filter lokal. */
function applyFilters() {
  emit('apply-filter', { ...draft });
}

/** Reset filter ke tahun aktif dan nilai kosong lain. */
function resetFilters() {
  Object.assign(draft, {
    tahun: props.filter.tahun,
    organisasi_id: null,
    metode_id: null,
    status: null,
    tgl_from: null,
    tgl_to: null,
    q: '',
  });
  emit('apply-filter', { ...draft });
}

/** Terapkan pencarian saat pengguna menekan Enter. */
function submitSearch() {
  applyFilters();
}
</script>

<template>
  <main class="dpm-page">
    <header class="dpm-header">
      <div class="dpm-heading">
        <div class="dpm-heading-icon"><i class="ti ti-file-description" aria-hidden="true" /></div>
        <div>
          <div class="dpm-title-row">
            <h1>{{ moduleTitle }}</h1>
            <Tag v-if="isDummyActive || summary?.is_dummy" value="Data demo" severity="warn" />
          </div>
          <p>{{ moduleSubtitle }}</p>
        </div>
      </div>
      <div class="dpm-header-actions">
        <Select
          v-if="dummySelectable"
          v-model="sourceModel"
          :options="sourceOptions"
          option-label="label"
          option-value="value"
          size="small"
          aria-label="Sumber data dashboard"
        />
        <Button icon="pi pi-refresh" label="Muat ulang" size="small" severity="secondary" outlined :loading="loading" @click="emit('refresh')" />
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
      <section class="dpm-filter-card" aria-label="Filter dashboard">
        <div class="dpm-filter-grid">
          <label>
            <span>Tahun</span>
            <Select v-model="draft.tahun" :options="options.tahun_options" size="small" placeholder="Semua tahun" />
          </label>
          <label>
            <span>Organisasi</span>
            <Select v-model="draft.organisasi_id" :options="options.organisasi" option-label="organisasi_nama" option-value="organisasi_id" size="small" show-clear placeholder="Semua organisasi" />
          </label>
          <label>
            <span>Metode</span>
            <Select v-model="draft.metode_id" :options="options.metode" option-label="metode_nama" option-value="metode_id" size="small" show-clear placeholder="Semua metode" />
          </label>
          <label>
            <span>Status</span>
            <Select
              v-model="draft.status"
              :options="[
                { label: 'Draft', value: 'draft' },
                { label: 'Perlu review', value: 'perlu_review' },
                { label: 'Koreksi', value: 'koreksi' },
                { label: 'Ditolak', value: 'ditolak' },
                { label: 'Disetujui', value: 'disetujui' },
              ]"
              option-label="label"
              option-value="value"
              size="small"
              show-clear
              placeholder="Semua status"
            />
          </label>
          <label>
            <span>Dari tanggal</span>
            <InputText v-model="draft.tgl_from" type="date" size="small" />
          </label>
          <label>
            <span>Sampai tanggal</span>
            <InputText v-model="draft.tgl_to" type="date" size="small" />
          </label>
          <label class="dpm-search">
            <span>Cari permintaan</span>
            <div class="dpm-search-box">
              <i class="pi pi-search" aria-hidden="true" />
              <InputText v-model="draft.q" size="small" placeholder="Nomor, judul, organisasi…" @keyup.enter="submitSearch" />
            </div>
          </label>
          <div class="dpm-filter-actions">
            <Button label="Reset" icon="pi pi-filter-slash" size="small" severity="secondary" text @click="resetFilters" />
            <Button label="Terapkan" icon="pi pi-filter" size="small" @click="applyFilters" />
          </div>
        </div>
      </section>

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

      <section class="dpm-method-section">
        <div class="dpm-section-head">
          <div><h2>Metode Pengadaan</h2><p>Klik kartu untuk memfilter seluruh dashboard.</p></div>
        </div>
        <div class="dpm-method-grid">
          <button
            v-for="method in methodCards"
            :key="method.metode_id || 'all'"
            type="button"
            class="dpm-method-card"
            :class="{ 'is-active': (filter.metode_id || '') === method.metode_id }"
            @click="emit('select-method', method.metode_id)"
          >
            <span>{{ method.nama }}</span><strong>{{ formatNumber(method.jumlah) }}</strong>
          </button>
        </div>
      </section>

      <section class="dpm-highlight-grid" aria-label="Sorotan dashboard">
        <article><i class="pi pi-sitemap" aria-hidden="true" /><span>Metode terbanyak<small>{{ summary?.highlight?.metode_teratas || 'Belum ada' }}</small></span></article>
        <article><i class="pi pi-chart-bar" aria-hidden="true" /><span>Status terbanyak<small>{{ statusLabel(summary?.highlight?.status_teratas) }}</small></span></article>
        <article><i class="pi pi-exclamation-circle" aria-hidden="true" /><span>Perlu tindak lanjut<small>{{ formatNumber(summary?.highlight?.perlu_tindak_lanjut || 0) }} permintaan</small></span></article>
        <article><i class="pi pi-money-bill" aria-hidden="true" /><span>Total HPS<small>{{ formatRupiah(summary?.highlight?.total_hps || 0) }}</small></span></article>
      </section>

      <section class="dpm-chart-grid">
        <article class="dpm-card"><header><h2>Distribusi Metode</h2><p>Komposisi permintaan menurut metode.</p></header><VueApexCharts type="donut" height="280" :options="methodOptions" :series="methodSeries" /></article>
        <article class="dpm-card"><header><h2>Status Permintaan</h2><p>Jumlah dokumen pada status aktif.</p></header><VueApexCharts type="bar" height="280" :options="statusOptions" :series="statusSeries" /></article>
        <article class="dpm-card"><header><h2>Tren Bulanan</h2><p>Jumlah permintaan baru sepanjang tahun.</p></header><VueApexCharts type="line" height="280" :options="trendOptions" :series="trendSeries" /></article>
        <article class="dpm-card"><header><h2>Permintaan per Organisasi</h2><p>Maksimal dua belas organisasi teratas.</p></header><VueApexCharts type="bar" height="280" :options="organisationOptions" :series="organisationSeries" /></article>
      </section>

      <section class="dpm-card dpm-insight">
        <header><h2><i class="pi pi-lightbulb" aria-hidden="true" /> Insight</h2><p>Ringkasan otomatis dari agregat pada filter aktif.</p></header>
        <ol><li v-for="(item, index) in (summary?.insight ?? [])" :key="index">{{ item }}</li></ol>
      </section>

      <section class="dpm-card dpm-table-card">
        <header class="dpm-table-head">
          <div><h2>Monitoring Permintaan</h2><p>{{ formatNumber(page.total) }} dokumen ditemukan.</p></div>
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
            <template #empty><div class="dpm-table-empty"><i class="pi pi-inbox" aria-hidden="true" /><span>Belum ada permintaan pada filter ini.</span></div></template>
            <Column header="Permintaan">
              <template #body="{ data }">
                <button type="button" class="dpm-title-link" @click="emit('open-request', data)">
                  <AppHighlightText :text="data.request_judul || 'Tanpa judul'" :keyword="appliedKeyword" />
                </button>
                <small><AppHighlightText :text="data.request_nomor || 'Tanpa nomor'" :keyword="appliedKeyword" /></small>
              </template>
            </Column>
            <Column field="organisasi_nama" header="Organisasi" sortable sort-field="organisasi_nama">
              <template #body="{ data }"><AppHighlightText :text="data.organisasi_nama || '—'" :keyword="appliedKeyword" /></template>
            </Column>
            <Column field="metode_nama" header="Metode" sortable sort-field="metode_nama">
              <template #body="{ data }"><AppHighlightText :text="data.metode_nama || '—'" :keyword="appliedKeyword" /></template>
            </Column>
            <Column field="created_at" header="Dibuat" sortable sort-field="created_at">
              <template #body="{ data }">{{ formatDate(data.created_at, 'DM3Y') }}</template>
            </Column>
            <Column field="request_hps" header="Nilai" sortable sort-field="request_hps">
              <template #body="{ data }"><strong>{{ formatRupiah(data.request_hps || 0) }}</strong></template>
            </Column>
            <Column field="request_status" header="Status">
              <template #body="{ data }"><Tag :value="statusLabel(data.request_status)" :severity="statusSeverity(data.request_status)" /></template>
            </Column>
            <Column header="Aksi" :exportable="false">
              <template #body="{ data }"><Button icon="pi pi-eye" size="small" text rounded aria-label="Lihat detail permintaan" @click="emit('open-request', data)" /></template>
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
  </main>
</template>
