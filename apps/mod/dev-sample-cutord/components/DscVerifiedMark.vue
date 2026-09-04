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
    class="dsc-verified"
    :aria-label="verified ? 'Verified' : 'Not verified'"
  >
    <i
      v-if="verified"
      class="pi pi-check-circle dsc-verified-check"
      aria-hidden="true"
    />
    <span
      v-else
      class="dsc-verified-empty text-color-secondary"
      aria-hidden="true"
    >—</span>
    <span v-if="withLabel && verified" class="dsc-verified-label">Verified</span>
  </span>
</template>
