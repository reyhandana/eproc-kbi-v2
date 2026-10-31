<script setup>
// ============================================================
// IMPORTS
// ============================================================
import EprocMasterPage from '../_shared/EprocMasterPage.vue';

// ============================================================
// CONSTANTS
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'master-jenis-dokumen';

/** Kolom tabel jenis dokumen. */
const jenisColumns = [
  { field: 'jenis_dokumen_kode', header: 'Kode', highlight: true },
  { field: 'jenis_dokumen_nama', header: 'Dokumen', highlight: true },
  { field: 'jenis_dokumen_keterangan', header: 'Keterangan', highlight: true },
  { field: 'jenis_dokumen_flag_ringkas', header: 'Flag' },
];

/** Field form jenis dokumen + flag dalam satu dialog (full width, label inline). */
const jenisFields = [
  {
    key: 'jenis_dokumen_kode',
    label: 'Kode',
    required: true,
    full: true,
    placeholder: 'Huruf besar, angka, garis bawah. Contoh NIB',
  },
  { key: 'jenis_dokumen_nama', label: 'Dokumen', required: true, full: true },
  { key: 'jenis_dokumen_keterangan', label: 'Keterangan', type: 'textarea', full: true },
  {
    key: 'flags',
    label: 'Flag',
    type: 'repeater',
    full: true,
    startOne: true,
    addLabel: 'Tambah flag',
    itemFields: [
      {
        key: 'jenis_dokumen_flag',
        label: 'Flag',
        type: 'autocomplete',
        required: true,
        slug: true,
        placeholder: 'huruf kecil, tanpa spasi, hanya -',
        options: ['dokumen-pengadaan', 'kelengkapan-vendor', 'persyaratan-tender'],
        loadOption: 'jenis_dokumen_flag',
        loadExtra: { picklist: true, distinct: true },
        loadLimit: 500,
      },
      { key: 'jenis_dokumen_required', label: 'Required', type: 'toggle', default: false },
    ],
  },
];
</script>

<template>
  <div class="module-master-jenis-dokumen">
    <EprocMasterPage
      :module-id="MODULE_ID"
      :require-work-context="false"
      title="Jenis Dokumen"
      icon="ti ti-file-text"
      option="jenis_dokumen"
      pk="jenis_dokumen_id"
      search-placeholder="Cari kode, nama, atau keterangan…"
      record-label="jenis dokumen"
      add-label="Tambah jenis dokumen"
      form-inline
      :columns="jenisColumns"
      :fields="jenisFields"
    />
  </div>
</template>
