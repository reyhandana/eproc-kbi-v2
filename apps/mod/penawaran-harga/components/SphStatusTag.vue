<script setup>
/**
 * Pil status tahap SPH: warna + ikon (pola RefStatusTag).
 */
import { computed } from 'vue';
import { TAHAP_ICON, TAHAP_LABEL, TAHAP_TONE } from './sphStatus.js';

const props = defineProps({
  /** belum | diperiksa | selesai. */
  status: { type: [String, null], default: null },
});

/** Kunci status efektif. */
const key = computed(() => props.status || 'belum');
</script>

<template>
  <span class="drc-status-tag" :class="`drc-status-tag--${TAHAP_TONE[key] || 'inactive'}`">
    <i :class="TAHAP_ICON[key] || 'pi pi-circle'" aria-hidden="true"></i>{{ TAHAP_LABEL[key] || key }}
  </span>
</template>
