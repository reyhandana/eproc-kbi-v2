<script setup>
// ============================================================
// IMPORTS
// ============================================================
import EprocMasterPage from '../_shared/EprocMasterPage.vue';

// ============================================================
// CONSTANTS
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'master-instansi';

/** Kolom tabel instansi. */
const columns = [
  { field: 'instansi_kode', header: 'Kode', highlight: true },
  { field: 'instansi_nama', header: 'Nama', highlight: true },
  { field: 'instansi_singkat', header: 'Singkat' },
  { field: 'level_instansi', header: 'Level' },
  { field: 'parent_nama', header: 'Induk' },
];

/** Field form instansi. */
const fields = [
  { key: 'instansi_kode', label: 'Kode', required: true },
  { key: 'instansi_nama', label: 'Nama', required: true },
  { key: 'instansi_singkat', label: 'Nama singkat' },
  {
    key: 'level_instansi_id',
    label: 'Level',
    type: 'select',
    required: true,
    loadOption: 'picklist',
    loadAction: 'level_instansi',
    optionLabel: 'level_instansi',
    optionValue: 'instansi_level_id',
    placeholder: 'Pilih level',
    clearable: false,
    filter: true,
  },
  {
    key: 'parent_id',
    label: 'Induk (opsional)',
    type: 'select',
    loadOption: 'picklist',
    loadAction: 'parent',
    loadFormParams: { level_instansi_id: 'level_instansi_id' },
    passPkAs: 'exclude_id',
    optionLabel: 'instansi_nama',
    optionValue: 'instansi_id',
    placeholder: 'Tanpa induk',
    filter: true,
  },
  { key: 'instansi_alamat', label: 'Alamat', type: 'textarea', full: true },
];
</script>

<template>
  <div class="module-master-instansi" style="font-size: var(--fw-font-size-md)">
    <EprocMasterPage
      :module-id="MODULE_ID"
      title="Instansi"
      icon="ti ti-building"
      option="data"
      pk="instansi_id"
      search-placeholder="Cari kode atau nama…"
      record-label="instansi"
      add-label="Tambah"
      :columns="columns"
      :fields="fields"
    />
  </div>
</template>
