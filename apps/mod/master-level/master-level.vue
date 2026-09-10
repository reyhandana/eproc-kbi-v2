<script setup>
// ============================================================
// IMPORTS
// ============================================================
import EprocMasterPage from '../_shared/EprocMasterPage.vue';

// ============================================================
// CONSTANTS
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'master-level';

/** Kolom tabel jenjang unit. */
const columns = [
  { field: 'organisasi_level_nama', header: 'Level', highlight: true },
  { field: 'organisasi_level_jabatan', header: 'Level jabatan', highlight: true },
  { field: 'organisasi_level_sort', header: 'Urutan', style: 'width: 7rem' },
];

/** Filter daftar menurut level instansi (Pusat / Regional / …). */
const toolbarFilters = [
  {
    key: 'instansi_level_id',
    label: 'Level instansi',
    type: 'select',
    loadOption: 'picklist',
    loadAction: 'level_instansi',
    optionLabel: 'level_instansi',
    optionValue: 'instansi_level_id',
    placeholder: 'Pilih level',
    clearable: false,
    required: true,
    default: null,
  },
];

/** Field form jenjang. */
const fields = [
  {
    key: 'instansi_level_id',
    label: 'Level instansi',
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
  { key: 'organisasi_level_nama', label: 'Nama level', required: true },
  { key: 'organisasi_level_jabatan', label: 'Level jabatan' },
  {
    key: 'organisasi_level_sort',
    label: 'Urutan',
    type: 'number',
    required: true,
    default: 1,
    min: 0,
  },
];
</script>

<template>
  <div class="module-master-level" style="font-size: var(--fw-font-size-md)">
    <EprocMasterPage
      :module-id="MODULE_ID"
      title="Level"
      icon="ti ti-hierarchy-2"
      option="data"
      pk="organisasi_level_id"
      search-placeholder="Cari jenjang…"
      record-label="jenjang"
      add-label="Tambah"
      :columns="columns"
      :fields="fields"
      :toolbar-filters="toolbarFilters"
    />
  </div>
</template>
