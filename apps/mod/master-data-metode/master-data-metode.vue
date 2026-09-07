<script setup>
// ============================================================
// IMPORTS
// ============================================================
import EprocMasterPage from '../_shared/EprocMasterPage.vue';

// ============================================================
// CONSTANTS
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'master-data-metode';

/** Kolom tabel metode pengadaan. */
const metodeColumns = [
  { field: 'metode_kode', header: 'Kode', highlight: true },
  { field: 'metode_nama', header: 'Nama', highlight: true },
  { field: 'metode_urutan', header: 'Urutan', style: 'width: 5.5rem' },
  { field: 'evaluasi_metode_nama', header: 'Profil default' },
];

/** Field form metode pengadaan. */
const metodeFields = [
  { key: 'metode_kode', label: 'Kode', required: true },
  { key: 'metode_nama', label: 'Nama', required: true },
  { key: 'metode_urutan', label: 'Urutan', type: 'number' },
  {
    key: 'evaluasi_metode_id',
    label: 'Profil evaluasi default',
    type: 'select',
    loadOption: 'picklist',
    loadAction: 'evaluasi_metode',
    optionLabel: 'evaluasi_metode_nama',
    optionValue: 'evaluasi_metode_id',
    placeholder: 'Opsional',
    forDefaultProfil: true,
  },
  { key: 'metode_deskripsi', label: 'Deskripsi', type: 'textarea', full: true },
];

/** Konfigurasi CRUD dokumen per metode (child pane). */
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
</script>

<template>
  <div class="module-master-data-metode" style="font-size: var(--fw-font-size-md)">
    <EprocMasterPage
      :module-id="MODULE_ID"
      title="Metode"
      description="Kelola metode pengadaan per tenant dan daftar dokumen wajib/opsional per metode."
      icon="ti ti-sitemap"
      option="metode"
      pk="metode_id"
      search-placeholder="Cari kode atau nama metode…"
      record-label="metode"
      add-label="Tambah metode"
      :columns="metodeColumns"
      :fields="metodeFields"
      :child="dokumenChild"
    />
  </div>
</template>
