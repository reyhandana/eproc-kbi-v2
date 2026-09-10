<script setup>
// ============================================================
// IMPORTS
// ============================================================
import EprocMasterPage from '../_shared/EprocMasterPage.vue';

// ============================================================
// CONSTANTS
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'master-kbli';

/** Kolom tabel KBLI. */
const kbliColumns = [
  { field: 'kbli_tahun', header: 'Tahun', style: 'width: 5.5rem' },
  { field: 'kbli_kode', header: 'Kode', highlight: true },
  { field: 'kbli_nama', header: 'Nama', highlight: true },
  { field: 'kbli_induk_kode', header: 'Kode induk' },
];

/** Filter daftar menurut edisi tahun (opsi dari data yang sudah masuk). */
const kbliToolbarFilters = [
  {
    key: 'kbli_tahun',
    label: 'Tahun',
    type: 'select',
    loadFrom: 'data_list',
    optionsKey: 'tahun',
    placeholder: 'Pilih tahun',
    clearable: true,
    default: null,
  },
];

/** Field form KBLI. */
const kbliFields = [
  { key: 'kbli_tahun', label: 'Tahun', type: 'number', required: true, default: 2023, min: 1990, max: 2100 },
  { key: 'kbli_kode', label: 'Kode', required: true },
  { key: 'kbli_nama', label: 'Nama', required: true, full: true },
  {
    key: 'kbli_induk_id',
    label: 'Induk (opsional)',
    type: 'select',
    loadOption: 'kbli',
    loadExtra: { picklist: true },
    loadLimit: 5000,
    loadFormParams: { kbli_tahun: 'kbli_tahun' },
    optionLabel: 'kbli_label',
    optionValue: 'kbli_id',
    placeholder: 'Tanpa induk',
    filter: true,
    excludeSelf: true,
  },
];
</script>

<template>
  <div class="module-master-kbli" style="font-size: var(--fw-font-size-md)">
    <EprocMasterPage
      :module-id="MODULE_ID"
      title="KBLI"
      icon="ti ti-layout-grid"
      option="kbli"
      pk="kbli_id"
      search-placeholder="Cari kode atau nama KBLI…"
      record-label="KBLI"
      add-label="Tambah KBLI"
      :columns="kbliColumns"
      :fields="kbliFields"
      :toolbar-filters="kbliToolbarFilters"
    />
  </div>
</template>
