<script setup>
/**
 * Rating bintang read-only (1–5).
 */
import { computed } from 'vue';

const props = defineProps({
  /** Nilai rating 0–5. */
  modelValue: { type: [Number, null], default: null },
});

/** Nilai rating dibulatkan 0–5. */
const stars = computed(() => {
  const n = Number(props.modelValue);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.max(0, Math.min(5, Math.round(n)));
});
</script>

<template>
  <span class="ddc-stars" :aria-label="`Rating ${stars}`">
    <i
      v-for="i in 5"
      :key="i"
      class="pi"
      :class="i <= stars ? 'pi-star-fill' : 'pi-star'"
      aria-hidden="true"
    />
  </span>
</template>
