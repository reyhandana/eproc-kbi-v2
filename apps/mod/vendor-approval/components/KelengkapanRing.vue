<script setup>
/**
 * Indikator kelengkapan profil: cincin bulat dengan persen di tengah.
 */
import { computed } from 'vue';

const props = defineProps({
  /** Persen kelengkapan 0–100. */
  percent: { type: Number, default: 0 },
});

/** Nilai persen terclamp untuk aria, gradien, dan label. */
const pct = computed(() => {
  const n = Number(props.percent ?? 0);
  if (!Number.isFinite(n)) return 0;
  return Math.min(100, Math.max(0, Math.round(n)));
});
</script>

<template>
  <span
    class="pl-kelengkapan-ring"
    role="progressbar"
    :aria-valuenow="pct"
    aria-valuemin="0"
    aria-valuemax="100"
    :aria-label="`Kelengkapan profil ${pct} persen`"
  >
    <span class="pl-kelengkapan-ring__track" :style="{ '--pct': pct }" aria-hidden="true"></span>
    <span class="pl-kelengkapan-ring__label">{{ pct }}%</span>
  </span>
</template>
