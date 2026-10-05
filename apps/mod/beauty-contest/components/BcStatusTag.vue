<script setup>
/**
 * Pil status sesi beauty contest: warna + ikon (pola RefStatusTag).
 */
import { computed } from 'vue';
import { SESI_PIL_ICON, SESI_PIL_LABEL, SESI_PIL_TONE } from './bcStatus.js';

const props = defineProps({
  /** belum | dijadwalkan | berlangsung | selesai (kosong = belum). */
  status: { type: [String, null], default: null },
});

/** Kunci status efektif. */
const key = computed(() => props.status || 'belum');
</script>

<template>
  <span class="drc-status-tag" :class="`drc-status-tag--${SESI_PIL_TONE[key] || 'inactive'}`">
    <i :class="SESI_PIL_ICON[key] || 'pi pi-circle'" aria-hidden="true"></i>{{ SESI_PIL_LABEL[key] || key }}
  </span>
</template>
