<script setup>
// ============================================================
// IMPORTS
// ============================================================
import EprocMasterPage from '../_shared/EprocMasterPage.vue';

// ============================================================
// CONSTANTS
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'master-level-instansi';

/** Kolom tabel level instansi. */
const columns = [
  { field: 'instansi_level_nama', header: 'Level', highlight: true },
  { field: 'instansi_level_keterangan', header: 'Keterangan', highlight: true },
  { field: 'instansi_level_sort', header: 'Urutan', style: 'width: 7rem' },
];

/** Field form level instansi. */
const fields = [
  { key: 'instansi_level_nama', label: 'Level', required: true },
  { key: 'instansi_level_keterangan', label: 'Keterangan', full: true },
  {
    key: 'instansi_level_sort',
    label: 'Urutan',
    type: 'number',
    required: true,
    default: 1,
    min: 0,
  },
];
</script>

<template>
  <div class="module-master-level-instansi" style="font-size: var(--fw-font-size-md)">
    <EprocMasterPage
      :module-id="MODULE_ID"
      title="Level Instansi"
      icon="ti ti-layers-intersect"
      option="data"
      pk="instansi_level_id"
      search-placeholder="Cari nama atau keterangan…"
      record-label="level"
      add-label="Tambah"
      :columns="columns"
      :fields="fields"
    />
  </div>
</template>
