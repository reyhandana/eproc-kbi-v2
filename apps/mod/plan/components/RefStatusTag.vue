<script setup>
/**
 * Badge status paket RUP (pola RefStatusTag dev-ref-customer).
 */
import { computed } from 'vue';
import { STATUS_TONE, statusLabel } from './planStatus.js';

const props = defineProps({
  /** Nilai plan_item_status mentah. */
  status: { type: [String, null], default: null },
});

/** Modifier CSS nada warna. */
const toneClass = computed(() => `drc-status-tag--${STATUS_TONE[props.status] || 'inactive'}`);
</script>

<template>
  <span v-if="status" class="drc-status-tag" :class="toneClass">{{ statusLabel(status) }}</span>
</template>
