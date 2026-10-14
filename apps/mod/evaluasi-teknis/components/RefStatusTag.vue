<script setup>
/**
 * Badge status penilaian teknis: pil berwarna + ikon (pola RefStatusTag dev-ref-customer).
 */
import { computed } from 'vue';
import { LIST_STATUS, listStatusKey } from './pnlStatus.js';

const props = defineProps({
  /** penilaian_status mentah (kosong = belum dinilai). */
  status: { type: [String, null], default: null },
});

/** Definisi tampilan status. */
const def = computed(() => LIST_STATUS[listStatusKey(props.status)]);
</script>

<template>
  <span class="drc-status-tag" :class="`drc-status-tag--${def.tone}`">
    <i :class="def.icon" aria-hidden="true"></i>{{ def.label }}
  </span>
</template>
