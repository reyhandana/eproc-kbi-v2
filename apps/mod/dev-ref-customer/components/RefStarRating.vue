<script setup>
/**
 * Rating bintang read-only (1–5) mirip mockup.
 */
import { computed } from 'vue';

const props = defineProps({
  /** Nilai rating 0–5. */
  modelValue: { type: [Number, null], default: null },
  /** Tampilkan angka di samping bintang. */
  showValue: { type: Boolean, default: false },
});

/** Nilai rating dibulatkan 0–5. */
const stars = computed(() => {
  const n = Number(props.modelValue);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.max(0, Math.min(5, Math.round(n)));
});

/** Teks nilai desimal (mis. 4.0). */
const valueText = computed(() => {
  const n = Number(props.modelValue);
  if (!Number.isFinite(n)) return '';
  return n.toFixed(1);
});
</script>

<template>
  <span class="drc-stars" :aria-label="`Rating ${valueText || stars}`">
    <i
      v-for="i in 5"
      :key="i"
      class="pi"
      :class="i <= stars ? 'pi-star-fill' : 'pi-star'"
      aria-hidden="true"
    />
    <span v-if="showValue && valueText" class="ml-1 text-sm font-medium text-color">{{ valueText }}</span>
  </span>
</template>
