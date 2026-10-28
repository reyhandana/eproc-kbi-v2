<script setup>
/** Presentasi dashboard kinerja penyedia: filter dialog, predikat, chart, dan peringkat. */
import { computed, reactive, ref, watch } from 'vue';
import VueApexCharts from 'vue3-apexcharts';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import InputText from 'primevue/inputtext';
import Paginator from 'primevue/paginator';
import Select from 'primevue/select';
import SelectButton from 'primevue/selectbutton';
import Tag from 'primevue/tag';

/** Kontrak data dan callback dari orkestrator. */
const props = defineProps({
  /** Sumber live atau demo. */
  dataSource: { type: String, default: 'live' },
  /** Judul dari fw_modules.name. */
  moduleTitle: { type: String, required: true },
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
  /** Baris peringkat berhalaman. */
  rows: { type: Array, default: () => [] },
  /** Meta pagination dan urutan. */
  page: { type: Object, required: true },
  /** Kata kunci yang sudah diterapkan. */
  appliedKeyword: { type: String, default: '' },
  /** Penanda pemuatan ringkasan. */
  loading: { type: Boolean, default: false },
  /** Penanda pemuatan tabel. */
  tableLoading: { type: Boolean, default: false },
  /** Pilihan sumber data dashboard. */
  sourceOptions: { type: Array, default: () => [] },
  /** Switcher demo tersedia pada lingkungan aktif. */
  dummySelectable: { type: Boolean, default: false },
  /** Data demo sedang dipakai. */
  isDummyActive: { type: Boolean, default: false },
  /** Tampilkan Select instansi bila user punya lebih dari satu baris user_instansi. */
  needsInstansiPicker: { type: Boolean, default: false },
  /** Opsi instansi aktif. */
  instansiOptions: { type: Array, default: () => [] },
  /** ID instansi yang sedang dipakai. */
  activeInstansiId: { type: String, default: '' },
  /** Formatter tanggal global. */
  formatDate: { type: Function, required: true },
  /** Formatter angka global. */
  formatNumber: { type: Function, required: true },
});

/** Event aksi ke orkestrator. */
const emit = defineEmits([
  'update:dataSource',
  'instansi-change',
  'apply-filter',
  'select-predikat',
  'refresh',
  'page',
  'sort',
  'open-eval',
]);

/** Tahun berjalan; tahun default tidak dihitung sebagai filter aktif. */
const CURRENT_YEAR = new Date().getFullYear();

/** Salin filter orkestrator ke objek draf dialog. */
function cloneFilter(value = {}) {
  return {
    tahun: Number(value.tahun) || CURRENT_YEAR,
    predikat: value.predikat ?? null,
    jenis: value.jenis ?? null,
    q: String(value.q ?? ''),
  };
}

/** Dialog filter kinerja. */
const filterOpen = ref(false);
/** Salinan filter di dialog; baru dipakai setelah Terapkan. */
const filterDraft = reactive(cloneFilter(props.filter));

/** Sinkronkan draf dialog saat filter orkestrator berubah (facet predikat, dll.). */
watch(
  () => props.filter,
  (value) => Object.assign(filterDraft, cloneFilter(value || {})),
  { deep: true },
);

