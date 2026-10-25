<script setup>
/** Presentasi dashboard kinerja penyedia: filter, predikat, chart, dan peringkat. */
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
});

/** Event aksi ke orkestrator. */
const emit = defineEmits([
  'update:dataSource',
  'apply-filter',
  'select-predikat',
  'refresh',
  'page',
  'sort',
  'open-eval',
]);

/** Filter lokal. Perubahan baru dikirim saat pengguna menerapkan. */
const draft = reactive({ ...props.filter });

/** Sinkronkan facet predikat dari kartu ke kontrol filter. */
watch(
  () => props.filter,
  (value) => Object.assign(draft, value || {}),
  { deep: true },
);

/** Model sumber live/demo yang diteruskan ke parent. */
const sourceModel = computed({
  get: () => props.dataSource,
  set: (value) => emit('update:dataSource', value),
});

/** Keadaan kosong bila peran pengguna tidak mencakup data kinerja. */
const scopeEmpty = computed(() => Boolean(props.summary?.scope?.empty || props.options?.scope?.empty));
/** Pesan lingkup kosong dari server. */
const scopeMessage = computed(() => props.summary?.scope?.message || props.options?.scope?.message || 'Kinerja penyedia belum dapat ditampilkan.');
/** Catatan lingkup PIC, kosong untuk pembaca tenant. */
const scopeNote = computed(() => props.summary?.scope?.note || props.options?.scope?.note || '');

/** Empat kartu predikat. Angka mengabaikan filter predikat yang sedang aktif. */
const predikatCards = computed(() => {
  const kartu = props.summary?.kartu ?? {};
  const persen = kartu.persen ?? {};
  return [
    { key: 'Sangat Baik', label: 'Sangat Baik', value: Number(kartu.sangat_baik ?? 0), persen: persen.sangat_baik, icon: 'pi pi-star-fill', tone: 'success' },
    { key: 'Baik', label: 'Baik', value: Number(kartu.baik ?? 0), persen: persen.baik, icon: 'pi pi-thumbs-up', tone: 'info' },
    { key: 'Cukup', label: 'Cukup', value: Number(kartu.cukup ?? 0), persen: persen.cukup, icon: 'pi pi-minus-circle', tone: 'warn' },
    { key: 'Perlu Perbaikan', label: 'Perlu Perbaikan', value: Number(kartu.perlu_perbaikan ?? 0), persen: persen.perlu_perbaikan, icon: 'pi pi-exclamation-triangle', tone: 'danger' },
  ];
});

/** Mode tema ApexCharts mengikuti kelas root aplikasi. */
function chartTheme() {
  return document.documentElement.classList.contains('p-dark') ? 'dark' : 'light';
}

/** Baca warna token tema dengan fallback agar chart tetap terlihat. */
function chartColor(token, fallback) {
  return getComputedStyle(document.documentElement).getPropertyValue(token).trim() || fallback;
}

/** Opsi umum ApexCharts tanpa toolbar unduh. */
function baseChartOptions() {
  return {
    chart: { fontFamily: 'inherit', toolbar: { show: false }, background: 'transparent' },
    theme: { mode: chartTheme() },
    dataLabels: { enabled: false },
    grid: { borderColor: chartColor('--fw-border', '#e2e8f0'), strokeDashArray: 3 },
    tooltip: { theme: chartTheme() },
  };
}

/** Seri donut predikat dalam urutan tetap. */
const predikatSeries = computed(() => props.summary?.donut_predikat?.series ?? []);
/** Opsi donut predikat. */
const predikatOptions = computed(() => ({
  ...baseChartOptions(),
  labels: props.summary?.donut_predikat?.labels ?? [],
  colors: ['#16a34a', '#2563eb', '#d97706', '#dc2626'],
  legend: { position: 'bottom' },
}));

/** Seri batang rata-rata indikator. */
const indikatorSeries = computed(() => [{ name: 'Rata-rata', data: props.summary?.bar_indikator?.series ?? [] }]);
/** Opsi batang horizontal indikator. */
const indikatorOptions = computed(() => ({
  ...baseChartOptions(),
  colors: [chartColor('--p-primary-color', '#2563eb')],
  plotOptions: { bar: { horizontal: true, borderRadius: 4 } },
  xaxis: { categories: props.summary?.bar_indikator?.labels ?? [], title: { text: 'Rata-rata nilai' }, min: 0, max: 100 },
}));

/** Seri garis penilaian final per bulan. */
const trenSeries = computed(() => [{ name: 'Penilaian final', data: (props.summary?.tren_bulanan ?? []).map((item) => item.jumlah) }]);
/** Opsi garis tren tahunan. */
const trenOptions = computed(() => ({
  ...baseChartOptions(),
  colors: ['#16a34a'],
  stroke: { curve: 'smooth', width: 3 },
  markers: { size: 4 },
  xaxis: { categories: (props.summary?.tren_bulanan ?? []).map((item) => item.label) },
  yaxis: { min: 0, forceNiceScale: true, title: { text: 'Jumlah penilaian' } },
}));

