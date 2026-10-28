<script setup>
/** Dashboard statistik populasi penyedia untuk staf pengadaan dan pimpinan. */
import { computed, onMounted, reactive, ref, watch } from 'vue';
import VueApexCharts from 'vue3-apexcharts';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import DatePicker from 'primevue/datepicker';
import ProgressSpinner from 'primevue/progressspinner';
import Select from 'primevue/select';
import SelectButton from 'primevue/selectbutton';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useActorInstansiContext } from '@/composables/useActorInstansiContext';
import { useApi } from '@/composables/useApi';
import { useFwDashboardSource } from '@/composables/useFwDashboardSource';
import { useRbac } from '@/composables/useRbac';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import { useModulesStore } from '@/stores/modules';
import VendorSebaranMap from './components/VendorSebaranMap.vue';
import './dashboard-vendor.css';

/** ID modul yang sama untuk folder, dispatcher, dan RBAC. */
const MODULE_ID = 'dashboard-vendor';

// Dispatcher, izin, formatter, metadata, deep-link shell, dan pilihan live/demo.
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const { formatDate, formatUserFacingError } = useUtils();
const auth = useAuthStore();
const modulesStore = useModulesStore();
const { dataSource, sourceOptions, dummySelectable, isDummyActive, apiPayload } =
  useFwDashboardSource(MODULE_ID, { defaultSource: 'live', forceInDev: true });
/** Konteks instansi aktif untuk tenant konfigurasi (bukan meta sesi). */
const {
  instansiOptions,
  activeInstansiId,
  workContextReady,
  workContextError,
  needsInstansiPicker,
  loadInstansiOptions,
  setActiveInstansiId,
  withWorkContext,
} = useActorInstansiContext(MODULE_ID);

/** Opsi filter dari action data_list. */
const options = ref({ provinsi: [], tahun: [], status: [], klasifikasi: [], tipe: [] });
/** Filter populasi aktif; tahun hanya memengaruhi tren pendaftaran. */
const filter = reactive({
  q: '',
  status: '',
  klasifikasi: '',
  provinsi: '',
  tipe: '',
  tgl_from: null,
  tgl_to: null,
  tahun: new Date().getFullYear(),
});
/** Ringkasan KPI, chart, peta, dan daftar pendek. */
const summary = ref(null);
/** Baris daftar 10 penyedia terbaru. */
const rows = ref([]);
/** Halaman bidang usaha di dalam kartu. */
const kbliPage = ref(1);
/** Penanda pemuatan dashboard penuh. */
const loading = ref(false);
/** Penanda pemuatan tabel penyedia saja. */
const tableLoading = ref(false);
/** Pesan galat tingkat halaman. */
const pageError = ref('');
/** Dialog filter populasi. Pencarian tetap di luar dialog. */
const filterOpen = ref(false);
/** Salinan filter di dialog; baru dipakai setelah Terapkan. */
const filterDraft = reactive({
  status: '',
  klasifikasi: '',
  provinsi: '',
  tipe: '',
  tgl_from: null,
  tgl_to: null,
  tahun: new Date().getFullYear(),
});

/** Cari metadata modul pada pohon boot secara rekursif. */
function findModule(nodes, moduleId) {
  if (!Array.isArray(nodes)) return null;
  for (const node of nodes) {
    if (String(node?.module_id ?? '') === moduleId) return node;
    const found = findModule(node?.children, moduleId);
    if (found) return found;
  }
  return null;
}

/** Metadata fw_modules untuk judul layar. */
const fwModule = computed(() => findModule(auth.modules, MODULE_ID));
/** Judul layar dari metadata dengan fallback stabil. */
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Dashboard Penyedia');
/** Grup menu untuk breadcrumb: segmen nama pada fw_modules.menu. */
const breadcrumbGroup = computed(() => {
  const head = String(fwModule.value?.menu ?? '').split('/')[0];
  const parts = head.split(';');
  return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});
/** Breadcrumb terakhir: singkatan dalam kurung pada nama modul, atau nama utuh. */
const breadcrumbCurrent = computed(() => {
  const match = moduleTitle.value.match(/\(([^)]+)\)\s*$/);
  return match ? match[1] : moduleTitle.value;
});

/** Opsi status berlabel untuk Select. */
const statusOptions = computed(() => {
  const labels = { draft: 'Draf', pending: 'Menunggu', active: 'Terverifikasi', rejected: 'Ditolak', blacklisted: 'Daftar hitam', deactivated: 'Nonaktif' };
  return (options.value.status ?? []).map((value) => ({ value, label: labels[value] ?? value }));
});
/** Opsi klasifikasi berlabel untuk Select. */
const klasifikasiOptions = computed(() => (options.value.klasifikasi ?? []).map((value) => ({ value, label: value })));
/** Opsi provinsi berlabel untuk Select. */
const provinsiOptions = computed(() => (options.value.provinsi ?? []).map((value) => ({ value, label: value })));
/** Opsi tipe berlabel untuk Select. */
const tipeOptions = computed(() => {
  const labels = { badan: 'Badan usaha', perorangan: 'Perorangan' };
  return (options.value.tipe ?? []).map((value) => ({ value, label: labels[value] ?? value }));
});
/** Opsi tahun tren berlabel untuk Select. */
const tahunOptions = computed(() => (options.value.tahun ?? []).map((value) => ({ value: Number(value), label: String(value) })));
/** Jumlah filter dialog yang sedang membatasi populasi. Tahun berjalan tidak dihitung. */
const activeFilterCount = computed(() => {
  let count = 0;
  if (filter.status) count += 1;
  if (filter.klasifikasi) count += 1;
  if (filter.provinsi) count += 1;
  if (filter.tipe) count += 1;
  if (filter.tgl_from) count += 1;
  if (filter.tgl_to) count += 1;
  if (Number(filter.tahun) !== new Date().getFullYear()) count += 1;
  return count;
});

