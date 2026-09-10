<script setup>
// ============================================================
// IMPORTS
// ============================================================
import EprocMasterPage from '../_shared/EprocMasterPage.vue';

// ============================================================
// CONSTANTS
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'master-jenis-kontrak';

/** Opsi flag 0/1 di form. */
const FLAG_OPTIONS = [
  { label: 'Tidak (0)', value: 0 },
  { label: 'Ya (1)', value: 1 },
];

/** Kolom tabel jenis kontrak. */
const columns = [
  { field: 'jenis_kontrak_kode', header: 'Kode', highlight: true, style: 'width: 10rem' },
  { field: 'jenis_kontrak', header: 'Jenis kontrak', highlight: true },
  { field: 'is_boq', header: 'BOQ', boolean: true, style: 'width: 5rem' },
  { field: 'is_milestone', header: 'Milestone', boolean: true, style: 'width: 6rem' },
  { field: 'is_kpi', header: 'KPI', boolean: true, style: 'width: 5rem' },
  { field: 'is_po_turunan', header: 'PO turunan', boolean: true, style: 'width: 6rem' },
];

/** Field form jenis kontrak. */
const fields = [
  { key: 'jenis_kontrak_kode', label: 'Kode', required: true },
  { key: 'jenis_kontrak', label: 'Nama', required: true, full: true },
  {
    key: 'is_boq',
    label: 'BOQ (item)',
    type: 'select',
    required: true,
    default: 0,
    options: FLAG_OPTIONS,
    optionLabel: 'label',
    optionValue: 'value',
  },
  {
    key: 'is_milestone',
    label: 'Milestone',
    type: 'select',
    required: true,
    default: 0,
    options: FLAG_OPTIONS,
    optionLabel: 'label',
    optionValue: 'value',
  },
  {
    key: 'is_kpi',
    label: 'KPI',
    type: 'select',
    required: true,
    default: 0,
    options: FLAG_OPTIONS,
    optionLabel: 'label',
    optionValue: 'value',
  },
  {
    key: 'is_po_turunan',
    label: 'PO turunan',
    type: 'select',
    required: true,
    default: 0,
    options: FLAG_OPTIONS,
    optionLabel: 'label',
    optionValue: 'value',
  },
];
</script>

<template>
  <div class="module-master-jenis-kontrak" style="font-size: var(--fw-font-size-md)">
    <EprocMasterPage
      :module-id="MODULE_ID"
      title="Jenis kontrak"
      icon="ti ti-file-check"
      option="data"
      pk="jenis_kontrak_id"
      search-placeholder="Cari kode atau nama…"
      record-label="jenis kontrak"
      add-label="Tambah"
      :columns="columns"
      :fields="fields"
    />
  </div>
</template>
