<script setup>
/**
 * Badge status masa sanggah (tahap): pil berwarna + ikon (pola RefStatusTag dev-ref-customer).
 */
import { computed } from 'vue';
import { MASA_STATUS } from './sanggahStatus.js';

const props = defineProps({
  /** paket_tahap_status mentah. */
  status: { type: [String, null], default: null },
});

/** Definisi tampilan status (fallback: belum dimulai). */
const def = computed(() => MASA_STATUS[props.status] || MASA_STATUS.pending);
</script>

<template>
  <span class="drc-status-tag" :class="`drc-status-tag--${def.tone}`">
    <i :class="def.icon" aria-hidden="true"></i>{{ def.label }}
  </span>
</template>