/** Seri jenis penilaian. */
const jenisSeries = computed(() => [{ name: 'Penilaian', data: props.summary?.bar_jenis?.series ?? [] }]);
/** Opsi batang jenis penilaian. */
const jenisOptions = computed(() => ({
  ...baseChartOptions(),
  colors: ['#7c3aed'],
  plotOptions: { bar: { borderRadius: 4, columnWidth: '48%' } },
  xaxis: { categories: props.summary?.bar_jenis?.labels ?? [] },
  yaxis: { min: 0, forceNiceScale: true, title: { text: 'Jumlah penilaian' } },
}));

/** Ada nilai indikator untuk digambar. */
const adaIndikator = computed(() => (props.summary?.bar_indikator?.labels ?? []).length > 0);
/** Ada penyedia berpredikat pada filter non-predikat. */
const adaPenilaian = computed(() => Number(props.summary?.kartu?.penyedia_dinilai ?? 0) > 0);

/** Format satu desimal. Kosong tampil sebagai tanda hubung. */
function formatSkor(value) {
  if (value == null || value === '') return '—';
  return props.formatNumber(Number(value), 1);
}

/** Warna pil predikat. */
function predikatSeverity(predikat) {
  const severity = { 'Sangat Baik': 'success', Baik: 'info', Cukup: 'warn', 'Perlu Perbaikan': 'danger' };
  return severity[String(predikat ?? '')] ?? 'secondary';
}

/** Terapkan seluruh filter lokal. */
function applyFilters() {
  emit('apply-filter', { ...draft });
}

