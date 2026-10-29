<script setup>
/**
 * Badge status vendor operasional (Aktif / Nonaktif / Blacklist / Menunggu Verifikasi).
 * Draft/rejected tidak ada di daftar manajemen.
 */
import { computed } from 'vue';
import { STATUS_ICON, STATUS_TONE, statusLabel, toOperationalStatus } from './vendorStatus.js';

const props = defineProps({
  /** Nilai vendor_status mentah dari DB. */
  status: { type: [String, null], default: null },
});

/** Status operasional untuk nada/ikon/label. */
const operational = computed(() => toOperationalStatus(props.status));
/** Modifier CSS nada warna. */
const toneClass = computed(() => `drc-status-tag--${STATUS_TONE[operational.value] || 'inactive'}`);
/** Kelas ikon status. */
const iconClass = computed(() => STATUS_ICON[operational.value] || 'pi pi-circle');
</script>

<template>
  <span v-if="status" class="drc-status-tag" :class="toneClass">
    <i :class="iconClass" aria-hidden="true"></i>{{ statusLabel(status) }}
  </span>
</template>
