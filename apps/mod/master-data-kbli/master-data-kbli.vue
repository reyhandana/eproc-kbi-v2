<script setup>
// ============================================================
// IMPORTS
// ============================================================
import EprocMasterPage from '../_shared/EprocMasterPage.vue';

// ============================================================
// CONSTANTS
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'master-data-kbli';

/** Kolom tabel KBLI. */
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
</script>

<template>
  <div class="module-master-data-kbli" style="font-size: var(--fw-font-size-md)">
    <EprocMasterPage
      :module-id="MODULE_ID"
      title="KBLI"
      description="Kelola katalog KBLI per tenant dengan hierarki induk opsional."
      icon="ti ti-sitemap"
      option="kbli"
      pk="kbli_id"
      search-placeholder="Cari kode atau nama KBLI…"
      record-label="KBLI"
      add-label="Tambah KBLI"
      :columns="kbliColumns"
      :fields="kbliFields"
    />
  </div>
</template>
