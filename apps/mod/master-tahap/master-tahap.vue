<script setup>
// ============================================================
// IMPORTS
// ============================================================
import EprocMasterPage from '../_shared/EprocMasterPage.vue';

// ============================================================
// CONSTANTS
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'master-tahap';

/** Kolom tabel tahap katalog. */
const tahapColumns = [
  { field: 'tahap_urutan', header: 'Urutan', style: 'width: 5.5rem' },
  { field: 'tahap_kode', header: 'Kode', highlight: true },
  { field: 'tahap_nama', header: 'Nama', highlight: true },
  { field: 'default_day', header: 'Default hari', style: 'width: 7rem' },
];

/** Field form tahap katalog (tanpa kategori & modul terkait). */
const tahapFields = [
  { key: 'tahap_kode', label: 'Kode', required: true },
  { key: 'tahap_nama', label: 'Nama', required: true },
  { key: 'tahap_urutan', label: 'Urutan', type: 'number', min: 0, max: 9999, default: 0 },
  {
    key: 'default_day',
    label: 'Default hari (SLA)',
    type: 'number',
    min: 0,
    max: 999,
    default: null,
  },
];

/** Konfigurasi CRUD kriteria evaluasi per tahap (child pane). */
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
</script>

<template>
  <div class="module-master-tahap">
    <EprocMasterPage
      :module-id="MODULE_ID"
      :require-work-context="false"
      title="Tahap"
      icon="ti ti-list"
      option="tahap"
      pk="tahap_id"
      search-placeholder="Cari kode atau nama tahap…"
      record-label="tahap"
      add-label="Tambah tahap"
      :columns="tahapColumns"
      :fields="tahapFields"
      :child="kriteriaChild"
    />
  </div>
</template>
