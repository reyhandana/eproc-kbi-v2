<script setup>
// ============================================================
// IMPORTS
// ============================================================
import EprocMasterPage from '../_shared/EprocMasterPage.vue';

// ============================================================
// CONSTANTS
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'master-item';

/** Kolom tabel master item. */
const columns = [
  { field: 'item_kode', header: 'Kode', highlight: true, style: 'width: 10rem' },
  { field: 'item_nama', header: 'Nama item', highlight: true },
  { field: 'item_satuan', header: 'Satuan', style: 'width: 7rem' },
  { field: 'item_harga_satuan', header: 'Harga satuan', style: 'width: 11rem' },
  { field: 'item_aktif', header: 'Aktif', boolean: true, style: 'width: 5rem' },
];

/** Field form master item. */
const fields = [
  { key: 'item_kode', label: 'Kode', required: true },
  { key: 'item_nama', label: 'Nama item', required: true, full: true },
  { key: 'item_spesifikasi', label: 'Spesifikasi', type: 'textarea', full: true },
  { key: 'item_satuan', label: 'Satuan', required: true },
  {
    key: 'item_harga_satuan',
    label: 'Harga satuan (Rp)',
    type: 'number',
    required: true,
    min: 0,
    fraction: 2,
    default: 0,
  },
  { key: 'item_aktif', label: 'Aktif', type: 'toggle', default: true },
];
</script>

<template>
  <div class="module-master-item" style="font-size: var(--fw-font-size-md)">
    <EprocMasterPage
      :module-id="MODULE_ID"
      title="Master Item"
      icon="ti ti-package"
      option="data"
      pk="item_id"
      search-placeholder="Cari kode atau nama…"
      record-label="item"
      add-label="Tambah"
      :columns="columns"
      :fields="fields"
    />
  </div>
</template>
