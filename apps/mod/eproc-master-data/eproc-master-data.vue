<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, ref } from 'vue';
import Tag from 'primevue/tag';
import Tab from 'primevue/tab';
import TabList from 'primevue/tablist';
import Tabs from 'primevue/tabs';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useUtils } from '@/composables/useUtils';
import CatalogPane from './components/CatalogPane.vue';
import PemetaanPane from './components/PemetaanPane.vue';
import ProfilEvaluasiPane from './components/ProfilEvaluasiPane.vue';
import './eproc-master-data.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'eproc-master-data';

// Dispatcher API modul ini
const { module } = useApi();
const { formatUserFacingError } = useUtils();

// ============================================================
// LOCAL STATE
// ============================================================
/** Tab aktif. */
const activeTab = ref('metode');
/** Error muat halaman. */
const pageError = ref('');
/** Ringkasan jumlah dari data_list. */
const summary = ref(null);
/** Kategori tahap (bukan daftar metode hardcoded). */
const tahapKategoriOptions = [
  { label: 'Inti', value: 'Inti' },
  { label: 'Pluggable', value: 'Pluggable' },
  { label: 'Konfigurabel', value: 'Konfigurabel' },
];

/** Kolom + form Metode. */
const metodeColumns = [
  { field: 'metode_kode', header: 'Kode', highlight: true },
  { field: 'metode_nama', header: 'Nama', highlight: true },
  { field: 'metode_urutan', header: 'Urutan', style: 'width: 5.5rem' },
  { field: 'evaluasi_metode_nama', header: 'Profil default' },
];
/** Field form metode. */
const metodeFields = [
  { key: 'metode_kode', label: 'Kode', required: true },
  { key: 'metode_nama', label: 'Nama', required: true },
  { key: 'metode_urutan', label: 'Urutan', type: 'number' },
  {
    key: 'evaluasi_metode_id',
    label: 'Profil evaluasi default',
    type: 'select',
    loadOption: 'evaluasi_metode',
    optionLabel: 'evaluasi_metode_nama',
    optionValue: 'evaluasi_metode_id',
    placeholder: 'Opsional',
    forDefaultProfil: true,
  },
  { key: 'metode_deskripsi', label: 'Deskripsi', type: 'textarea', full: true },
];
/** CRUD dokumen di tab Metode. */
const dokumenChild = {
  option: 'dokumen_metode',
  pk: 'dokumen_metode_id',
  fk: 'metode_id',
  title: 'Dokumen metode',
  parentLabel: 'metode_nama',
  addLabel: 'Tambah dokumen',
  columns: [
    { field: 'dokumen_metode_nama', header: 'Nama' },
    { field: 'dokumen_metode_wajib', header: 'Wajib', boolean: true },
  ],
  fields: [
    { key: 'dokumen_metode_nama', label: 'Nama dokumen', required: true },
    { key: 'dokumen_metode_wajib', label: 'Wajib dilampirkan', type: 'toggle' },
  ],
};

/** Kolom tahap. */
const tahapColumns = [
  { field: 'tahap_kode', header: 'Kode', highlight: true },
  { field: 'tahap_nama', header: 'Nama', highlight: true },
  { field: 'tahap_kategori', header: 'Kategori' },
];
/** Field form tahap. */
const tahapFields = [
  { key: 'tahap_kode', label: 'Kode', required: true },
  { key: 'tahap_nama', label: 'Nama', required: true },
  {
    key: 'tahap_kategori',
    label: 'Kategori',
    type: 'select',
    required: true,
    options: tahapKategoriOptions,
  },
];
/** CRUD kriteria di tab Tahap. */
const kriteriaChild = {
  option: 'kriteria_evaluasi',
  pk: 'kriteria_evaluasi_id',
  fk: 'tahap_id',
  title: 'Kriteria evaluasi tahap',
  parentLabel: 'tahap_nama',
  addLabel: 'Tambah kriteria',
  columns: [
    { field: 'kriteria_nama', header: 'Nama' },
    { field: 'kriteria_kategori', header: 'Kategori' },
    { field: 'kriteria_bobot', header: 'Bobot' },
  ],
  fields: [
    { key: 'kriteria_nama', label: 'Nama kriteria', required: true },
    { key: 'kriteria_kategori', label: 'Kategori' },
    { key: 'kriteria_bobot', label: 'Bobot (opsional)', type: 'number', fraction: 2, min: 0, max: 100 },
  ],
};

/** Kolom jenis pengadaan. */
const jenisColumns = [
  { field: 'jenis_pengadaan_nama', header: 'Nama', highlight: true },
  { field: 'evaluasi_metode_nama', header: 'Profil default' },
];
/** Field form jenis. */
const jenisFields = [
  { key: 'jenis_pengadaan_nama', label: 'Nama', required: true, full: true },
  {
    key: 'evaluasi_metode_id',
    label: 'Profil evaluasi default',
    type: 'select',
    loadOption: 'evaluasi_metode',
    optionLabel: 'evaluasi_metode_nama',
    optionValue: 'evaluasi_metode_id',
    placeholder: 'Opsional',
    forDefaultProfil: true,
  },
];

