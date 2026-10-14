<script setup>
/**
 * Badge status negosiasi: pil berwarna + ikon (pola RefStatusTag dev-ref-customer).
 */
import { computed } from 'vue';
import { LIST_STATUS, listStatusKey } from './negoListStatus.js';

const props = defineProps({
  /** status negosiasi paket (belum/berlangsung/selesai). */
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
