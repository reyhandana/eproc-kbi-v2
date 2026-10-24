<script setup>
/**
 * Pil status masa garansi, klaim, atau retensi.
 */
import { computed } from 'vue';
import {
  CLAIM_ICON,
  CLAIM_LABEL,
  CLAIM_TONE,
  RETENTION_ICON,
  RETENTION_LABEL,
  RETENTION_TONE,
  WARRANTY_ICON,
  WARRANTY_LABEL,
  WARRANTY_TONE,
} from './warrantyStatus.js';

const props = defineProps({
  /** Nilai status mentah. */
  status: { type: [String, null], default: null },
  /** warranty, claim, atau retention. */
  kind: { type: String, default: 'warranty' },
});

/** Peta label sesuai jenis. */
const maps = computed(() => {
  if (props.kind === 'claim') return { label: CLAIM_LABEL, tone: CLAIM_TONE, icon: CLAIM_ICON };
  if (props.kind === 'retention') return { label: RETENTION_LABEL, tone: RETENTION_TONE, icon: RETENTION_ICON };
  return { label: WARRANTY_LABEL, tone: WARRANTY_TONE, icon: WARRANTY_ICON };
});
</script>

<template>
  <span v-if="status" class="cw-status-tag" :class="`cw-status-tag--${maps.tone[status] || 'inactive'}`">
    <i :class="maps.icon[status] || 'pi pi-circle'" aria-hidden="true"></i>{{ maps.label[status] || '—' }}
  </span>
  <span v-else>—</span>
</template>
