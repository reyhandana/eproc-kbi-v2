<script setup>
// ============================================================
// IMPORTS
// ============================================================
import EprocMasterPage from '../_shared/EprocMasterPage.vue';

// ============================================================
// CONSTANTS
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'master-data-jenis-pengadaan';

/** Kolom tabel jenis pengadaan. */
const jenisColumns = [
  { field: 'jenis_pengadaan_nama', header: 'Nama', highlight: true },
  { field: 'evaluasi_metode_nama', header: 'Profil default' },
];

/** Field form jenis pengadaan. */
const jenisFields = [
  { key: 'jenis_pengadaan_nama', label: 'Nama', required: true, full: true },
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
];
</script>

<template>
  <div class="module-master-data-jenis-pengadaan" style="font-size: var(--fw-font-size-md)">
    <EprocMasterPage
      :module-id="MODULE_ID"
      title="Jenis pengadaan"
      description="Kelola katalog jenis pengadaan per tenant dan profil evaluasi default opsional."
      icon="ti ti-category"
      option="jenis_pengadaan"
      pk="jenis_pengadaan_id"
      search-placeholder="Cari nama jenis atau profil default…"
      record-label="jenis pengadaan"
      add-label="Tambah jenis"
      :columns="jenisColumns"
      :fields="jenisFields"
    />
  </div>
</template>
