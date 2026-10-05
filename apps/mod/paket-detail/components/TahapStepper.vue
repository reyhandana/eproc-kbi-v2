<script setup>
/**
 * Stepper tahap pengadaan: lingkaran bernomor dengan nada status; klik memilih tahap.
 */
import { tahapStatusLabel } from './prosesStatus.js';

defineProps({
  /** Daftar tahap berurutan dari proses_get. */
  tahapan: { type: Array, default: () => [] },
  /** paket_tahap_id yang sedang dipilih. */
  activeId: { type: String, default: '' },
});
const emit = defineEmits(['select']);
</script>

<template>
  <div class="pd-stepper" role="tablist" aria-label="Tahapan pengadaan">
    <button
      v-for="(t, i) in tahapan"
      :key="t.paket_tahap_id"
      type="button"
      role="tab"
      class="pd-step"
      :class="[`pd-step--${t.paket_tahap_status}`, { 'pd-step--active': t.paket_tahap_id === activeId }]"
      :aria-selected="t.paket_tahap_id === activeId"
      @click="emit('select', t.paket_tahap_id)"
    >
      <span class="pd-step-dot">
        <i v-if="t.paket_tahap_status === 'closed'" class="pi pi-check" aria-hidden="true"></i>
        <template v-else>{{ i + 1 }}</template>
      </span>
      <span class="pd-step-name">{{ t.tahap_nama }}</span>
      <span class="pd-step-state">{{ tahapStatusLabel(t.paket_tahap_status) }}</span>
    </button>
  </div>
</template>