/** Ubah tanggal UI menjadi tanggal ISO tanpa zona waktu. */
function isoDate(value) {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Opsi Select instansi bila user punya lebih dari satu baris user_instansi. */
const instansiSelectOptions = computed(() =>
  instansiOptions.value.map((row) => ({
    instansi_id: row.instansi_id,
    label: String(row.instansi_singkat || row.instansi_nama || row.instansi_kode || row.instansi_id),
  })),
);

/** Gabungkan filter dengan jabatan aktif dan metadata sumber dashboard. */
function requestPayload(extra = {}) {
  return apiPayload(
    withWorkContext({
      ...filter,
      tgl_from: isoDate(filter.tgl_from),
      tgl_to: isoDate(filter.tgl_to),
      ...extra,
    }),
  );
}

/** Ganti instansi aktif lalu muat ulang agregat tenant. */
function onInstansiChange(id) {
  setActiveInstansiId(id);
  void loadDashboard({ includeOptions: true });
}

/** Ambil warna token modul untuk seri chart dengan fallback. */
function chartColor(index) {
  const fallbacks = ['#2563eb', '#16a34a', '#f59e0b', '#dc2626', '#7c3aed'];
  const root = document.querySelector('.module-dashboard-vendor');
  const token = root ? getComputedStyle(root).getPropertyValue(`--dv-chart-${index + 1}`).trim() : '';
  return token || fallbacks[index % fallbacks.length];
}

/** Opsi dasar ApexCharts yang mengikuti tema dan mematikan toolbar. */
function baseChart(type = 'bar') {
  return {
    chart: { type, fontFamily: 'inherit', toolbar: { show: false }, background: 'transparent' },
    theme: { mode: document.documentElement.classList.contains('p-dark') ? 'dark' : 'light' },
    colors: [0, 1, 2, 3, 4].map(chartColor),
    dataLabels: { enabled: false },
    legend: { position: 'bottom', fontSize: '12px' },
    noData: { text: 'Belum ada data' },
    tooltip: { theme: document.documentElement.classList.contains('p-dark') ? 'dark' : 'light' },
  };
}

/** Seri donut klasifikasi usaha. */
const klasifikasiChart = computed(() => ({
  series: (summary.value?.donut_klasifikasi ?? []).map((row) => row.jumlah),
  options: { ...baseChart('donut'), labels: (summary.value?.donut_klasifikasi ?? []).map((row) => row.label) },
}));
/** Seri donut status penyedia. */
const statusChart = computed(() => ({
  series: (summary.value?.donut_status ?? []).map((row) => row.jumlah),
  options: {
    ...baseChart('donut'),
    labels: (summary.value?.donut_status ?? []).map((row) => row.label),
    colors: ['#2563eb', '#dc2626', '#16a34a', '#7c3aed'],
  },
}));
/** Kalimat jumlah berkas yang berakhir dalam 90 hari. */
const catatanDokumenHabis = computed(() => {
  const n = summary.value?.peringatan?.dokumen_habis ?? 0;
  return `${n} berkas sertifikasi/perizinan berakhir dalam 90 hari dan perlu pemantauan administrasi.`;
});

/** Batang registrasi dan garis penyedia yang sudah aktif pada bulan yang sama. */
const trendChart = computed(() => {
  const rows = summary.value?.tren_daftar ?? [];
  const base = baseChart('line');
  return {
    series: [
      { name: 'Registrasi', type: 'column', data: rows.map((row) => row.jumlah) },
      { name: 'Aktif', type: 'line', data: rows.map((row) => row.aktif ?? 0) },
    ],
    options: {
      ...base,
      colors: ['#2563eb', '#14b8a6'],
      stroke: { width: [0, 3], curve: 'smooth' },
      plotOptions: { bar: { columnWidth: '48%', borderRadius: 3 } },
      markers: { size: [0, 4] },
      xaxis: { categories: rows.map((row) => row.bulan) },
      yaxis: { min: 0, forceNiceScale: true, title: { text: 'Penyedia' } },
    },
  };
});
/** Batang bertumpuk kelengkapan lima dokumen administrasi. */
const dokumenLengkapChart = computed(() => {
  const rows = summary.value?.dokumen_lengkap ?? [];
  const base = baseChart('bar');
  return {
    series: [
      { name: 'Lengkap', data: rows.map((row) => row.lengkap) },
      { name: 'Belum lengkap', data: rows.map((row) => row.belum) },
    ],
    options: {
      ...base,
      chart: { ...base.chart, stacked: true },
      colors: ['#14b8a6', '#dbe4ee'],
      plotOptions: { bar: { horizontal: true, borderRadius: 3, barHeight: '58%' } },
      xaxis: { categories: rows.map((row) => row.label) },
    },
  };
});
/** Batang horizontal kategori barang dan jasa. */
const bidangChart = computed(() => {
  const rows = summary.value?.bidang_usaha ?? [];
  const base = baseChart('bar');
  return {
    series: [{ name: 'Penyedia', data: rows.map((row) => row.jumlah) }],
    options: {
      ...base,
      colors: ['#2563eb', '#3b82f6', '#14b8a6', '#2dd4bf', '#60a5fa', '#93c5fd', '#0f766e', '#38bdf8'],
      plotOptions: { bar: { horizontal: true, distributed: true, borderRadius: 4, barHeight: '62%' } },
      legend: { show: false },
      xaxis: { categories: rows.map((row) => row.label) },
    },
  };
});
/** Kolom jumlah penyedia per kode KBLI pada halaman yang sedang dibuka. */
const kbliChart = computed(() => {
  const rows = summary.value?.kbli?.rows ?? [];
  const base = baseChart('bar');
  return {
    series: [{ name: 'Penyedia', data: rows.map((row) => row.jumlah) }],
    options: {
      ...base,
      colors: ['#2563eb'],
      plotOptions: { bar: { columnWidth: '48%', borderRadius: 3 } },
      legend: { show: false },
      xaxis: {
        categories: rows.map((row) => row.kode),
        labels: { rotate: -35, hideOverlappingLabels: false },
      },
      tooltip: {
        ...base.tooltip,
        x: {
          formatter: (_value, opts) => {
            const row = rows[opts?.dataPointIndex ?? -1];
            return row ? `${row.kode} · ${row.nama}` : String(_value ?? '');
          },
        },
      },
    },
  };
});
/** Donut bentuk badan usaha. */
const badanChart = computed(() => donutSeries(summary.value?.badan_usaha ?? []));
/** Donut kanal pendaftaran. */
const kanalChart = computed(() => donutSeries(summary.value?.kanal_daftar ?? []));
/** Kolom bertumpuk dokumen yang berakhir dalam 90 hari. */
const jatuhTempoChart = computed(() => {
  const seri = summary.value?.dokumen_jatuh_tempo?.seri ?? [];
  const base = baseChart('bar');
  return {
    series: seri.map((row) => ({ name: row.label, data: row.data })),
    options: {
      ...base,
      chart: { ...base.chart, stacked: true },
      colors: ['#2563eb', '#14b8a6', '#93c5fd', '#a78bfa'],
      plotOptions: { bar: { columnWidth: '42%', borderRadius: 3 } },
      xaxis: { categories: ['0–30 hari', '31–60 hari', '61–90 hari'] },
    },
  };
});
/** Kolom usia antrean verifikasi. */
const antreanChart = computed(() => {
  const rows = summary.value?.antrean_verifikasi ?? [];
  const base = baseChart('bar');
  return {
    series: [{ name: 'Penyedia', data: rows.map((row) => row.jumlah) }],
    options: {
      ...base,
      colors: ['#14b8a6', '#93c5fd', '#2563eb', '#f59e0b'],
      plotOptions: { bar: { distributed: true, columnWidth: '46%', borderRadius: 3 } },
      legend: { show: false },
      xaxis: { categories: rows.map((row) => row.label) },
    },
  };
});
/** Opsi donut berlubang untuk komposisi. */
function donutSeries(rows) {
  const base = baseChart('donut');
  return {
    series: rows.map((row) => row.jumlah),
    options: {
      ...base,
      labels: rows.map((row) => row.label),
      colors: ['#2563eb', '#14b8a6', '#60a5fa', '#a78bfa', '#f59e0b', '#94a3b8'],
      plotOptions: { pie: { donut: { size: '64%' } } },
    },
  };
}

/** Seri batang jumlah penyedia per provinsi. */
const provinsiChart = computed(() => {
  const data = (summary.value?.provinsi ?? []).slice(0, 12);
  return {
    series: [{ name: 'Penyedia', data: data.map((row) => row.jumlah) }],
    options: {
      ...baseChart('bar'),
      plotOptions: { bar: { horizontal: true, borderRadius: 4 } },
      xaxis: { categories: data.map((row) => row.label) },
    },
  };
});
/** Catatan status di bawah donut status. */
const catatanStatus = computed(() => {
  const kartu = summary.value?.kartu;
  if (!kartu?.total) return 'Belum ada penyedia pada filter ini.';
  const lines = [`${kartu.terverifikasi} dari ${kartu.total} penyedia berstatus aktif (${kartu.persen?.terverifikasi ?? 0}%).`];
  if (kartu.dalam_verifikasi > 0) lines.push(`${kartu.dalam_verifikasi} penyedia masih dalam onboarding atau verifikasi.`);
  if (kartu.blacklist > 0) lines.push(`${kartu.blacklist} penyedia tercatat dalam blacklist yang masih berlaku.`);
  return lines.join(' ');
});
/** Catatan klasifikasi di bawah donut usaha — bukan kalimat tren. */
const catatanKlasifikasi = computed(() => {
  const rows = (summary.value?.donut_klasifikasi ?? []).filter((row) => Number(row.jumlah) > 0);
  if (!rows.length) return 'Belum ada kelompok usaha pada filter ini.';
  const top = rows.reduce((best, row) => (Number(row.jumlah) > Number(best.jumlah) ? row : best));
  return `Kelompok usaha terbanyak adalah ${top.label} (${top.jumlah} penyedia).`;
});
/** Kalimat kategori dengan jumlah terbesar dan bagiannya dari total. */
function kalimatTerbanyak(rows, kosong, sebutan) {
  const isi = (rows ?? []).filter((row) => Number(row.jumlah) > 0);
  if (!isi.length) return kosong;
  const top = isi.reduce((best, row) => (Number(row.jumlah) > Number(best.jumlah) ? row : best));
  const total = isi.reduce((sum, row) => sum + Number(row.jumlah), 0);
  const persen = total > 0 ? Math.round((Number(top.jumlah) / total) * 100) : 0;
  return `${sebutan} terbanyak adalah ${top.label} (${top.jumlah} penyedia, ${persen}%).`;
}

/** Catatan kanal di bawah donut pendaftaran. */
const catatanKanal = computed(() => {
  const rows = (summary.value?.kanal_daftar ?? []).filter((row) => Number(row.jumlah) > 0);
  if (!rows.length) return 'Belum ada kanal pendaftaran pada filter ini.';
  const top = rows.reduce((best, row) => (Number(row.jumlah) > Number(best.jumlah) ? row : best));
  const total = rows.reduce((sum, row) => sum + Number(row.jumlah), 0);
  const persen = total > 0 ? Math.round((Number(top.jumlah) / total) * 100) : 0;
  return `Kanal terbanyak adalah ${top.label} (${top.jumlah} penyedia, ${persen}%).`;
});
/** Catatan kategori di bawah distribusi bidang usaha. */
const catatanBidang = computed(() => kalimatTerbanyak(
  summary.value?.bidang_usaha,
  'Belum ada kategori barang dan jasa pada filter ini.',
  'Kategori',
));
/** Catatan bentuk badan di bawah donut jenis badan usaha. */
const catatanBadan = computed(() => kalimatTerbanyak(
  summary.value?.badan_usaha,
  'Belum ada bentuk badan usaha pada filter ini.',
  'Bentuk badan',
));
/** Catatan puncak pendaftaran dan aktivasi di bawah grafik tren. */
const catatanTren = computed(() => {
  const rows = summary.value?.tren_daftar ?? [];
  const puncak = summary.value?.tren_puncak;
  if (!puncak?.jumlah) return 'Belum ada pendaftaran pada tahun ini.';
  const aktifPuncak = rows.reduce((best, row) => (Number(row.aktif ?? 0) > Number(best?.aktif ?? 0) ? row : best), null);
  const kalimat = [`Puncak pendaftaran pada ${puncak.bulan} (${puncak.jumlah} penyedia).`];
  if (aktifPuncak && Number(aktifPuncak.aktif) > 0) {
    kalimat.push(`Puncak aktivasi pada ${aktifPuncak.bulan} (${aktifPuncak.aktif} penyedia berstatus aktif).`);
  }
  return kalimat.join(' ');
});

/** Muat opsi filter dashboard. */
async function loadOptions() {
  if (!can('data_list')) return;
  const res = await module(MODULE_ID, 'data', 'list', requestPayload());
  options.value = res.result ?? options.value;
  const years = (options.value.tahun ?? []).map(Number);
  if (years.length && !years.includes(Number(filter.tahun))) filter.tahun = years[0];
}

/** Muat KPI, chart, peta, dan daftar pendek. */
async function loadSummary() {
  if (!can('stats_summary')) return;
  const res = await module(MODULE_ID, 'stats', 'summary', requestPayload({ kbli_page: kbliPage.value, kbli_limit: 12 }));
  summary.value = res.result ?? null;
}

/** Muat 10 penyedia dengan tanggal daftar paling baru. */
async function loadVendorList() {
  if (!can('list_vendor')) return;
  tableLoading.value = true;
  try {
    const res = await module(MODULE_ID, 'list', 'vendor', requestPayload({
      page: 1,
      limit: 10,
      sort_field: 'created_at',
      sort_order: 'desc',
    }));
    const list = Array.isArray(res.result) ? res.result : (res.result?.result ?? []);
    rows.value = list.slice(0, 10);
  } finally {
    tableLoading.value = false;
  }
}

/** Muat semua bagian dashboard yang diizinkan. */
async function loadDashboard({ includeOptions = false } = {}) {
  if (!can('data_list') && !can('stats_summary') && !can('list_vendor')) {
    pageError.value = 'Anda tidak memiliki izin untuk melihat statistik penyedia.';
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    if (includeOptions) await loadOptions();
    await Promise.all([loadSummary(), loadVendorList()]);
  } catch (error) {
    pageError.value = formatUserFacingError(error);
  } finally {
    loading.value = false;
  }
}

/** Terapkan filter dan muat ulang dashboard. */
function applyFilters() {
  kbliPage.value = 1;
  void loadDashboard();
}

/** Salin filter aktif ke dialog. */
function openFilterDialog() {
  filterDraft.status = filter.status;
  filterDraft.klasifikasi = filter.klasifikasi;
  filterDraft.provinsi = filter.provinsi;
  filterDraft.tipe = filter.tipe;
  filterDraft.tgl_from = filter.tgl_from ? new Date(filter.tgl_from) : null;
  filterDraft.tgl_to = filter.tgl_to ? new Date(filter.tgl_to) : null;
  filterDraft.tahun = Number(filter.tahun) || new Date().getFullYear();
  filterOpen.value = true;
}

/** Terapkan isian dialog, lalu muat ulang statistik. */
function applyFilterDialog() {
  filter.status = filterDraft.status || '';
  filter.klasifikasi = filterDraft.klasifikasi || '';
  filter.provinsi = filterDraft.provinsi || '';
  filter.tipe = filterDraft.tipe || '';
  filter.tgl_from = filterDraft.tgl_from;
  filter.tgl_to = filterDraft.tgl_to;
  filter.tahun = Number(filterDraft.tahun) || new Date().getFullYear();
  filterOpen.value = false;
  applyFilters();
}

/** Reset seluruh filter populasi, termasuk kata kunci. */
function resetFilters() {
  Object.assign(filter, {
    q: '',
    status: '',
    klasifikasi: '',
    provinsi: '',
    tipe: '',
    tgl_from: null,
    tgl_to: null,
    tahun: new Date().getFullYear(),
  });
  filterOpen.value = false;
  applyFilters();
}

/** Pindah halaman bidang usaha di dalam ringkasan. */
function changeKbliPage(delta) {
  const pages = Math.max(Math.ceil(Number(summary.value?.kbli?.total ?? 0) / Number(summary.value?.kbli?.limit ?? 12)), 1);
  kbliPage.value = Math.min(Math.max(kbliPage.value + delta, 1), pages);
  void loadSummary();
}

/** Buka modul staf vendor dengan pola deep-link yang dipakai UI vendor saat ini. */
function openVendor(row) {
  const vendorId = String(row?.vendor_id ?? '').trim();
  if (!vendorId) return;
  void modulesStore.openModule(
    { module_id: 'vendor', name: 'Manajemen Penyedia', icon: 'ti ti-building' },
    false,
    { vendor_id: vendorId, from_module_id: MODULE_ID },
    true,
  );
}

/** Dua huruf inisial nama, melewati awalan PT atau CV. */
function vendorInitials(name) {
  const skip = new Set(['pt', 'cv', 'ud', 'fa', 'pd']);
  const parts = String(name ?? '')
    .trim()
    .split(/\s+/)
    .filter((word) => word && !skip.has(word.toLowerCase().replace(/\./g, '')));
  const first = parts[0]?.[0] ?? '';
  const second = parts[1]?.[0] ?? parts[0]?.[1] ?? '';
  return `${first}${second}`.toUpperCase() || '—';
}

/** Nada warna pil status pada daftar. */
function statusTone(label) {
  if (label === 'Terverifikasi') return 'ok';
  if (label === 'Menunggu' || label === 'Draf') return 'info';
  if (label === 'Ditolak' || label === 'Daftar hitam') return 'danger';
  return 'muted';
}

/** Label persen kartu yang aman saat penyebut nol. */
function percentLabel(value) {
  return value == null ? '—' : `${value}% dari total`;
}

watch(dataSource, () => {
  kbliPage.value = 1;
  if (workContextReady.value) void loadDashboard({ includeOptions: true });
});

onMounted(async () => {
  await loadInstansiOptions();
  if (workContextReady.value) {
    void loadDashboard({ includeOptions: true });
  } else if (workContextError.value) {
    pageError.value = workContextError.value;
  }
});

watch(workContextReady, (ready) => {
  if (ready) void loadDashboard({ includeOptions: true });
});
</script>

<template>
  <div class="module-dashboard-vendor">
    <main class="dv-scroll">
      <nav v-if="breadcrumbCurrent" class="dv-crumbs" aria-label="Breadcrumb">
        <i class="pi pi-home" aria-hidden="true" />
        <template v-if="breadcrumbGroup">
          <i class="pi pi-angle-right" aria-hidden="true" />
          <span>{{ breadcrumbGroup }}</span>
        </template>
        <span class="dv-crumbs-sep">/</span>
        <strong>{{ breadcrumbCurrent }}</strong>
      </nav>

      <header class="dv-head">
        <div class="min-w-0">
          <h1 class="dv-title">{{ moduleTitle }}</h1>
        </div>
        <div class="dv-head-actions">
          <Select
            v-if="needsInstansiPicker"
            :model-value="activeInstansiId"
            :options="instansiSelectOptions"
            option-label="label"
            option-value="instansi_id"
            size="small"
            placeholder="Instansi"
            class="dv-jabatan-select"
            aria-label="Instansi aktif"
            @update:model-value="onInstansiChange"
          />
          <span
            class="dv-mode"
            :class="isDummyActive || summary?.is_dummy ? 'dv-mode--demo' : 'dv-mode--live'"
            role="status"
          >
            <span class="dv-mode-lamp" aria-hidden="true" />
            {{ isDummyActive || summary?.is_dummy ? 'DATA DEMO' : 'REAL-TIME' }}
          </span>
          <SelectButton
            v-if="dummySelectable"
            v-model="dataSource"
            :options="sourceOptions"
            option-label="label"
            option-value="value"
            size="small"
          />
          <Button severity="secondary" outlined size="small" aria-haspopup="dialog" @click="openFilterDialog">
            <i class="pi pi-filter" aria-hidden="true" />
            <span>Filter</span>
            <span v-if="activeFilterCount" class="dv-filter-count">{{ activeFilterCount }}</span>
          </Button>
          <Button icon="pi pi-refresh" severity="secondary" outlined size="small" aria-label="Muat ulang dashboard" :loading="loading" @click="loadDashboard()" />
        </div>
      </header>

      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

      <div v-if="loading && !summary" class="dv-loading"><ProgressSpinner /></div>

      <template v-else-if="summary">
        <section class="dv-kpi-grid" aria-label="Ringkasan populasi penyedia">
          <article class="dv-kpi-card dv-kpi-card--info">
            <span class="dv-kpi-icon" aria-hidden="true"><i class="pi pi-users" /></span>
            <span class="dv-kpi-label">Total penyedia</span>
            <strong class="dv-kpi-value">{{ summary.kartu.total }}</strong>
            <small>Populasi pada filter non-status</small>
          </article>
          <article class="dv-kpi-card dv-kpi-card--success">
            <span class="dv-kpi-icon" aria-hidden="true"><i class="pi pi-verified" /></span>
            <span class="dv-kpi-label">Aktif</span>
            <strong class="dv-kpi-value">{{ summary.kartu.terverifikasi }}</strong>
            <small>{{ percentLabel(summary.kartu.persen.terverifikasi) }}</small>
          </article>
          <article class="dv-kpi-card dv-kpi-card--warn">
            <span class="dv-kpi-icon" aria-hidden="true"><i class="pi pi-clock" /></span>
            <span class="dv-kpi-label">Onboarding / Verifikasi</span>
            <strong class="dv-kpi-value">{{ summary.kartu.dalam_verifikasi }}</strong>
            <small>{{ percentLabel(summary.kartu.persen.dalam_verifikasi) }}</small>
          </article>
          <article class="dv-kpi-card dv-kpi-card--muted">
            <span class="dv-kpi-icon" aria-hidden="true"><i class="pi pi-pause-circle" /></span>
            <span class="dv-kpi-label">Nonaktif</span>
            <strong class="dv-kpi-value">{{ summary.kartu.nonaktif }}</strong>
            <small>{{ percentLabel(summary.kartu.persen.nonaktif) }}</small>
          </article>
          <article class="dv-kpi-card dv-kpi-card--danger">
            <span class="dv-kpi-icon" aria-hidden="true"><i class="pi pi-ban" /></span>
            <span class="dv-kpi-label">Blacklist</span>
            <strong class="dv-kpi-value">{{ summary.kartu.blacklist }}</strong>
            <small>{{ percentLabel(summary.kartu.persen.blacklist) }}</small>
          </article>
        </section>

        <section class="dv-alert-grid" aria-label="Perhatian administrasi">
          <article class="dv-alert dv-alert--warn">
            <span class="dv-alert-icon" aria-hidden="true"><i class="pi pi-exclamation-triangle" /></span>
            <div>
              <strong>Dokumen mendekati masa berlaku akhir</strong>
              <p>{{ catatanDokumenHabis }}</p>
            </div>
            <b>{{ summary.peringatan?.dokumen_habis ?? 0 }}</b>
          </article>
          <article class="dv-alert dv-alert--info">
            <span class="dv-alert-icon" aria-hidden="true"><i class="pi pi-clipboard" /></span>
            <div>
              <strong>Antrean verifikasi</strong>
              <p>Menunggu pemeriksaan</p>
            </div>
            <b>{{ summary.peringatan?.antrean ?? 0 }}</b>
          </article>
          <article class="dv-alert dv-alert--mint">
            <span class="dv-alert-icon" aria-hidden="true"><i class="pi pi-pencil" /></span>
            <div>
              <strong>Perbaikan data</strong>
              <p>Menunggu penyedia</p>
            </div>
            <b>{{ summary.peringatan?.perbaikan ?? 0 }}</b>
          </article>
        </section>

        <header class="dv-section-head">
          <h2>Registrasi &amp; Onboarding</h2>
          <span>Pertumbuhan dan tahapan pendaftaran</span>
        </header>
        <section class="dv-chart-grid">
          <article class="dv-card dv-card--wide">
            <header>
              <div><h2>Tren registrasi dan aktivasi {{ filter.tahun }}</h2><p>Penyedia terdaftar dan berstatus aktif menurut bulan registrasi</p></div>
              <span class="dv-badge">Bulanan</span>
            </header>
            <VueApexCharts type="line" height="250" :options="trendChart.options" :series="trendChart.series" />
            <p class="dv-chart-note">{{ catatanTren }}</p>
            <footer class="dv-chart-foot">
              <span>Aktif = status administrasi vendor, bukan penilaian kinerja</span>
              <strong>{{ summary.populasi ?? 0 }} penyedia pada filter</strong>
            </footer>
          </article>
          <article class="dv-card">
            <header>
              <div><h2>Kanal pendaftaran</h2><p>Asal proses pendaftaran penyedia</p></div>
              <span class="dv-badge">Sumber</span>
            </header>
            <VueApexCharts v-if="summary.kanal_daftar?.length" type="donut" height="250" :options="kanalChart.options" :series="kanalChart.series" />
            <p v-if="summary.kanal_daftar?.length" class="dv-chart-note">{{ catatanKanal }}</p>
            <p v-else class="dv-empty">Belum ada kanal pendaftaran pada filter ini.</p>
          </article>
          <article class="dv-card">
            <header><div><h2>Status penyedia</h2><p>Komposisi status pada filter yang sedang dipakai</p></div></header>
            <VueApexCharts type="donut" height="250" :options="statusChart.options" :series="statusChart.series" />
            <p class="dv-chart-note">{{ catatanStatus }}</p>
          </article>
        </section>

        <header class="dv-section-head">
          <h2>Sebaran wilayah</h2>
          <span>Lokasi penyedia</span>
        </header>
        <section class="dv-pair-grid dv-sebaran-grid">
          <article class="dv-card">
            <header><div><h2>Sebaran provinsi</h2><p>12 provinsi dengan populasi terbesar</p></div></header>
            <VueApexCharts type="bar" height="400" :options="provinsiChart.options" :series="provinsiChart.series" />
          </article>
          <article class="dv-card">
            <header><div><h2>Peta sebaran penyedia</h2><p>{{ summary.peta.tanpa_koordinat }} penyedia tanpa koordinat</p></div></header>
            <VendorSebaranMap v-if="summary.peta.titik?.length" :points="summary.peta.titik" @open="openVendor" />
            <p v-else class="dv-empty">Belum ada pasangan koordinat yang dapat ditampilkan.</p>
          </article>
        </section>

        <header class="dv-section-head">
          <h2>Profil penyedia</h2>
          <span>Klasifikasi, bidang usaha, dan KBLI</span>
        </header>
        <section class="dv-profil-row">
          <article class="dv-card">
            <header><div><h2>Klasifikasi usaha</h2><p>Komposisi skala penyedia</p></div></header>
            <VueApexCharts type="donut" height="260" :options="klasifikasiChart.options" :series="klasifikasiChart.series" />
            <p class="dv-chart-note">{{ catatanKlasifikasi }}</p>
          </article>
          <article class="dv-card">
            <header>
              <div><h2>Distribusi bidang usaha</h2><p>Klasifikasi utama berdasarkan jenis barang dan jasa</p></div>
              <span class="dv-badge">Kategori</span>
            </header>
            <VueApexCharts v-if="summary.bidang_usaha?.length" type="bar" height="260" :options="bidangChart.options" :series="bidangChart.series" />
            <p v-if="summary.bidang_usaha?.length" class="dv-chart-note">{{ catatanBidang }}</p>
            <p v-else class="dv-empty">Belum ada kategori barang dan jasa pada filter ini.</p>
          </article>
          <article class="dv-card">
            <header>
              <div><h2>Jenis badan usaha</h2><p>Komposisi bentuk badan usaha penyedia</p></div>
              <span class="dv-badge">Legal entity</span>
            </header>
            <VueApexCharts v-if="summary.badan_usaha?.length" type="donut" height="260" :options="badanChart.options" :series="badanChart.series" />
            <p v-if="summary.badan_usaha?.length" class="dv-chart-note">{{ catatanBadan }}</p>
            <p v-else class="dv-empty">Belum ada bentuk badan usaha pada filter ini.</p>
          </article>
        </section>
        <section class="dv-chart-grid">
          <article class="dv-card dv-card--full">
            <header>
              <div><h2>Bidang usaha</h2><p>KBLI yang digunakan populasi penyedia</p></div>
              <span class="dv-pager">
                <Button icon="pi pi-chevron-left" text rounded size="small" aria-label="Bidang usaha sebelumnya" :disabled="kbliPage <= 1" @click="changeKbliPage(-1)" />
                <small>{{ summary.kbli.page }} / {{ Math.max(Math.ceil(summary.kbli.total / summary.kbli.limit), 1) }}</small>
                <Button icon="pi pi-chevron-right" text rounded size="small" aria-label="Bidang usaha berikutnya" :disabled="summary.kbli.page * summary.kbli.limit >= summary.kbli.total" @click="changeKbliPage(1)" />
              </span>
            </header>
            <VueApexCharts v-if="summary.kbli.rows?.length" type="bar" height="280" :options="kbliChart.options" :series="kbliChart.series" />
            <p v-else class="dv-empty">Belum ada bidang usaha pada filter ini.</p>
          </article>
        </section>

        <header class="dv-section-head">
          <h2>Monitoring administrasi dan legalitas</h2>
          <span>Kelengkapan dokumen dan pengendalian masa berlaku</span>
        </header>
        <section class="dv-admin-row">
          <article class="dv-card">
            <header>
              <div><h2>Kelengkapan dokumen administrasi</h2><p>Dokumen tercatat lengkap vs perlu dilengkapi (berdasarkan jenis)</p></div>
              <span class="dv-badge">Dokumen</span>
            </header>
            <VueApexCharts type="bar" height="260" :options="dokumenLengkapChart.options" :series="dokumenLengkapChart.series" />
          </article>
          <article class="dv-card">
            <header>
              <div><h2>Dokumen akan berakhir</h2><p>Proyeksi sertifikasi dan perizinan dalam 0–90 hari</p></div>
              <span class="dv-badge">90 hari</span>
            </header>
            <VueApexCharts type="bar" height="260" :options="jatuhTempoChart.options" :series="jatuhTempoChart.series" />
          </article>
          <article class="dv-card">
            <header>
              <div><h2>Usia antrean verifikasi</h2><p>Distribusi lama antrean sejak berkas diajukan</p></div>
              <span class="dv-badge">Backlog</span>
            </header>
            <VueApexCharts type="bar" height="260" :options="antreanChart.options" :series="antreanChart.series" />
          </article>
        </section>

        <header class="dv-section-head">
          <h2>Daftar penyedia</h2>
          <span>10 pendaftaran terbaru</span>
        </header>
        <article class="dv-card dv-vendor-card">
          <DataTable
            class="dv-vendor-table"
            :value="rows"
            data-key="vendor_id"
            :loading="tableLoading"
            size="small"
          >
            <Column field="nama" header="Nama Penyedia">
              <template #body="{ data }">
                <div class="dv-vendor">
                  <span class="dv-vendor-mark" aria-hidden="true">{{ vendorInitials(data.nama) }}</span>
                  <span>
                    <strong>{{ data.nama }}</strong>
                    <small>{{ data.kode }}</small>
                  </span>
                </div>
              </template>
            </Column>
            <Column field="klasifikasi" header="Klasifikasi" />
            <Column field="provinsi" header="Domisili" />
            <Column field="dibuat" header="Tgl Registrasi">
              <template #body="{ data }">{{ formatDate(data.dibuat, 'DM3Y') }}</template>
            </Column>
            <Column field="status" header="Status">
              <template #body="{ data }">
                <span class="dv-status" :class="`dv-status--${statusTone(data.status)}`"><i aria-hidden="true" />{{ data.status }}</span>
              </template>
            </Column>
            <Column header="Aksi">
              <template #body="{ data }">
                <button type="button" class="dv-detail" @click="openVendor(data)">Lihat Detail</button>
              </template>
            </Column>
            <template #empty><div class="dv-empty">Tidak ada penyedia yang sesuai filter.</div></template>
          </DataTable>
        </article>
      </template>
    </main>

    <AppModalDialog
      v-model:visible="filterOpen"
      dialog-class="dv-filter-dialog"
      variant="primary"
      icon="pi pi-filter"
      title="Filter penyedia"
      subtitle="Saring populasi pada statistik dan daftar"
      size="form"
    >
      <div class="dv-filter-grid">
        <div class="dv-field">
          <label for="dv-f-status">Status</label>
          <Select v-model="filterDraft.status" input-id="dv-f-status" :options="statusOptions" option-label="label" option-value="value" placeholder="Semua status" show-clear size="small" />
        </div>
        <div class="dv-field">
          <label for="dv-f-klasifikasi">Klasifikasi usaha</label>
          <Select v-model="filterDraft.klasifikasi" input-id="dv-f-klasifikasi" :options="klasifikasiOptions" option-label="label" option-value="value" placeholder="Semua klasifikasi" show-clear size="small" />
        </div>
        <div class="dv-field">
          <label for="dv-f-provinsi">Provinsi</label>
          <Select v-model="filterDraft.provinsi" input-id="dv-f-provinsi" :options="provinsiOptions" option-label="label" option-value="value" placeholder="Semua provinsi" filter show-clear size="small" />
        </div>
        <div class="dv-field">
          <label for="dv-f-tipe">Tipe</label>
          <Select v-model="filterDraft.tipe" input-id="dv-f-tipe" :options="tipeOptions" option-label="label" option-value="value" placeholder="Semua tipe" show-clear size="small" />
        </div>
        <div class="dv-field">
          <label for="dv-f-from">Terdaftar dari</label>
          <DatePicker v-model="filterDraft.tgl_from" input-id="dv-f-from" date-format="dd M yy" placeholder="Pilih tanggal" show-icon show-clear size="small" />
        </div>
        <div class="dv-field">
          <label for="dv-f-to">Terdaftar sampai</label>
          <DatePicker v-model="filterDraft.tgl_to" input-id="dv-f-to" date-format="dd M yy" placeholder="Pilih tanggal" show-icon show-clear size="small" />
        </div>
        <div class="dv-field">
          <label for="dv-f-tahun">Tahun tren pendaftaran</label>
          <Select v-model="filterDraft.tahun" input-id="dv-f-tahun" :options="tahunOptions" option-label="label" option-value="value" placeholder="Tahun" size="small" />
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
