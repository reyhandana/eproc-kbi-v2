<script setup>
/**
 * Badge status inbox: pil berwarna + ikon.
 */
import { computed } from 'vue';
import { INBOX_STATUS_ICON, INBOX_STATUS_TONE, inboxStatusLabel } from './inboxStatus.js';

const props = defineProps({
  /** Nilai inbox_status mentah. */
  status: { type: [String, null], default: null },
});

/** Modifier CSS nada warna. */
const toneClass = computed(() => `drc-status-tag--${INBOX_STATUS_TONE[props.status] || 'inactive'}`);
/** Kelas ikon status. */
const iconClass = computed(() => INBOX_STATUS_ICON[props.status] || 'pi pi-circle');
</script>

<template>
  <span v-if="status" class="drc-status-tag" :class="toneClass">
    <i :class="iconClass" aria-hidden="true"></i>{{ inboxStatusLabel(status) }}
  </span>
</template>
