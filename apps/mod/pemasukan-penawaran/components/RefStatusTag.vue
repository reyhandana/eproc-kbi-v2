<script setup>
/**
 * Badge status tahap pemasukan penawaran: pil berwarna + ikon (pola RefStatusTag dev-ref-customer).
 */
import { computed } from 'vue';
import { TAHAP_ICON, TAHAP_LABEL, TAHAP_TONE } from './sphStatus.js';

const props = defineProps({
  /** Status tahap SPH: belum | diperiksa | selesai. */
  status: { type: [String, null], default: null },
});

/** Kunci status yang dikenal (fallback: belum). */
const key = computed(() => (props.status && TAHAP_LABEL[props.status] ? props.status : 'belum'));
</script>

<template>
  <span class="drc-status-tag" :class="`drc-status-tag--${TAHAP_TONE[key]}`">
    <i :class="TAHAP_ICON[key]" aria-hidden="true"></i>{{ TAHAP_LABEL[key] }}
  </span>
</template>
