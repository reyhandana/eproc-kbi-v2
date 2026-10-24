<script setup>
/**
 * Pil status penilaian kinerja.
 */
import { computed } from 'vue';
import { REVIEW_ICON, REVIEW_LABEL, REVIEW_TONE } from './evalStatus.js';

const props = defineProps({
  /** Nilai status mentah. */
  status: { type: [String, null], default: null },
});

/** Peta tampilan status. */
const maps = computed(() => ({ label: REVIEW_LABEL, tone: REVIEW_TONE, icon: REVIEW_ICON }));
</script>

<template>
  <span v-if="status" class="cve-status-tag" :class="`cve-status-tag--${maps.tone[status] || 'inactive'}`">
    <i :class="maps.icon[status] || 'pi pi-circle'" aria-hidden="true"></i>{{ maps.label[status] || '—' }}
  </span>
  <span v-else>—</span>
</template>
