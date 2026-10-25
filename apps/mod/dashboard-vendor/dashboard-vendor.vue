<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import VueApexCharts from 'vue3-apexcharts';
import Button from 'primevue/button';
import DataTable from 'primevue/datatable';
import Column from 'primevue/column';
import DatePicker from 'primevue/datepicker';
import InputText from 'primevue/inputtext';
import ProgressSpinner from 'primevue/progressspinner';
import Select from 'primevue/select';
import SelectButton from 'primevue/selectbutton';
import Tag from 'primevue/tag';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useFwDashboardSource } from '@/composables/useFwDashboardSource';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import './dashboard-vendor.css';

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'dashboard-vendor';
const { module } = useApi();
const { formatCurrency, formatDate, formatUserFacingError } = useUtils();
const { dataSource, sourceOptions, dummySelectable, isDummyActive, apiPayload } = useFwDashboardSource(MODULE_ID);
const modulesStore = useModulesStore();

/** Ringkasan populasi. */
const summary = ref(null);
/** Baris tabel penyedia. */
const rows = ref([]);
/** Total baris tabel. */
const total = ref(0);
/** Halaman tabel. */
const page = ref(1);
/** Muat halaman. */
const loading = ref(true);
/** Pesan galat halaman. */
const pageError = ref('');
/** Kata kunci cari. */
const keyword = ref('');
/** Status filter. */
const status = ref('');
/** Kelompok klasifikasi. */
const klasifikasi = ref('');
/** Provinsi. */
const provinsi = ref('');
/** Tipe badan atau perorangan. */
const tipe = ref('');
/** Awal periode daftar. */
const tglFrom = ref(null);
/** Akhir periode daftar. */
const tglTo = ref(null);
/** Tahun tren pendaftaran. */
const tahun = ref(new Date().getFullYear());

const statusOptions = [
  { label: 'Semua status', value: '' },
  { label: 'Draf', value: 'draft' },
  { label: 'Menunggu', value: 'pending' },
  { label: 'Terverifikasi', value: 'active' },
  { label: 'Ditolak', value: 'rejected' },
  { label: 'Daftar hitam', value: 'blacklisted' },
  { label: 'Nonaktif', value: 'deactivated' },
];
const klasOptions = [
  { label: 'Semua kelompok', value: '' },
  { label: 'Kecil', value: 'Kecil' },
  { label: 'Menengah', value: 'Menengah' },
  { label: 'Besar', value: 'Besar' },
  { label: 'Lainnya', value: 'Lainnya' },
];
const tipeOptions = [
  { label: 'Semua tipe', value: '' },
  { label: 'Badan usaha', value: 'badan' },
  { label: 'Perorangan', value: 'perorangan' },
];

