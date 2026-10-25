<script setup>
/**
 * Panel Bidding sisi penyedia: kirim/revisi penawaran di kertas kerja (bukan lewat Paket Pekerjaan).
 */
import SphVendorPanel from '../kerja/stages/SphVendorPanel.vue';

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
  <SphVendorPanel
    v-if="tahap?.paket_tahap_id"
    :module-id="MODULE_ID"
    :paket-tahap-id="String(tahap.paket_tahap_id)"
  />
</template>
