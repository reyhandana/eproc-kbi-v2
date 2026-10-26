<script setup>
/** Presentasi KPI, matriks, chart perbandingan, kualitas data, dan filter dialog. */
import { computed, reactive, ref, watch } from 'vue';
import VueApexCharts from 'vue3-apexcharts';
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import MultiSelect from 'primevue/multiselect';
import Select from 'primevue/select';
import SelectButton from 'primevue/selectbutton';
import Tag from 'primevue/tag';

/** Kontrak data dari orkestrator. */
const props = defineProps({
  dataSource: { type: String, default: 'live' },
  moduleTitle: { type: String, required: true },
  /** Grup menu untuk breadcrumb. */
  breadcrumbGroup: { type: String, default: '' },
  /** Label breadcrumb terakhir. */
  breadcrumbCurrent: { type: String, default: '' },
  moduleSubtitle: { type: String, default: '' },
  options: { type: Object, required: true },
  filter: { type: Object, required: true },
  summary: { type: Object, default: null },
  comparison: { type: Object, default: null },
  selectedItem: { type: Object, default: null },
  loading: { type: Boolean, default: false },
  compareLoading: { type: Boolean, default: false },
  sourceOptions: { type: Array, default: () => [] },
  dummySelectable: { type: Boolean, default: false },
  isDummyActive: { type: Boolean, default: false },
  formatNumber: { type: Function, required: true },
  formatRupiah: { type: Function, required: true },
});

/** Event aksi dashboard. */
const emit = defineEmits(['update:dataSource', 'apply-filter', 'refresh', 'compare', 'region']);

/** Tahun berjalan; tahun default tidak dihitung sebagai filter aktif. */
const CURRENT_YEAR = new Date().getFullYear();
/** Dialog filter dashboard harga. */
const filterOpen = ref(false);
/** Salinan filter di dialog; baru dipakai setelah Terapkan. */
const filterDraft = reactive({
  tahun: props.filter.tahun ?? CURRENT_YEAR,
  wilayah_list: [...(props.filter.wilayah_list ?? [])],
  jenis_pengadaan_id: props.filter.jenis_pengadaan_id ?? null,
  semua: Boolean(props.filter.semua),
});

watch(
  () => props.filter,
  (value) => {
    filterDraft.tahun = Number(value?.tahun) || CURRENT_YEAR;
    filterDraft.wilayah_list = [...(value?.wilayah_list ?? [])];
    filterDraft.jenis_pengadaan_id = value?.jenis_pengadaan_id ?? null;
    filterDraft.semua = Boolean(value?.semua);
  },
  { deep: true },
);

/** True bila sumber demo dipilih atau respons bertanda is_dummy. */
const showDemoMode = computed(() => Boolean(props.isDummyActive || props.summary?.is_dummy));
/** Jumlah filter dialog yang membatasi ringkasan (tahun berjalan tidak dihitung). */
const activeFilterCount = computed(() => {
  let count = 0;
  if (Number(props.filter.tahun) !== CURRENT_YEAR) count += 1;
  if (Array.isArray(props.filter.wilayah_list) && props.filter.wilayah_list.length) count += 1;
  if (props.filter.jenis_pengadaan_id) count += 1;
  if (props.filter.semua) count += 1;
  return count;
});

/** Kartu KPI utama. */
const kpiCards = computed(() => [
  { label: 'Kunci item', value: props.summary?.kpi?.item ?? 0, icon: 'pi pi-box' },
  { label: 'Wilayah berharga', value: props.summary?.kpi?.wilayah ?? 0, icon: 'pi pi-map-marker' },
  { label: 'Baris harga', value: props.summary?.kpi?.baris_harga ?? 0, icon: 'pi pi-list' },
  { label: 'Cakupan', value: props.summary?.kpi?.cakupan_persen == null ? '—' : `${props.summary.kpi.cakupan_persen}%`, icon: 'pi pi-chart-pie' },
]);

/** Mode tema chart mengikuti root aplikasi. */
function chartTheme() {
  return document.documentElement.classList.contains('p-dark') ? 'dark' : 'light';
}

/** Format angka tooltip sebagai rupiah Indonesia. */
function rupiah(value) {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(value || 0));
}

/** Seri rata-rata, minimum, maksimum, dan acuan seluruh wilayah. */
const compareSeries = computed(() => {
  const rows = props.comparison?.rows ?? [];
  const reference = Number(props.comparison?.rata_rata_semua ?? 0);
  return [
    { name: 'Rata-rata', type: 'column', data: rows.map((row) => Number(row.rata_rata ?? 0)) },
    { name: 'Minimum', type: 'column', data: rows.map((row) => Number(row.minimum ?? 0)) },
    { name: 'Maksimum', type: 'column', data: rows.map((row) => Number(row.maksimum ?? 0)) },
    { name: 'Rata-rata semua wilayah', type: 'line', data: rows.map(() => reference) },
  ];
});

