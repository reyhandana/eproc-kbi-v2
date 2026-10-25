<script setup>
/** Presentasi filter, KPI, matriks, chart perbandingan, dan kualitas data. */
import { computed, reactive, watch } from 'vue';
import VueApexCharts from 'vue3-apexcharts';
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import MultiSelect from 'primevue/multiselect';
import Select from 'primevue/select';
import Tag from 'primevue/tag';

/** Kontrak data dari orkestrator. */
const props = defineProps({
  dataSource: { type: String, default: 'live' },
  moduleTitle: { type: String, required: true },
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

/** Filter lokal agar kontrol baru berlaku saat diterapkan. */
const draft = reactive({ ...props.filter });

watch(() => props.filter, (value) => Object.assign(draft, value || {}), { deep: true });

/** Model sumber live/demo. */
const sourceModel = computed({
  get: () => props.dataSource,
  set: (value) => emit('update:dataSource', value),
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
  chart: { fontFamily: 'inherit', toolbar: { show: false }, background: 'transparent', events: {
    dataPointSelection: (_event, _chart, config) => {
      const row = props.comparison?.rows?.[config.dataPointIndex];
      if (row) emit('region', row);
    },
  } },
  theme: { mode: chartTheme() },
  colors: ['#2563eb', '#16a34a', '#f59e0b', '#7c3aed'],
  dataLabels: { enabled: false },
  stroke: { width: [0, 0, 0, 3], curve: 'smooth' },
  xaxis: { categories: (props.comparison?.rows ?? []).map((row) => row.wilayah) },
  yaxis: { labels: { formatter: (value) => rupiah(value) } },
  tooltip: { y: { formatter: (value) => rupiah(value) } },
  legend: { position: 'bottom' },
}));

/** Terapkan filter lokal. */
function applyFilters() {
  emit('apply-filter', { ...draft });
}

/** Reset filter selain tahun aktif. */
function resetFilters() {
  Object.assign(draft, { tahun: props.filter.tahun, wilayah_list: [], jenis_pengadaan_id: null, semua: false });
  emit('apply-filter', { ...draft });
}
</script>

<template>
  <main class="dh-scroll">
    <header class="dh-header">
      <div class="dh-title-row">
        <span class="dh-title-icon"><i class="ti ti-currency-dollar" aria-hidden="true" /></span>
        <div><h1>{{ moduleTitle }}</h1><p>{{ moduleSubtitle }}</p></div>
        <Tag v-if="isDummyActive || summary?.is_dummy" value="Data demo" severity="warn" />
      </div>
      <div class="dh-header-actions">
        <Select v-if="dummySelectable" v-model="sourceModel" :options="sourceOptions" option-label="label" option-value="value" size="small" aria-label="Sumber data dashboard" />
        <Button label="Muat ulang" icon="pi pi-refresh" size="small" severity="secondary" outlined :loading="loading" @click="emit('refresh')" />
      </div>
    </header>

    <section class="dh-notice">
      <i class="pi pi-info-circle" aria-hidden="true" />
      <span>Analitik ini bukan katalog harga resmi dan bukan harga pasar. Spesifikasi, jumlah, dan masa berlaku perlu diperiksa.</span>
    </section>

    <section class="dh-filter-card" aria-label="Filter dashboard harga">
      <label><span>Tahun kontrak</span><Select v-model="draft.tahun" :options="options.tahun_options" size="small" /></label>
      <label><span>Wilayah</span><MultiSelect v-model="draft.wilayah_list" :options="options.wilayah" size="small" filter placeholder="Semua wilayah" :max-selected-labels="2" /></label>
      <label><span>Jenis pengadaan</span><Select v-model="draft.jenis_pengadaan_id" :options="options.jenis_pengadaan" option-label="jenis_pengadaan_nama" option-value="jenis_pengadaan_id" size="small" show-clear placeholder="Semua jenis" /></label>
      <label class="dh-check"><Checkbox v-model="draft.semua" binary input-id="dh-semua" /><span>Semua item (maks. 250)</span></label>
      <div class="dh-filter-actions">
        <Button label="Reset" icon="pi pi-filter-slash" size="small" severity="secondary" text @click="resetFilters" />
        <Button label="Terapkan" icon="pi pi-filter" size="small" @click="applyFilters" />
      </div>
    </section>

    <section v-if="summary?.available === false" class="dh-empty">
      <i class="pi pi-database" aria-hidden="true" />
      <h2>Data harga belum tersedia</h2>
      <p>Widget disembunyikan karena tabel atau kolom sumber belum lengkap.</p>
    </section>

    <template v-else>
      <section class="dh-kpi-grid">
        <article v-for="card in kpiCards" :key="card.label" class="dh-kpi">
          <span><i :class="card.icon" aria-hidden="true" /></span>
          <div><small>{{ card.label }}</small><strong>{{ typeof card.value === 'number' ? formatNumber(card.value) : card.value }}</strong></div>
        </article>
      </section>

      <section class="dh-card">
        <header><div><h2>Matriks Harga Item</h2><p>Harga positif lintas wilayah pada filter aktif.</p></div><Tag :value="`${summary?.matrix?.length || 0} item`" severity="info" /></header>
        <div class="dh-table-scroll">
          <DataTable :value="summary?.matrix ?? []" data-key="item_key" size="small">
            <template #empty><div class="dh-table-empty">Belum ada harga positif pada filter ini.</div></template>
            <Column header="Item"><template #body="{ data }"><strong>{{ data.nama }}</strong><small>{{ data.satuan || 'Satuan kosong' }}</small></template></Column>
            <Column header="Terendah"><template #body="{ data }">{{ formatRupiah(data.terendah) }}<small>{{ data.wilayah_terendah }}</small></template></Column>
            <Column header="Rata-rata"><template #body="{ data }"><strong>{{ formatRupiah(data.rata_rata) }}</strong></template></Column>
            <Column header="Tertinggi"><template #body="{ data }">{{ formatRupiah(data.tertinggi) }}<small>{{ data.wilayah_tertinggi }}</small></template></Column>
            <Column header="Aksi"><template #body="{ data }"><Button label="Bandingkan" icon="pi pi-chart-bar" size="small" text @click="emit('compare', data)" /></template></Column>
          </DataTable>
        </div>
      </section>

      <section v-if="selectedItem" class="dh-card">
        <header><div><h2>Perbandingan {{ selectedItem.nama }}</h2><p>Klik batang wilayah untuk memuat detail penawaran.</p></div><Tag :value="selectedItem.satuan" severity="secondary" /></header>
        <div v-if="compareLoading" class="dh-panel-loading">Memuat perbandingan…</div>
        <div v-else-if="comparison?.rows?.length">
          <VueApexCharts type="line" height="280" :options="compareOptions" :series="compareSeries" />
          <div class="dh-compare-summary">
            <button v-for="row in comparison.rows" :key="row.wilayah" type="button" @click="emit('region', row)">
              <strong>{{ row.wilayah }}</strong><span>{{ formatRupiah(row.rata_rata) }}</span><small>{{ formatNumber(row.jumlah) }} observasi</small>
            </button>
          </div>
        </div>
        <div v-else class="dh-table-empty">Belum ada perbandingan wilayah untuk item ini.</div>
      </section>

      <section class="dh-card dh-quality">
        <header><div><h2>Kualitas Data</h2><p>Masalah tetap dihitung walaupun tidak masuk statistik harga.</p></div></header>
        <div class="dh-quality-kpi">
          <article><small>Harga kosong/nol</small><strong>{{ formatNumber(summary?.kualitas?.harga_kosong || 0) }}</strong></article>
          <article><small>Satuan kosong</small><strong>{{ formatNumber(summary?.kualitas?.satuan_kosong || 0) }}</strong></article>
          <article><small>Wilayah kosong</small><strong>{{ formatNumber(summary?.kualitas?.wilayah_kosong || 0) }}</strong></article>
          <article><small>Masalah ditampilkan</small><strong>{{ formatNumber(summary?.kualitas?.rows?.length || 0) }}</strong></article>
        </div>
        <div v-if="summary?.kualitas?.rows?.length" class="dh-table-scroll">
          <DataTable :value="summary.kualitas.rows" size="small">
            <Column field="nama" header="Item" /><Column field="paket" header="Paket" /><Column field="vendor" header="Penyedia" /><Column field="masalah" header="Masalah" />
          </DataTable>
        </div>
      </section>
    </template>
  </main>
</template>
