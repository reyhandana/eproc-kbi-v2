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

/** Draf filter yang mengikuti filter aktif. */
const draft = reactive({ ...props.filter });
/** Tanggal mulai dalam tipe Date untuk DatePicker. */
const dateFrom = ref(toDate(props.filter.tgl_from));
/** Tanggal selesai dalam tipe Date untuk DatePicker. */
const dateTo = ref(toDate(props.filter.tgl_to));
/** Alias payload ringkasan agar template ringkas. */
const s = computed(() => props.summary ?? {});
/** Mode tema chart mengikuti kelas tema PrimeVue. */
const chartTheme = computed(() =>
  document.documentElement.classList.contains('p-dark') ? 'dark' : 'light',
);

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

/** Ambil warna token CSS dengan fallback yang tetap terbaca. */
function chartColor(token, fallback) {
  const value = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
  return value || fallback;
}

/** Opsi dasar bersama untuk lima ApexCharts. */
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
/** Seri garis jumlah paket bulanan. */
const monthlySeries = computed(() => [{
  name: 'Paket',
  data: (s.value?.charts?.bulanan?.series ?? []).map(Number),
}]);
/** Opsi garis tren bulanan. */
const monthlyOptions = computed(() => baseChartOptions({
  colors: [chartColor('--p-primary-color', '#2563eb')],
  stroke: { width: 3, curve: 'smooth' },
  markers: { size: 3 },
  xaxis: { categories: s.value?.charts?.bulanan?.labels ?? [] },
  yaxis: { min: 0, forceNiceScale: true },
  tooltip: { y: { formatter: (value) => `${props.formatNumber(value)} paket` } },
}));

/** Kirim seluruh draf filter setelah satu kontrol berubah. */
function applyFilters(patch = {}) {
  Object.assign(draft, patch);
  emit('apply-filter', {
    ...draft,
    tgl_from: dateParam(dateFrom.value),
    tgl_to: dateParam(dateTo.value),
  });
}