/** Tanggal filter menjadi YYYY-MM-DD. */
function iso(v) {
  if (!v) return '';
  const d = v instanceof Date ? v : new Date(v);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

/** Body filter yang dikirim ke API. */
function filterBody() {
  return apiPayload({
    q: keyword.value.trim(),
    status: status.value,
    klasifikasi: klasifikasi.value,
    provinsi: provinsi.value,
    tipe: tipe.value,
    tgl_from: iso(tglFrom.value),
    tgl_to: iso(tglTo.value),
    tahun: tahun.value,
    page: page.value,
    limit: 10,
  });
}

const provinsiOptions = computed(() => [
  { label: 'Semua provinsi', value: '' },
  ...((summary.value?.opsi?.provinsi ?? []).map((p) => ({ label: p, value: p }))),
]);
const tahunOptions = computed(() => (summary.value?.opsi?.tahun ?? [tahun.value]).map((y) => ({ label: String(y), value: y })));

/** Opsi ApexCharts bersama. */
function baseChart() {
  return {
    chart: { fontFamily: 'inherit', toolbar: { show: false }, background: 'transparent' },
    theme: { mode: document.documentElement.classList.contains('p-dark') ? 'dark' : 'light' },
    dataLabels: { enabled: false },
    legend: { position: 'bottom' },
  };
}

const donutKlas = computed(() => ({
  series: (summary.value?.donut_klasifikasi ?? []).map((r) => r.jumlah),
  options: { ...baseChart(), labels: (summary.value?.donut_klasifikasi ?? []).map((r) => r.label) },
}));
const donutStatus = computed(() => ({
  series: (summary.value?.donut_status ?? []).map((r) => r.jumlah),
  options: { ...baseChart(), labels: (summary.value?.donut_status ?? []).map((r) => r.label) },
}));
const tren = computed(() => ({
  series: [{ name: 'Pendaftaran', data: (summary.value?.tren_daftar ?? []).map((r) => r.jumlah) }],
  options: { ...baseChart(), chart: { ...baseChart().chart, type: 'line' }, xaxis: { categories: (summary.value?.tren_daftar ?? []).map((r) => r.bulan) }, stroke: { curve: 'smooth', width: 2 } },
}));
const barProv = computed(() => ({
  series: [{ name: 'Penyedia', data: (summary.value?.provinsi ?? []).slice(0, 12).map((r) => r.jumlah) }],
  options: { ...baseChart(), chart: { ...baseChart().chart, type: 'bar' }, plotOptions: { bar: { horizontal: true } }, xaxis: { categories: (summary.value?.provinsi ?? []).slice(0, 12).map((r) => r.label) } },
}));

/** Muat ringkasan dan tabel. */
async function load() {
  pageError.value = '';
  loading.value = true;
  try {
    const body = filterBody();
    const [sum, list] = await Promise.all([
      module(MODULE_ID, 'stats', 'summary', body),
      module(MODULE_ID, 'list', 'vendor', body),
    ]);
    summary.value = sum?.result ?? null;
    const payload = list?.result;
    rows.value = Array.isArray(payload) ? payload : (payload?.result ?? []);
    total.value = Number(list?.total ?? payload?.total ?? 0);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Buka layar staf penyedia. */
function bukaPenyedia(row) {
  const id = String(row?.vendor_id ?? '').trim();
  if (!id) return;
  void modulesStore.openModule(
    { module_id: 'vendor', name: row.nama || 'Penyedia', icon: 'ti ti-building' },
    false,
    { vendor_id: id },
    true,
  );
}

/** Buka penilaian kinerja. */
function bukaKinerja() {
  void modulesStore.openModule(
    { module_id: 'contract-vendor-eval', name: 'Kinerja Penyedia', icon: 'ti ti-star' },
    false,
    {},
    false,
  );
}

/** Posisi titik pada kotak sebaran dari batas koordinat yang tampil. */
function titikStyle(titik) {
  const pts = summary.value?.peta?.titik ?? [];
  const lats = pts.map((p) => p.lat);
  const lngs = pts.map((p) => p.lng);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  const x = maxLng === minLng ? 50 : ((titik.lng - minLng) / (maxLng - minLng)) * 100;
  const y = maxLat === minLat ? 50 : (1 - (titik.lat - minLat) / (maxLat - minLat)) * 100;
  return { left: `${x}%`, top: `${y}%` };
}

watch(dataSource, () => { page.value = 1; void load(); });
watch([status, klasifikasi, provinsi, tipe, tahun], () => { page.value = 1; void load(); });

onMounted(load);
</script>

<template>
  <div class="module-dashboard-vendor">
    <div class="dv-scroll">
      <header class="dv-header">
        <div class="dv-header-title">
          <h1 class="dv-page-title">Manajemen Penyedia</h1>
          <p class="dv-page-subtitle">Populasi penyedia terdaftar pada organisasi Anda.</p>
        </div>
        <div class="dv-header-actions">
          <Tag v-if="isDummyActive || summary?.is_dummy" value="Data demo" severity="warn" />
          <SelectButton v-if="dummySelectable" v-model="dataSource" :options="sourceOptions" option-label="label" option-value="value" />
          <Button icon="pi pi-refresh" aria-label="Muat ulang" text @click="load" />
        </div>
      </header>

      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
      <div v-if="loading" class="dv-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>

      <template v-else-if="summary">
        <section class="dv-filters">
          <InputText v-model="keyword" placeholder="Cari nama atau kode" size="small" @keyup.enter="load" />
          <Select v-model="status" :options="statusOptions" option-label="label" option-value="value" placeholder="Semua status" size="small" />
          <Select v-model="klasifikasi" :options="klasOptions" option-label="label" option-value="value" placeholder="Semua kelompok" size="small" />
          <Select v-model="provinsi" :options="provinsiOptions" option-label="label" option-value="value" placeholder="Semua provinsi" size="small" />
          <Select v-model="tipe" :options="tipeOptions" option-label="label" option-value="value" placeholder="Semua tipe" size="small" />
          <DatePicker v-model="tglFrom" date-format="dd MM yy" placeholder="Dari" size="small" show-clear @update:model-value="load" />
          <DatePicker v-model="tglTo" date-format="dd MM yy" placeholder="Sampai" size="small" show-clear @update:model-value="load" />
          <Select v-model="tahun" :options="tahunOptions" option-label="label" option-value="value" size="small" />
        </section>

        <section class="dv-kpi-grid">
          <article class="dv-kpi-card"><span class="dv-kpi-label">Total</span><strong class="dv-kpi-value">{{ summary.kartu.total }}</strong></article>
          <article class="dv-kpi-card"><span class="dv-kpi-label">Terverifikasi</span><strong class="dv-kpi-value">{{ summary.kartu.terverifikasi }}</strong><span class="dv-kpi-caption">{{ summary.kartu.persen.terverifikasi ?? '—' }}%</span></article>
          <article class="dv-kpi-card"><span class="dv-kpi-label">Dalam verifikasi</span><strong class="dv-kpi-value">{{ summary.kartu.dalam_verifikasi }}</strong><span class="dv-kpi-caption">{{ summary.kartu.persen.dalam_verifikasi ?? '—' }}%</span></article>
          <article class="dv-kpi-card"><span class="dv-kpi-label">Nonaktif</span><strong class="dv-kpi-value">{{ summary.kartu.nonaktif }}</strong><span class="dv-kpi-caption">{{ summary.kartu.persen.nonaktif ?? '—' }}%</span></article>
          <article class="dv-kpi-card"><span class="dv-kpi-label">Daftar hitam</span><strong class="dv-kpi-value">{{ summary.kartu.blacklist }}</strong><span class="dv-kpi-caption">{{ summary.kartu.persen.blacklist ?? '—' }}%</span></article>
        </section>

        <p v-for="(kalimat, i) in summary.insight" :key="i" class="dv-insight">{{ kalimat }}</p>

        <section class="dv-charts">
          <article class="dv-card"><h2 class="dv-card-title">Kelompok usaha</h2><VueApexCharts type="donut" height="240" :options="donutKlas.options" :series="donutKlas.series" /></article>
          <article class="dv-card"><h2 class="dv-card-title">Status</h2><VueApexCharts type="donut" height="240" :options="donutStatus.options" :series="donutStatus.series" /></article>
          <article class="dv-card">
            <h2 class="dv-card-title">Pendaftaran {{ tahun }}</h2>
            <p v-if="summary.tren_puncak" class="dv-kpi-caption">Tertinggi pada {{ summary.tren_puncak.bulan }} ({{ summary.tren_puncak.jumlah }})</p>
            <VueApexCharts type="line" height="240" :options="tren.options" :series="tren.series" />
          </article>
          <article class="dv-card"><h2 class="dv-card-title">Provinsi</h2><VueApexCharts type="bar" height="240" :options="barProv.options" :series="barProv.series" /></article>
        </section>

        <section class="dv-charts">
          <article class="dv-card">
            <h2 class="dv-card-title">Nilai kontrak tertinggi</h2>
            <table class="dv-mini">
              <tbody>
                <tr v-for="r in summary.top_kontrak" :key="r.vendor_id">
                  <td><button type="button" class="dv-card-link" @click="bukaPenyedia(r)">{{ r.nama }}</button></td>
                  <td>{{ r.jumlah }} kontrak</td>
                  <td>{{ formatCurrency(r.nilai) }}</td>
                </tr>
              </tbody>
            </table>
          </article>
          <article v-if="summary.kinerja.tampil" class="dv-card">
            <header class="dv-card-head">
              <h2 class="dv-card-title">Kinerja</h2>
              <button type="button" class="dv-card-link" @click="bukaKinerja">Lihat penilaian</button>
            </header>
            <VueApexCharts type="donut" height="200" :options="{ ...baseChart(), labels: summary.kinerja.donut.map((d) => d.label) }" :series="summary.kinerja.donut.map((d) => d.jumlah)" />
            <p v-for="r in summary.kinerja.top" :key="r.vendor_id">{{ r.nama }} · {{ r.predikat }} ({{ r.skor }})</p>
          </article>
          <article class="dv-card">
            <h2 class="dv-card-title">Sebaran · {{ summary.peta.tanpa_koordinat }} tanpa koordinat</h2>
            <div class="dv-map">
              <button
                v-for="t in summary.peta.titik"
                :key="t.vendor_id"
                type="button"
                class="dv-map-dot"
                :style="titikStyle(t)"
                :title="`${t.nama} · ${t.predikat || 'Belum dinilai'}`"
                @click="bukaPenyedia(t)"
              />
            </div>
          </article>
        </section>

        <section class="dv-charts">
          <article class="dv-card">
            <h2 class="dv-card-title">Bidang usaha</h2>
            <table class="dv-mini">
              <tbody>
                <tr v-for="r in summary.kbli.rows" :key="r.kode"><td>{{ r.kode }}</td><td>{{ r.nama }}</td><td>{{ r.jumlah }}</td></tr>
              </tbody>
            </table>
          </article>
          <article class="dv-card">
            <h2 class="dv-card-title">Terbaru</h2>
            <p v-for="r in summary.terbaru" :key="r.vendor_id"><button type="button" class="dv-card-link" @click="bukaPenyedia(r)">{{ r.nama }}</button> · {{ r.status }}</p>
          </article>
          <article class="dv-card">
            <h2 class="dv-card-title">Aktivitas</h2>
            <p v-for="(r, i) in summary.aktivitas" :key="i">{{ r.vendor_nama }} — {{ r.kejadian }} <span class="dv-kpi-caption">{{ formatDate(r.waktu, 'DM3Y') }}</span></p>
          </article>
        </section>

        <article class="dv-card">
          <h2 class="dv-card-title">Transaksi</h2>
          <table class="dv-mini">
            <thead><tr><th>Penyedia</th><th>Kontrak</th><th>Nilai</th><th>Predikat</th></tr></thead>
            <tbody>
              <tr v-for="r in summary.transaksi" :key="r.vendor_id">
                <td><button type="button" class="dv-card-link" @click="bukaPenyedia(r)">{{ r.nama }}</button></td>
                <td>{{ r.jumlah }}</td>
                <td>{{ formatCurrency(r.nilai) }}</td>
                <td>{{ r.predikat || 'Belum dinilai' }}</td>
              </tr>
            </tbody>
          </table>
        </article>

        <article class="dv-card">
          <h2 class="dv-card-title">Daftar penyedia</h2>
          <DataTable :value="rows" size="small" lazy :paginator="true" :rows="10" :total-records="total" :first="(page - 1) * 10" @page="(e) => { page = e.page + 1; load(); }">
            <Column field="kode" header="Kode" />
            <Column field="nama" header="Nama">
              <template #body="{ data }"><button type="button" class="dv-card-link" @click="bukaPenyedia(data)">{{ data.nama }}</button></template>
            </Column>
            <Column field="tipe" header="Tipe" />
            <Column field="provinsi" header="Provinsi" />
            <Column field="status" header="Status" />
          </DataTable>
        </article>
      </template>
    </div>
  </div>
</template>
