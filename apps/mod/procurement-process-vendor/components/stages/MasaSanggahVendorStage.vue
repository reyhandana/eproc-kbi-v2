<script setup>
/**
 * Panel Masa Sanggah sisi penyedia: ajukan sanggah di kertas kerja.
 */
import SanggahVendorPanel from '../kerja/stages/SanggahVendorPanel.vue';

defineProps({
  /** Baris tahap. */
  tahap: { type: Object, required: true },
  /** Header paket. */
  paket: { type: Object, default: null },
});

/** Modul yang memegang aksi tahap. */
const MODULE_ID = 'procurement-process-vendor';
</script>

<template>
  <SanggahVendorPanel
    v-if="tahap?.paket_tahap_id"
    :module-id="MODULE_ID"
    :paket-tahap-id="String(tahap.paket_tahap_id)"
  />
</template>
