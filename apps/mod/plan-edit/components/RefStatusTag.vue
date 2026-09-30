<script setup>
/**
 * Badge status paket RUP: pil berwarna + ikon (pola RefStatusTag dev-ref-customer).
 */
import { computed } from 'vue';
import { STATUS_ICON, STATUS_TONE, statusLabel } from './planStatus.js';

const props = defineProps({
  /** Nilai plan_item_status mentah. */
  status: { type: [String, null], default: null },
});

/** Modifier CSS nada warna. */
const toneClass = computed(() => `drc-status-tag--${STATUS_TONE[props.status] || 'inactive'}`);
/** Kelas ikon status. */
const iconClass = computed(() => STATUS_ICON[props.status] || 'pi pi-circle');
</script>

<template>
  <span v-if="status" class="drc-status-tag" :class="toneClass">
    <i :class="iconClass" aria-hidden="true"></i>{{ statusLabel(status) }}
  </span>
</template>