/** Terapkan tanggal tertentu segera setelah dipilih. */
function applyDate(field, value) {
  if (field === 'tgl_from') dateFrom.value = value;
  else dateTo.value = value;
  applyFilters();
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

/** Nada warna status paket pada tabel. */
function statusSeverity(status) {
  if (status === 'selesai') return 'success';
  if (status === 'dibatalkan' || status === 'tender_ulang') return 'danger';
  if (status === 'draft') return 'secondary';
  if (status === 'evaluasi') return 'warn';
  return 'info';
}

/** Format periode tender dalam satu baris. */
function periodText(row) {
  const start = row?.paket_tanggal_mulai ? props.formatDate(row.paket_tanggal_mulai, 'DM3Y') : '—';
  const end = row?.paket_tanggal_selesai ? props.formatDate(row.paket_tanggal_selesai, 'DM3Y') : '—';
  return `${start} – ${end}`;
}

watch(
  () => props.filter,
  (value) => {
    Object.assign(draft, value || {});
    dateFrom.value = toDate(value?.tgl_from);
    dateTo.value = toDate(value?.tgl_to);
  },
  { deep: true },
);
</script>

<template>
  <div class="ddp-scroll">
    <header class="ddp-page-header">
      <div>
        <h1 class="ddp-page-title">Dashboard Tender</h1>
        <p class="ddp-page-subtitle">Portofolio paket, tahap berjalan, publikasi, dan tugas persetujuan Anda.</p>
      </div>
      <div class="ddp-header-actions">
        <Tag v-if="isDummyActive || summary?.is_dummy" severity="warn" value="Data demo" />
        <SelectButton
          v-if="dummySelectable"
          :model-value="dataSource"
          :options="sourceOptions"
          option-label="label"
          option-value="value"
          :allow-empty="false"
          @update:model-value="emit('update:dataSource', $event)"
        />
        <Button
          icon="pi pi-refresh"
          label="Muat ulang"
          size="small"
          severity="secondary"
          outlined
          :loading="loading"
          @click="emit('refresh')"
        />
      </div>
    </header>

    <section class="ddp-card ddp-filter-card" aria-label="Filter tender">
      <div class="ddp-filter-grid">
        <label class="ddp-field">
          <span>Tahun</span>
          <Select
            v-model="draft.tahun"
            :options="options.tahun_options ?? []"
            size="small"
            placeholder="Pilih tahun"
            @change="applyFilters()"
          />
        </label>
        <label class="ddp-field">
          <span>Organisasi</span>
          <Select
            v-model="draft.organisasi_id"
            :options="options.organisasi ?? []"
            option-label="organisasi_nama"
            option-value="organisasi_id"
            size="small"
            filter
            show-clear
            placeholder="Semua organisasi"
            @change="applyFilters()"
          />
        </label>
        <label class="ddp-field">
          <span>Status</span>
          <Select
            v-model="draft.status"
            :options="options.status ?? []"
            size="small"
            show-clear
            placeholder="Semua status"
            @change="applyFilters()"
          />
        </label>
        <label class="ddp-field">
          <span>Tahap berjalan</span>
          <Select
            v-model="draft.tahap_id"
            :options="options.tahap ?? []"
            option-label="tahap_nama"
            option-value="tahap_id"
            size="small"
            show-clear
            placeholder="Semua tahap"
            @change="applyFilters()"
          />
        </label>
        <label class="ddp-field">
          <span>Jenis pengadaan</span>
          <Select
            v-model="draft.jenis_pengadaan_id"
            :options="options.jenis_pengadaan ?? []"
            option-label="jenis_pengadaan_nama"
            option-value="jenis_pengadaan_id"
            size="small"
            show-clear
            placeholder="Semua jenis"
            @change="applyFilters()"
          />
        </label>
        <label class="ddp-field">
          <span>Publish</span>
          <Select
            v-model="draft.publish"
            :options="[{ label: 'Sudah publish', value: 'sudah' }, { label: 'Belum publish', value: 'belum' }]"
            option-label="label"
            option-value="value"
            size="small"
            show-clear
            placeholder="Semua publish"
            @change="applyFilters()"
          />
        </label>
        <label class="ddp-field">
          <span>PIC</span>
          <Select
            v-model="draft.pic_user_id"
            :options="options.pic ?? []"
            option-label="nama"
            option-value="user_id"
            size="small"
            filter
            show-clear
            :disabled="draft.pic_saya"
            placeholder="Semua PIC"
            @change="applyFilters()"
          />
        </label>
        <label class="ddp-field">
          <span>Dari tanggal</span>
          <DatePicker
            :model-value="dateFrom"
            size="small"
            date-format="dd MM yy"
            show-icon
            show-button-bar
            @update:model-value="applyDate('tgl_from', $event)"
          />
        </label>
        <label class="ddp-field">
          <span>Sampai tanggal</span>
          <DatePicker
            :model-value="dateTo"
            size="small"
            date-format="dd MM yy"
            show-icon
            show-button-bar
            @update:model-value="applyDate('tgl_to', $event)"
          />
        </label>
        <label class="ddp-toggle-field">
          <ToggleSwitch v-model="draft.pic_saya" @update:model-value="applyFilters({ pic_saya: $event })" />
          <span>PIC saya</span>
        </label>
        <label class="ddp-field ddp-search-field">
          <span>Cari paket</span>
          <span class="ddp-search">
            <i class="pi pi-search" aria-hidden="true" />
            <InputText
              v-model="draft.q"
              size="small"
              placeholder="Judul, kode, metode, PIC..."
              @keyup.enter="applyFilters()"
            />
          </span>
        </label>
      </div>
    </section>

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
        <div class="ddp-card-head"><div><h2>Metode pengadaan</h2><p>Komposisi paket menurut metode.</p></div></div>
        <VueApexCharts type="donut" height="280" :options="methodOptions" :series="methodSeries" />
      </section>
      <section class="ddp-card ddp-chart-card ddp-chart-wide">
        <div class="ddp-card-head"><div><h2>Tahap berjalan</h2><p>Jumlah paket pada tahap ongoing.</p></div></div>
        <VueApexCharts type="bar" height="280" :options="stageOptions" :series="stageSeries" />
      </section>
      <section class="ddp-card ddp-chart-card">
        <div class="ddp-card-head"><div><h2>Status paket</h2><p>Distribusi status portofolio tender.</p></div></div>
        <VueApexCharts type="donut" height="280" :options="statusOptions" :series="statusSeries" />
      </section>
      <section class="ddp-card ddp-chart-card">
        <div class="ddp-card-head"><div><h2>Status publish</h2><p>Paket yang sudah dan belum diumumkan.</p></div></div>
        <VueApexCharts type="donut" height="280" :options="publishOptions" :series="publishSeries" />
      </section>
      <section class="ddp-card ddp-chart-card ddp-chart-wide">
        <div class="ddp-card-head"><div><h2>Tren bulanan</h2><p>Jumlah paket dimulai pada tahun {{ s.tahun ?? draft.tahun }}.</p></div></div>
        <VueApexCharts type="line" height="280" :options="monthlyOptions" :series="monthlySeries" />
      </section>
    </div>

    <section class="ddp-card ddp-table-card">
      <div class="ddp-card-head">
        <div><h2>Monitoring kegiatan pengadaan</h2><p>Klik baris untuk membuka detail atau kertas kerja pengadaan.</p></div>
        <strong>{{ formatNumber(page.total ?? 0) }} paket</strong>
      </div>
      <DataTable
        :value="rows"
        data-key="paket_id"
        lazy
        removable-sort
        size="small"
        striped-rows
        :loading="tableLoading"
        :sort-field="page.sortField"
        :sort-order="page.sortOrder"
        @sort="emit('sort', $event)"
        @row-click="openTender($event.data)"
      >
        <Column field="paket_judul" header="Kegiatan" sortable>
          <template #body="{ data }">
            <button type="button" class="ddp-table-link" @click.stop="openTender(data)">
              <AppHighlightText :text="data.paket_judul" :keyword="appliedKeyword" />
              <small><AppHighlightText :text="data.paket_kode || '—'" :keyword="appliedKeyword" /></small>
            </button>
          </template>
        </Column>
        <Column field="organisasi_nama" header="Organisasi" sortable>
          <template #body="{ data }"><AppHighlightText :text="data.organisasi_nama || '—'" :keyword="appliedKeyword" /></template>
        </Column>
        <Column field="metode_nama" header="Metode" sortable>
          <template #body="{ data }"><AppHighlightText :text="data.metode_nama || '—'" :keyword="appliedKeyword" /></template>
        </Column>
        <Column field="paket_tanggal_mulai" header="Periode" sortable>
          <template #body="{ data }">{{ periodText(data) }}</template>
        </Column>
        <Column field="paket_pagu" header="Pagu" sortable>
          <template #body="{ data }">
            <span class="ddp-money">{{ formatRupiah(data.paket_pagu ?? 0) }}</span>
            <small class="ddp-cell-sub">HPS {{ formatRupiah(data.paket_hps ?? 0) }}</small>
          </template>
        </Column>
        <Column field="tahap_nama" header="Tahap" sortable>
          <template #body="{ data }"><AppHighlightText :text="data.tahap_nama || '—'" :keyword="appliedKeyword" /></template>
        </Column>
        <Column field="pic_nama" header="PIC">
          <template #body="{ data }"><AppHighlightText :text="data.pic_nama || '—'" :keyword="appliedKeyword" /></template>
        </Column>
        <Column field="paket_status" header="Status" sortable>
          <template #body="{ data }"><Tag :value="statusLabel(data.paket_status)" :severity="statusSeverity(data.paket_status)" /></template>
        </Column>
        <Column header="Publish">
          <template #body="{ data }">
            <Tag :value="data.sudah_publish ? 'Sudah' : 'Belum'" :severity="data.sudah_publish ? 'success' : 'warn'" />
          </template>
        </Column>
        <template #empty><div class="ddp-empty">Tidak ada paket pada filter ini.</div></template>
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
      <div class="ddp-card-head">
        <div><h2>Menunggu keputusan Anda</h2><p>Tugas persetujuan dari modul sumber.</p></div>
        <strong>{{ formatNumber(pending?.total ?? 0) }} tugas</strong>
      </div>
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
  </div>
</template>
