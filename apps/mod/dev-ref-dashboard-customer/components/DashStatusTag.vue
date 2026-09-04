<script setup>
/**
 * Badge status order — label mockup (COMPLETED, SHIPPED, …).
 */
import { computed } from 'vue';
import { orderStatusLabel } from '../helpers.ts';

const props = defineProps({
  /** Nilai status mentah dari API. */
  status: { type: [String, null], default: null },
});

/** Label yang ditampilkan di badge. */
const label = computed(() => orderStatusLabel(props.status));

/** Modifier CSS tone berdasarkan label tampilan. */
const toneClass = computed(() => {
  const key = String(label.value || '')
    .toLowerCase()
    .replace(/\s+/g, '-');
  return `ddc-status-tag--${key || 'pending'}`;
});
</script>

<template>
  <span
    v-if="label"
    class="ddc-status-tag"
    :class="toneClass"
  >{{ label }}</span>
</template>
