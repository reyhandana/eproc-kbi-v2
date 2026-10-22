<script setup>
/**
 * Donut kecil progress pengadaan (SVG, tanpa dependensi): persen di tengah, warna menurut kemajuan.
 */
import { computed } from 'vue';

const props = defineProps({
  /** Jumlah tahap selesai/dilewati. */
  done: { type: Number, default: 0 },
  /** Total tahap paket. */
  total: { type: Number, default: 0 },
  /** Diameter (rem). */
  size: { type: Number, default: 2.4 },
});

/** Persen 0–100 (dibulatkan); 0 bila tidak ada tahap. */
const pct = computed(() => (props.total > 0 ? Math.min(100, Math.round((props.done / props.total) * 100)) : 0));
/** Nada warna: selesai (hijau), berjalan (biru), belum mulai (abu). */
const tone = computed(() => (pct.value >= 100 ? 'done' : pct.value > 0 ? 'run' : 'idle'));
/** Teks tooltip / aksesibilitas. */
const label = computed(() => `Progress pengadaan ${pct.value}% (${props.done} dari ${props.total} tahap selesai)`);
</script>

<template>
  <span v-if="total > 0" class="pd" :class="`pd--${tone}`" :style="{ width: `${size}rem`, height: `${size}rem` }" :title="label" role="img" :aria-label="label">
    <svg viewBox="0 0 36 36" aria-hidden="true">
      <circle class="pd-track" cx="18" cy="18" r="15.9155" fill="none" stroke-width="4" />
      <circle
        class="pd-bar"
        cx="18"
        cy="18"
        r="15.9155"
        fill="none"
        stroke-width="4"
        stroke-linecap="round"
        :stroke-dasharray="`${pct} ${100 - pct}`"
        transform="rotate(-90 18 18)"
      />
    </svg>
    <span class="pd-text">{{ pct }}%</span>
  </span>
  <span v-else class="pd-none">—</span>
</template>

<style scoped>
.pd {
  position: relative;
  display: inline-grid;
  place-items: center;
  vertical-align: middle;
}
.pd svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.pd-track {
  stroke: color-mix(in srgb, var(--fw-text-muted, #64748b) 22%, transparent);
}
.pd-bar {
  stroke: var(--p-primary-color, var(--fw-accent, #3b66d1));
}
.pd--done .pd-bar {
  stroke: var(--p-green-500, #28c76f);
}
.pd--idle .pd-bar {
  stroke: transparent;
}
.pd-text {
  position: relative;
  font-size: 0.62rem;
  font-weight: 700;
  color: var(--fw-text, #0f172a);
}
.pd-none {
  color: var(--fw-text-muted, #64748b);
}
</style>
