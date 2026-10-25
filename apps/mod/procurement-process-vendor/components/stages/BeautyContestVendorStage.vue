<script setup>
/**
 * Panel ringkas Beauty Contest: pintasan ke sesi atau daftar BC.
 */
import { computed } from 'vue';
import GenericVendorStage from './GenericVendorStage.vue';

const props = defineProps({
  /** Baris tahap. */
  tahap: { type: Object, required: true },
  /** Header paket. */
  paket: { type: Object, default: null },
});

defineEmits(['open-kerja']);

/** Label tombol menurut ada/tidaknya sesi. */
const actionLabel = computed(() =>
  props.tahap?.beauty_contest_sesi_id ? 'Buka ruang Beauty Contest' : 'Buka daftar Beauty Contest',
);
</script>

<template>
  <GenericVendorStage
    :tahap="tahap"
    :paket="paket"
    :action-label="actionLabel"
    @open-kerja="$emit('open-kerja')"
  />
</template>
