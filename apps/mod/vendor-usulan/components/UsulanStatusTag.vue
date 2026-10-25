<script setup>
/** Badge status siklus usulan. */
import { computed } from 'vue';
import { USULAN_STATUS_ICON, USULAN_STATUS_TONE, usulanStatusLabel } from './usulanStatus.js';

const props = defineProps({
  /** Nilai vendor_status. */
  status: { type: [String, null], default: null },
});

/** Nada CSS. */
const toneClass = computed(() => `drc-status-tag--${USULAN_STATUS_TONE[props.status] || 'inactive'}`);
/** Ikon. */
const iconClass = computed(() => USULAN_STATUS_ICON[props.status] || 'pi pi-circle');
</script>

<template>
  <span v-if="status" class="drc-status-tag" :class="toneClass">
    <i :class="iconClass" aria-hidden="true" />{{ usulanStatusLabel(status) }}
  </span>
</template>