/** Kolom KBLI. */
const kbliColumns = [
  { field: 'kbli_kode', header: 'Kode', highlight: true },
  { field: 'kbli_nama', header: 'Nama', highlight: true },
  { field: 'kbli_induk_kode', header: 'Kode induk' },
];
/** Field form KBLI. */
const kbliFields = [
  { key: 'kbli_kode', label: 'Kode', required: true },
  { key: 'kbli_nama', label: 'Nama', required: true, full: true },
  {
    key: 'kbli_induk_id',
    label: 'Induk (opsional)',
    type: 'select',
    loadOption: 'kbli',
    optionLabel: 'kbli_nama',
    optionValue: 'kbli_id',
    placeholder: 'Tanpa induk',
  },
];

/** Label KPI ringkas. */
const kpiItems = computed(() => {
  const s = summary.value || {};
  return [
    { key: 'metode', label: 'Metode', value: s.metode ?? 0 },
    { key: 'tahap', label: 'Tahap', value: s.tahap ?? 0 },
    { key: 'metode_tahap', label: 'Pemetaan', value: s.metode_tahap ?? 0 },
    { key: 'jenis_pengadaan', label: 'Jenis', value: s.jenis_pengadaan ?? 0 },
    { key: 'kbli', label: 'KBLI', value: s.kbli ?? 0 },
    { key: 'evaluasi_metode', label: 'Profil', value: s.evaluasi_metode ?? 0 },
  ];
});

// ============================================================
// HANDLERS
// ============================================================
/** Muat ringkasan data_list. */
async function loadSummary() {
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'data', 'list', {});
    summary.value = res.result ?? null;
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  }
}

// ============================================================
// LIFECYCLE
// ============================================================
onMounted(loadSummary);
</script>

<template>
  <div class="module-eproc-master-data">
    <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

    <div class="emd-shell">
      <header class="emd-shell-header">
        <div class="emd-shell-header-text">
          <h1 class="emd-title">Master Data Pengadaan</h1>
          <p class="emd-subtitle">
            Kelola metode, tahap, pemetaan, jenis, KBLI, dan profil evaluasi. Rumus pemenang dan orkestrasi paket
            tidak dijalankan di sini.
          </p>
          <div class="emd-kpi" aria-label="Ringkasan katalog">
            <Tag
              v-for="item in kpiItems"
              :key="item.key"
              :value="`${item.label}: ${item.value}`"
              severity="secondary"
            />
          </div>
        </div>
        <Tabs v-model:value="activeTab" class="emd-tabs">
          <TabList>
            <Tab value="metode">
              <span class="emd-tab-item"><i class="pi pi-sitemap" aria-hidden="true" /> Metode</span>
            </Tab>
            <Tab value="tahap">
              <span class="emd-tab-item"><i class="pi pi-list" aria-hidden="true" /> Tahap</span>
            </Tab>
            <Tab value="pemetaan">
              <span class="emd-tab-item"><i class="pi pi-link" aria-hidden="true" /> Pemetaan</span>
            </Tab>
            <Tab value="jenis">
              <span class="emd-tab-item"><i class="pi pi-tags" aria-hidden="true" /> Jenis</span>
            </Tab>
            <Tab value="kbli">
              <span class="emd-tab-item"><i class="pi pi-th-large" aria-hidden="true" /> KBLI</span>
            </Tab>
            <Tab value="profil">
              <span class="emd-tab-item"><i class="pi pi-percentage" aria-hidden="true" /> Profil Evaluasi</span>
            </Tab>
          </TabList>
        </Tabs>
      </header>

      <div class="emd-shell-body">
        <CatalogPane
          v-if="activeTab === 'metode'"
          option="metode"
          pk="metode_id"
          title="Metode pengadaan"
          search-placeholder="Cari kode atau nama metode…"
          record-label="metode"
          add-label="Tambah metode"
          :columns="metodeColumns"
          :fields="metodeFields"
          :child="dokumenChild"
          @changed="loadSummary"
        />
        <CatalogPane
          v-else-if="activeTab === 'tahap'"
          option="tahap"
          pk="tahap_id"
          title="Tahap"
          search-placeholder="Cari kode atau nama tahap…"
          record-label="tahap"
          add-label="Tambah tahap"
          :columns="tahapColumns"
          :fields="tahapFields"
          :child="kriteriaChild"
          @changed="loadSummary"
        />
        <PemetaanPane v-else-if="activeTab === 'pemetaan'" />
        <CatalogPane
          v-else-if="activeTab === 'jenis'"
          option="jenis_pengadaan"
          pk="jenis_pengadaan_id"
          title="Jenis pengadaan"
          search-placeholder="Cari jenis pengadaan…"
          record-label="jenis"
          add-label="Tambah jenis"
          :columns="jenisColumns"
          :fields="jenisFields"
          @changed="loadSummary"
        />
        <CatalogPane
          v-else-if="activeTab === 'kbli'"
          option="kbli"
          pk="kbli_id"
          title="KBLI"
          search-placeholder="Cari kode atau nama KBLI…"
          record-label="KBLI"
          add-label="Tambah KBLI"
          :columns="kbliColumns"
          :fields="kbliFields"
          @changed="loadSummary"
        />
        <ProfilEvaluasiPane v-else-if="activeTab === 'profil'" />
      </div>
    </div>
  </div>
</template>
