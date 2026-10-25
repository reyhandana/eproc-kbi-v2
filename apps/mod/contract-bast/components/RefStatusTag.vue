<script setup>
/**
 * Pil status BAST, serah terima, atau temuan.
 */
import { computed } from 'vue';
import {
  BAST_ICON,
  BAST_LABEL,
  BAST_TONE,
  FINDING_ICON,
  FINDING_LABEL,
  FINDING_TONE,
  HANDOVER_ICON,
  HANDOVER_LABEL,
  HANDOVER_TONE,
} from './bastStatus.js';

const props = defineProps({
  /** Nilai status mentah. */
  status: { type: [String, null], default: null },
  /** bast, handover, atau finding. */
  kind: { type: String, default: 'bast' },
});

/** Peta label / nada / ikon sesuai jenis. */
const maps = computed(() => {
  if (props.kind === 'handover') {
    return { label: HANDOVER_LABEL, tone: HANDOVER_TONE, icon: HANDOVER_ICON };
  }
  if (props.kind === 'finding') {
    return { label: FINDING_LABEL, tone: FINDING_TONE, icon: FINDING_ICON };
  }
  return { label: BAST_LABEL, tone: BAST_TONE, icon: BAST_ICON };
});
</script>

<template>
  <span v-if="status" class="cb-status-tag" :class="`cb-status-tag--${maps.tone[status] || 'inactive'}`">
    <i :class="maps.icon[status] || 'pi pi-circle'" aria-hidden="true"></i>{{ maps.label[status] || '—' }}
  </span>
  <span v-else>—</span>
</template>
