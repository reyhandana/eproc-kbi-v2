<script setup>
/**
 * Badge status tahap atau pengumuman (pil + ikon).
 */
import { computed } from 'vue';
import { PENG_STATUS, TAHAP_STATUS, pengKey, tahapKey } from './pengumumanStatus.js';

const props = defineProps({
  /** Nilai status mentah. */
  status: { type: [String, null], default: null },
  /** `tahap` | `pengumuman`. */
  kind: { type: String, default: 'tahap' },
});

/** Definisi tampilan. */
const def = computed(() => {
  if (props.kind === 'pengumuman') return PENG_STATUS[pengKey(props.status)];
  return TAHAP_STATUS[tahapKey(props.status)];
});
</script>

<template>
  <span class="drc-status-tag" :class="`drc-status-tag--${def.tone}`">
    <i :class="def.icon" aria-hidden="true"></i>{{ def.label }}
  </span>
</template>
