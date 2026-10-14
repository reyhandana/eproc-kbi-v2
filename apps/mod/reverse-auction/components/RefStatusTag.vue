<script setup>
/**
 * Badge status lelang: pil berwarna + ikon (pola RefStatusTag dev-ref-customer).
 */
import { computed } from 'vue';
import { LIST_STATUS, listStatusKey } from './lelangStatus.js';

const props = defineProps({
  /** lelang_status mentah (kosong = belum dikonfigurasi). */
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
