<script setup>
/**
 * Badge status pelanggan/order — label mockup (LEAD, COMPLETED, …).
 */
import { computed } from 'vue';
import { customerStatusLabel, orderStatusLabel } from '../helpers.ts';

const props = defineProps({
  /** Nilai status mentah dari DB / API. */
  status: { type: [String, null], default: null },
  /** `customer` | `order` — menentukan mapping label. */
  kind: { type: String, default: 'customer' },
});

/** Label yang ditampilkan di badge. */
const label = computed(() => {
  if (props.kind === 'order') return orderStatusLabel(props.status);
  return customerStatusLabel(props.status);
});

/** Modifier CSS tone berdasarkan label tampilan. */
const toneClass = computed(() => {
  const key = String(label.value || '')
    .toLowerCase()
    .replace(/\s+/g, '-');
  return `dsc-status-tag--${key || 'inactive'}`;
});
</script>

<template>
  <span
    v-if="label"
    class="dsc-status-tag"
    :class="toneClass"
  >{{ label }}</span>
</template>