/** Kembalikan predikat, jenis, dan kata kunci. Tahun tetap. */
function resetFilters() {
  Object.assign(draft, {
    tahun: props.filter.tahun,
    predikat: null,
    jenis: null,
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
  <main class="dkv-page">
    <header class="dkv-header">
      <div class="dkv-heading">
        <div class="dkv-heading-icon"><i class="ti ti-star" aria-hidden="true" /></div>
        <div>
          <div class="dkv-title-row">
            <h1>{{ moduleTitle }}</h1>
            <Tag v-if="isDummyActive || summary?.is_dummy" value="Data demo" severity="warn" />
          </div>
          <p>{{ moduleSubtitle }}</p>
          <p v-if="scopeNote" class="dkv-scope-note">{{ scopeNote }}</p>
        </div>
      </div>
      <div class="dkv-header-actions">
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

    <section v-if="scopeEmpty" class="dkv-scope-empty">
      <i class="pi pi-lock" aria-hidden="true" />
      <div>
        <h2>Kinerja belum dapat ditampilkan</h2>
        <p>{{ scopeMessage }}</p>
      </div>
    </section>

    <template v-else>
      <section class="dkv-filter-card" aria-label="Filter kinerja penyedia">
        <div class="dkv-filter-grid">
          <label>
            <span>Tahun</span>
            <Select v-model="draft.tahun" :options="options.tahun_options" size="small" aria-label="Tahun penilaian" />
          </label>
          <label>
            <span>Predikat</span>
            <Select
              v-model="draft.predikat"
              :options="options.predikat"
              option-label="label"
              option-value="value"
              size="small"
              show-clear
              placeholder="Semua predikat"
              aria-label="Predikat penyedia"
            />
          </label>
          <label>
            <span>Jenis penilaian</span>
            <Select
              v-model="draft.jenis"
              :options="options.jenis"
              option-label="label"
              option-value="value"
              size="small"
              show-clear
              placeholder="Semua jenis"
              aria-label="Jenis penilaian"
            />
          </label>
          <label class="dkv-search">
            <span>Cari penyedia</span>
            <div class="dkv-search-box">
              <i class="pi pi-search" aria-hidden="true" />
              <InputText v-model="draft.q" size="small" placeholder="Nama atau kode penyedia" @keyup.enter="submitSearch" />
            </div>
          </label>
          <div class="dkv-filter-actions">
            <Button label="Reset" icon="pi pi-filter-slash" size="small" severity="secondary" text @click="resetFilters" />
            <Button label="Terapkan" icon="pi pi-filter" size="small" @click="applyFilters" />
          </div>
        </div>
      </section>

      <section class="dkv-status-grid" aria-label="Ringkasan predikat">
        <button
          type="button"
          class="dkv-kpi dkv-tone-info"
          :class="{ 'is-active': !filter.predikat }"
          @click="emit('select-predikat', null)"
        >
          <span class="dkv-kpi-icon"><i class="pi pi-users" aria-hidden="true" /></span>
          <span>
            <small>Penyedia dinilai</small>
            <strong>{{ formatNumber(summary?.kartu?.penyedia_dinilai || 0) }}</strong>
          </span>
        </button>
        <article class="dkv-kpi dkv-tone-value">
          <span class="dkv-kpi-icon"><i class="pi pi-chart-line" aria-hidden="true" /></span>
          <span>
            <small>Rata-rata nilai</small>
            <strong>{{ formatSkor(summary?.kartu?.rata_skor) }}</strong>
          </span>
        </article>
        <button
          v-for="card in predikatCards"
          :key="card.key"
          type="button"
          class="dkv-kpi"
          :class="[`dkv-tone-${card.tone}`, { 'is-active': filter.predikat === card.key }]"
          @click="emit('select-predikat', card.key)"
        >
          <span class="dkv-kpi-icon"><i :class="card.icon" aria-hidden="true" /></span>
          <span>
            <small>{{ card.label }}</small>
            <strong>{{ formatNumber(card.value) }}<em v-if="card.persen != null">{{ card.persen }}%</em></strong>
          </span>
        </button>
      </section>

      <section class="dkv-highlight-grid" aria-label="Sorotan kinerja">
        <article><i class="pi pi-star" aria-hidden="true" /><span>Predikat terbanyak<small>{{ summary?.highlight?.predikat_terbanyak || 'Belum ada' }}</small></span></article>
        <article><i class="pi pi-check-circle" aria-hidden="true" /><span>Penilaian final<small>{{ formatNumber(summary?.highlight?.penilaian_final || 0) }} penilaian</small></span></article>
        <article><i class="pi pi-clock" aria-hidden="true" /><span>Belum dikunci<small>{{ formatNumber(summary?.highlight?.belum_final || 0) }}<template v-if="summary?.highlight?.antrean_teks"> · {{ summary.highlight.antrean_teks }}</template></small></span></article>
        <article><i class="pi pi-chart-bar" aria-hidden="true" /><span>Indikator terendah<small>{{ summary?.highlight?.indikator_terendah || 'Belum ada' }}</small></span></article>
      </section>

      <p v-if="summary && !adaPenilaian" class="dkv-empty-note">Belum ada penilaian final pada filter ini. Angka yang belum dikunci tetap dihitung dari penilaian yang masih berjalan.</p>

      <section class="dkv-chart-grid">
        <article class="dkv-card">
          <header><h2>Sebaran Predikat</h2><p>Jumlah penyedia menurut rata-rata nilai final. Kartu ini tidak menyempit saat satu predikat dipilih.</p></header>
          <VueApexCharts type="donut" height="280" :options="predikatOptions" :series="predikatSeries" />
        </article>
        <article class="dkv-card">
          <header><h2>Rata-rata Indikator</h2><p>Nilai indikator pada penilaian final yang mengikuti filter.</p></header>
          <p v-if="!adaIndikator" class="dkv-chart-empty">Belum ada nilai indikator pada filter ini.</p>
          <VueApexCharts v-else type="bar" height="280" :options="indikatorOptions" :series="indikatorSeries" />
        </article>
        <article class="dkv-card">
          <header><h2>Tren Penilaian Final</h2><p>Jumlah penilaian yang dikunci sepanjang tahun.</p></header>
          <VueApexCharts type="line" height="280" :options="trenOptions" :series="trenSeries" />
        </article>
        <article class="dkv-card">
          <header><h2>Jenis Penilaian</h2><p>Tonggak, berkala, dan akhir kontrak. Batang tetap utuh saat jenis disaring.</p></header>
          <VueApexCharts type="bar" height="280" :options="jenisOptions" :series="jenisSeries" />
        </article>
      </section>

      <section class="dkv-split">
        <article class="dkv-card">
          <header><h2>Nilai Tertinggi</h2><p>Delapan penyedia dengan rata-rata terbaik pada filter.</p></header>
          <ul v-if="summary?.top?.length" class="dkv-rank">
            <li v-for="(row, index) in summary.top" :key="row.vendor_id">
              <button type="button" @click="emit('open-eval', row)">
                <span class="dkv-rank-no">{{ index + 1 }}</span>
                <span>
                  <strong><AppHighlightText :text="row.nama" :keyword="appliedKeyword" /></strong>
                  <small>{{ row.kontrak_terakhir || row.kode || 'Tanpa kontrak' }}</small>
                </span>
                <span class="dkv-rank-score">{{ formatSkor(row.skor) }}</span>
              </button>
            </li>
          </ul>
          <p v-else class="dkv-chart-empty">Belum ada peringkat pada filter ini.</p>
        </article>
        <article class="dkv-card">
          <header><h2>Perlu Perhatian</h2><p>Delapan rata-rata terendah pada filter yang sama.</p></header>
          <ul v-if="summary?.perhatian?.length" class="dkv-rank">
            <li v-for="(row, index) in summary.perhatian" :key="row.vendor_id">
              <button type="button" @click="emit('open-eval', row)">
                <span class="dkv-rank-no">{{ index + 1 }}</span>
                <span>
                  <strong><AppHighlightText :text="row.nama" :keyword="appliedKeyword" /></strong>
                  <small><Tag :value="row.predikat" :severity="predikatSeverity(row.predikat)" /></small>
                </span>
                <span class="dkv-rank-score">{{ formatSkor(row.skor) }}</span>
              </button>
            </li>
          </ul>
          <p v-else class="dkv-chart-empty">Belum ada penyedia pada filter ini.</p>
        </article>
      </section>

      <section class="dkv-card">
        <header><h2>Penilaian Terbaru</h2><p>Penilaian final yang baru dikunci. Nilai di sini milik satu penilaian, bukan rata-rata penyedia.</p></header>
        <ul v-if="summary?.terbaru?.length" class="dkv-recent">
          <li v-for="row in summary.terbaru" :key="row.vendor_performance_review_id">
            <button type="button" @click="emit('open-eval', row)">
              <span>
                <strong><AppHighlightText :text="row.vendor_nama" :keyword="appliedKeyword" /></strong>
                <small>{{ row.contract_title || 'Tanpa judul kontrak' }}<template v-if="row.contract_nomor"> · {{ row.contract_nomor }}</template></small>
              </span>
              <Tag :value="row.jenis_label" severity="secondary" />
              <Tag :value="row.predikat" :severity="predikatSeverity(row.predikat)" />
              <b>{{ formatSkor(row.total_score) }}</b>
              <small>{{ formatDate(row.waktu, 'DM3Y') }}</small>
            </button>
          </li>
        </ul>
        <p v-else class="dkv-chart-empty">Belum ada penilaian final pada filter ini.</p>
      </section>

      <section class="dkv-card dkv-insight">
        <header><h2><i class="pi pi-lightbulb" aria-hidden="true" /> Insight</h2><p>Ringkasan dari agregat pada filter aktif.</p></header>
        <ol><li v-for="(item, index) in (summary?.insight ?? [])" :key="index">{{ item }}</li></ol>
      </section>

      <section class="dkv-card dkv-table-card">
        <header class="dkv-table-head">
          <div><h2>Peringkat Penyedia</h2><p>{{ formatNumber(page.total) }} penyedia pada filter ini.</p></div>
          <Tag v-if="appliedKeyword" :value="`Pencarian: ${appliedKeyword}`" severity="info" />
        </header>
        <div class="dkv-table-scroll">
          <DataTable
            :value="rows"
            :loading="tableLoading"
            lazy
            removable-sort
            :sort-field="page.sortField"
            :sort-order="page.sortOrder"
            data-key="vendor_id"
            @sort="emit('sort', $event)"
          >
            <template #empty>
              <div class="dkv-table-empty"><i class="pi pi-inbox" aria-hidden="true" /><span>Belum ada penyedia pada filter ini.</span></div>
            </template>
            <Column header="Penyedia" sortable sort-field="nama">
              <template #body="{ data }">
                <button type="button" class="dkv-title-link" @click="emit('open-eval', data)">
                  <AppHighlightText :text="data.nama || 'Tanpa nama'" :keyword="appliedKeyword" />
                </button>
                <small><AppHighlightText :text="data.kode || 'Tanpa kode'" :keyword="appliedKeyword" /></small>
              </template>
            </Column>
            <Column field="jumlah" header="Penilaian" sortable sort-field="jumlah">
              <template #body="{ data }">{{ formatNumber(data.jumlah || 0) }}</template>
            </Column>
            <Column header="Kontrak">
              <template #body="{ data }">
                <span>{{ formatNumber(data.jumlah_kontrak || 0) }} kontrak</span>
                <small>{{ data.kontrak_terakhir || '—' }}</small>
              </template>
            </Column>
            <Column field="skor" header="Rata-rata" sortable sort-field="skor">
              <template #body="{ data }"><strong>{{ formatSkor(data.skor) }}</strong></template>
            </Column>
            <Column header="Predikat">
              <template #body="{ data }"><Tag :value="data.predikat" :severity="predikatSeverity(data.predikat)" /></template>
            </Column>
            <Column header="Aksi" :exportable="false">
              <template #body="{ data }">
                <Button icon="pi pi-eye" size="small" text rounded aria-label="Lihat penilaian penyedia" @click="emit('open-eval', data)" />
              </template>
            </Column>
          </DataTable>
        </div>
        <Paginator
          :first="(page.page - 1) * page.limit"
          :rows="page.limit"
          :total-records="page.total"
          :rows-per-page-options="[10, 25, 50]"
          @page="emit('page', $event)"
        />
      </section>
    </template>
  </main>
</template>