/** True bila sumber demo dipilih atau respons bertanda is_dummy. */
const showDemoMode = computed(() => Boolean(props.isDummyActive || props.summary?.is_dummy));
/** Jumlah filter dialog yang membatasi ringkasan (tahun berjalan tidak dihitung). */
const activeFilterCount = computed(() => {
  let count = 0;
  if (Number(props.filter.tahun) !== CURRENT_YEAR) count += 1;
  if (props.filter.predikat) count += 1;
  if (props.filter.jenis) count += 1;
  if (String(props.filter.q ?? '').trim()) count += 1;
  return count;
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

/** Salin filter aktif ke dialog. */
function openFilterDialog() {
  Object.assign(filterDraft, cloneFilter(props.filter));
  filterOpen.value = true;
}

/** Terapkan isian dialog ke orkestrator. */
function applyFilterDialog() {
  emit('apply-filter', {
    tahun: Number(filterDraft.tahun) || CURRENT_YEAR,
    predikat: filterDraft.predikat || null,
    jenis: filterDraft.jenis || null,
    q: String(filterDraft.q ?? '').trim(),
  });
  filterOpen.value = false;
}

/** Reset seluruh filter ke tahun berjalan. */
function resetFilters() {
  emit('apply-filter', {
    tahun: CURRENT_YEAR,
    predikat: null,
    jenis: null,
    q: '',
  });
  filterOpen.value = false;
}
</script>

<template>
  <div class="dkv-scroll">
    <nav v-if="breadcrumbCurrent" class="dkv-crumbs" aria-label="Breadcrumb">
      <i class="pi pi-home" aria-hidden="true" />
      <template v-if="breadcrumbGroup">
        <i class="pi pi-angle-right" aria-hidden="true" />
        <span>{{ breadcrumbGroup }}</span>
      </template>
      <span class="dkv-crumbs-sep">/</span>
      <strong>{{ breadcrumbCurrent }}</strong>
    </nav>

    <header class="dkv-head">
      <div class="min-w-0">
        <h1 class="dkv-title">{{ moduleTitle }}</h1>
        <p v-if="scopeNote" class="dkv-scope-note">{{ scopeNote }}</p>
      </div>
      <div class="dkv-head-actions">
        <Select
          v-if="needsInstansiPicker"
          :model-value="activeInstansiId"
          :options="instansiOptions"
          option-label="label"
          option-value="instansi_id"
          size="small"
          placeholder="Instansi"
          class="dkv-jabatan-select"
          aria-label="Instansi aktif"
          @update:model-value="emit('instansi-change', $event)"
        />
        <span
          class="dkv-mode"
          :class="showDemoMode ? 'dkv-mode--demo' : 'dkv-mode--live'"
          role="status"
        >
          <span class="dkv-mode-lamp" aria-hidden="true" />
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
          <span v-if="activeFilterCount" class="dkv-filter-count">{{ activeFilterCount }}</span>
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

    <section v-if="scopeEmpty" class="dkv-scope-empty">
      <i class="pi pi-lock" aria-hidden="true" />
      <div>
        <h2>Kinerja belum dapat ditampilkan</h2>
        <p>{{ scopeMessage }}</p>
      </div>
    </section>

    <template v-else>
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

      <header class="dkv-section-head">
        <h2>Analisis kinerja</h2>
        <span>Predikat, indikator, tren, dan jenis penilaian</span>
      </header>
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

      <header class="dkv-section-head">
        <h2>Peringkat singkat</h2>
        <span>Nilai tertinggi dan yang perlu perhatian</span>
      </header>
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

      <header class="dkv-section-head">
        <h2>Penilaian &amp; insight</h2>
        <span>Final terbaru dan ringkasan agregat</span>
      </header>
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

      <header class="dkv-section-head">
        <h2>Peringkat penyedia</h2>
        <span>Tabel berhalaman pada filter aktif</span>
      </header>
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

    <AppModalDialog
      v-model:visible="filterOpen"
      dialog-class="dkv-filter-dialog"
      variant="primary"
      icon="pi pi-filter"
      title="Filter kinerja"
      subtitle="Saring predikat, jenis penilaian, dan pencarian penyedia"
      size="form"
    >
      <div class="dkv-filter-grid">
        <div class="dkv-field">
          <label for="dkv-f-tahun">Tahun</label>
          <Select
            v-model="filterDraft.tahun"
            input-id="dkv-f-tahun"
            :options="options.tahun_options"
            placeholder="Pilih tahun"
            size="small"
          />
        </div>
        <div class="dkv-field">
          <label for="dkv-f-predikat">Predikat</label>
          <Select
            v-model="filterDraft.predikat"
            input-id="dkv-f-predikat"
            :options="options.predikat"
            option-label="label"
            option-value="value"
            placeholder="Semua predikat"
            show-clear
            size="small"
          />
        </div>
        <div class="dkv-field">
          <label for="dkv-f-jenis">Jenis penilaian</label>
          <Select
            v-model="filterDraft.jenis"
            input-id="dkv-f-jenis"
            :options="options.jenis"
            option-label="label"
            option-value="value"
            placeholder="Semua jenis"
            show-clear
            size="small"
          />
        </div>
        <div class="dkv-field dkv-search-field">
          <label for="dkv-f-q">Cari penyedia</label>
          <div class="dkv-search">
            <i class="pi pi-search" aria-hidden="true" />
            <InputText
              id="dkv-f-q"
              v-model="filterDraft.q"
              size="small"
              placeholder="Nama atau kode penyedia"
            />
          </div>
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