/** Opsi ApexCharts lokal tanpa toolbar. */
const compareOptions = computed(() => ({
  chart: {
    fontFamily: 'inherit',
    toolbar: { show: false },
    background: 'transparent',
    events: {
      dataPointSelection: (_event, _chart, config) => {
        const row = props.comparison?.rows?.[config.dataPointIndex];
        if (row) emit('region', row);
      },
    },
  },
  theme: { mode: chartTheme() },
  colors: ['#2563eb', '#16a34a', '#f59e0b', '#7c3aed'],
  dataLabels: { enabled: false },
  stroke: { width: [0, 0, 0, 3], curve: 'smooth' },
  xaxis: { categories: (props.comparison?.rows ?? []).map((row) => row.wilayah) },
  yaxis: { labels: { formatter: (value) => rupiah(value) } },
  tooltip: { y: { formatter: (value) => rupiah(value) } },
  legend: { position: 'bottom' },
}));

/** Salin filter aktif ke dialog. */
function openFilterDialog() {
  filterDraft.tahun = Number(props.filter.tahun) || CURRENT_YEAR;
  filterDraft.wilayah_list = [...(props.filter.wilayah_list ?? [])];
  filterDraft.jenis_pengadaan_id = props.filter.jenis_pengadaan_id ?? null;
  filterDraft.semua = Boolean(props.filter.semua);
  filterOpen.value = true;
}

/** Terapkan isian dialog ke orkestrator. */
function applyFilterDialog() {
  emit('apply-filter', {
    tahun: Number(filterDraft.tahun) || CURRENT_YEAR,
    wilayah_list: [...(filterDraft.wilayah_list ?? [])],
    jenis_pengadaan_id: filterDraft.jenis_pengadaan_id || null,
    semua: Boolean(filterDraft.semua),
  });
  filterOpen.value = false;
}

/** Reset filter ke tahun berjalan tanpa wilayah/jenis/semua. */
function resetFilters() {
  emit('apply-filter', {
    tahun: CURRENT_YEAR,
    wilayah_list: [],
    jenis_pengadaan_id: null,
    semua: false,
  });
  filterOpen.value = false;
}
</script>

