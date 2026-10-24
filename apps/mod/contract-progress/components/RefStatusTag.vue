<script setup>
/**
 * Pil status milestone atau laporan progres.
 */
import { computed } from 'vue';
import {
  MILESTONE_ICON,
  MILESTONE_LABEL,
  MILESTONE_TONE,
  REPORT_ICON,
  REPORT_LABEL,
  REPORT_TONE,
} from './progressStatus.js';

const props = defineProps({
  /** Nilai status mentah. */
  status: { type: [String, null], default: null },
  /** milestone atau report. */
  kind: { type: String, default: 'milestone' },
});

/** Label yang ditampilkan. */
const label = computed(() => {
  const map = props.kind === 'report' ? REPORT_LABEL : MILESTONE_LABEL;
  return map[props.status] || '—';
});
/** Kelas nada warna. */
const toneClass = computed(() => {
  const map = props.kind === 'report' ? REPORT_TONE : MILESTONE_TONE;
  return `cp-status-tag--${map[props.status] || 'inactive'}`;
});
/** Kelas ikon. */
const iconClass = computed(() => {
  const map = props.kind === 'report' ? REPORT_ICON : MILESTONE_ICON;
  return map[props.status] || 'pi pi-circle';
});
</script>

<template>
  <span v-if="status" class="cp-status-tag" :class="toneClass">
    <i :class="iconClass" aria-hidden="true"></i>{{ label }}
  </span>
  <span v-else>—</span>
</template>
