<script setup>
/**
 * Badge status aanwijzing: pil berwarna + ikon (pola RefStatusTag dev-ref-customer).
 */
import { computed } from 'vue';
import { LIST_STATUS, listStatusKey } from './aanwijzingStatus.js';

const props = defineProps({
  /** aanwijzing_status mentah (kosong = belum dijadwalkan). */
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
