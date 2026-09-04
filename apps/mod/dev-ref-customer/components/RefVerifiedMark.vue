<script setup>
/**
 * Indikator verified: check hijau solid, atau dash jika belum.
 */
defineProps({
  /** Apakah pelanggan terverifikasi. */
  verified: { type: Boolean, default: false },
  /** Tampilkan teks "Verified" di samping ikon. */
  withLabel: { type: Boolean, default: false },
});
</script>

<template>
  <span
    class="drc-verified"
    :aria-label="verified ? 'Verified' : 'Not verified'"
  >
    <i
      v-if="verified"
      class="pi pi-check-circle drc-verified-check"
      aria-hidden="true"
    />
    <span
      v-else
      class="drc-verified-empty text-color-secondary"
      aria-hidden="true"
    >—</span>
    <span v-if="withLabel && verified" class="drc-verified-label">Verified</span>
  </span>
</template>