<template>
  <main class="dh-scroll">
    <nav v-if="breadcrumbCurrent" class="dh-crumbs" aria-label="Breadcrumb">
      <i class="pi pi-home" aria-hidden="true" />
      <template v-if="breadcrumbGroup">
        <i class="pi pi-angle-right" aria-hidden="true" />
        <span>{{ breadcrumbGroup }}</span>
      </template>
      <span class="dh-crumbs-sep">/</span>
      <strong>{{ breadcrumbCurrent }}</strong>
    </nav>

    <header class="dh-head">
      <div class="min-w-0">
        <h1 class="dh-title">{{ moduleTitle }}</h1>
      </div>
      <div class="dh-head-actions">
        <span
          class="dh-mode"
          :class="showDemoMode ? 'dh-mode--demo' : 'dh-mode--live'"
          role="status"
        >
          <span class="dh-mode-lamp" aria-hidden="true" />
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
          <span v-if="activeFilterCount" class="dh-filter-count">{{ activeFilterCount }}</span>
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

    <section class="dh-notice">
      <i class="pi pi-info-circle" aria-hidden="true" />
      <span>{{ moduleSubtitle || 'Analitik ini bukan katalog harga resmi dan bukan harga pasar. Spesifikasi, jumlah, dan masa berlaku perlu diperiksa.' }}</span>
    </section>

    <section v-if="summary?.available === false" class="dh-empty">
      <i class="pi pi-database" aria-hidden="true" />
      <h2>Data harga belum tersedia</h2>
      <p>Widget disembunyikan karena tabel atau kolom sumber belum lengkap.</p>
    </section>

    <template v-else>
      <section class="dh-kpi-grid" aria-label="Ringkasan cakupan harga">
        <article v-for="card in kpiCards" :key="card.label" class="dh-kpi">
          <span><i :class="card.icon" aria-hidden="true" /></span>
          <div>
            <small>{{ card.label }}</small>
            <strong>{{ typeof card.value === 'number' ? formatNumber(card.value) : card.value }}</strong>
          </div>
        </article>
      </section>

      <header class="dh-section-head">
        <h2>Matriks &amp; perbandingan</h2>
        <span>Harga positif lintas wilayah</span>
      </header>

      <section class="dh-card">
        <header>
          <div>
            <h2>Matriks Harga Item</h2>
            <p>Harga positif lintas wilayah pada filter aktif.</p>
          </div>
          <Tag :value="`${summary?.matrix?.length || 0} item`" severity="info" />
        </header>
        <div class="dh-table-scroll">
          <DataTable :value="summary?.matrix ?? []" data-key="item_key" size="small">
            <template #empty><div class="dh-table-empty">Belum ada harga positif pada filter ini.</div></template>
            <Column header="Item">
              <template #body="{ data }">
                <strong>{{ data.nama }}</strong>
                <small>{{ data.satuan || 'Satuan kosong' }}</small>
              </template>
            </Column>
            <Column header="Terendah">
              <template #body="{ data }">
                {{ formatRupiah(data.terendah) }}
                <small>{{ data.wilayah_terendah }}</small>
              </template>
            </Column>
            <Column header="Rata-rata">
              <template #body="{ data }"><strong>{{ formatRupiah(data.rata_rata) }}</strong></template>
            </Column>
            <Column header="Tertinggi">
              <template #body="{ data }">
                {{ formatRupiah(data.tertinggi) }}
                <small>{{ data.wilayah_tertinggi }}</small>
              </template>
            </Column>
            <Column header="Aksi">
              <template #body="{ data }">
                <Button label="Bandingkan" icon="pi pi-chart-bar" size="small" text @click="emit('compare', data)" />
              </template>
            </Column>
          </DataTable>
        </div>
      </section>

      <section v-if="selectedItem" class="dh-card">
        <header>
          <div>
            <h2>Perbandingan {{ selectedItem.nama }}</h2>
            <p>Klik batang wilayah untuk memuat detail penawaran.</p>
          </div>
          <Tag :value="selectedItem.satuan" severity="secondary" />
        </header>
        <div v-if="compareLoading" class="dh-panel-loading">Memuat perbandingan…</div>
        <div v-else-if="comparison?.rows?.length">
          <VueApexCharts type="line" height="280" :options="compareOptions" :series="compareSeries" />
          <div class="dh-compare-summary">
            <button v-for="row in comparison.rows" :key="row.wilayah" type="button" @click="emit('region', row)">
              <strong>{{ row.wilayah }}</strong>
              <span>{{ formatRupiah(row.rata_rata) }}</span>
              <small>{{ formatNumber(row.jumlah) }} observasi</small>
            </button>
          </div>
        </div>
        <div v-else class="dh-table-empty">Belum ada perbandingan wilayah untuk item ini.</div>
      </section>

      <header class="dh-section-head">
        <h2>Kualitas data</h2>
        <span>Masalah isian yang tidak masuk statistik harga</span>
      </header>

      <section class="dh-card dh-quality">
        <header>
          <div>
            <h2>Kualitas Data</h2>
            <p>Masalah tetap dihitung walaupun tidak masuk statistik harga.</p>
          </div>
        </header>
        <div class="dh-quality-kpi">
          <article><small>Harga kosong/nol</small><strong>{{ formatNumber(summary?.kualitas?.harga_kosong || 0) }}</strong></article>
          <article><small>Satuan kosong</small><strong>{{ formatNumber(summary?.kualitas?.satuan_kosong || 0) }}</strong></article>
          <article><small>Wilayah kosong</small><strong>{{ formatNumber(summary?.kualitas?.wilayah_kosong || 0) }}</strong></article>
          <article><small>Masalah ditampilkan</small><strong>{{ formatNumber(summary?.kualitas?.rows?.length || 0) }}</strong></article>
        </div>
        <div v-if="summary?.kualitas?.rows?.length" class="dh-table-scroll">
          <DataTable :value="summary.kualitas.rows" size="small">
            <Column field="nama" header="Item" />
            <Column field="paket" header="Paket" />
            <Column field="vendor" header="Penyedia" />
            <Column field="masalah" header="Masalah" />
          </DataTable>
        </div>
      </section>
    </template>

    <AppModalDialog
      v-model:visible="filterOpen"
      dialog-class="dh-filter-dialog"
      variant="primary"
      icon="pi pi-filter"
      title="Filter dashboard harga"
      subtitle="Saring matriks, perbandingan, dan kualitas data"
      size="form"
    >
      <div class="dh-filter-grid">
        <div class="dh-field">
          <label for="dh-f-tahun">Tahun kontrak</label>
          <Select
            v-model="filterDraft.tahun"
            input-id="dh-f-tahun"
            :options="options.tahun_options ?? []"
            placeholder="Pilih tahun"
            size="small"
          />
        </div>
        <div class="dh-field">
          <label for="dh-f-wilayah">Wilayah</label>
          <MultiSelect
            v-model="filterDraft.wilayah_list"
            input-id="dh-f-wilayah"
            :options="options.wilayah ?? []"
            filter
            placeholder="Semua wilayah"
            :max-selected-labels="2"
            size="small"
          />
        </div>
        <div class="dh-field">
          <label for="dh-f-jenis">Jenis pengadaan</label>
          <Select
            v-model="filterDraft.jenis_pengadaan_id"
            input-id="dh-f-jenis"
            :options="options.jenis_pengadaan ?? []"
            option-label="jenis_pengadaan_nama"
            option-value="jenis_pengadaan_id"
            placeholder="Semua jenis"
            show-clear
            size="small"
          />
        </div>
        <div class="dh-field dh-field--check">
          <label for="dh-f-semua">Cakupan item</label>
          <label class="dh-check" for="dh-f-semua">
            <Checkbox v-model="filterDraft.semua" binary input-id="dh-f-semua" />
            <span>Semua item (maks. 250)</span>
          </label>
        </div>
      </div>
      <template #footer>
        <Button label="Reset" icon="pi pi-filter-slash" severity="secondary" text @click="resetFilters" />
        <Button label="Batal" severity="secondary" outlined @click="filterOpen = false" />
        <Button label="Terapkan" icon="pi pi-check" @click="applyFilterDialog" />
      </template>
    </AppModalDialog>
  </main>
</template>
