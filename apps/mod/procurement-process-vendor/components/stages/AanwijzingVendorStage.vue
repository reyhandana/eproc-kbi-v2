<script setup>
/**
 * Panel ringkas Aanwijzing: pintasan ke ruang E-Aanwijzing bila tahap boleh diikuti.
 */
import GenericVendorStage from './GenericVendorStage.vue';

defineProps({
  /** Baris tahap. */
  tahap: { type: Object, required: true },
  /** Header paket. */
  paket: { type: Object, default: null },
});

defineEmits(['open-kerja']);
</script>

<template>
  <GenericVendorStage
    :tahap="tahap"
    :paket="paket"
    action-label="Buka ruang E-Aanwijzing"
    @open-kerja="$emit('open-kerja')"
  />
</template>
