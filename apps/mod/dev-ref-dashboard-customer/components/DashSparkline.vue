<script setup>
/**
 * Sparkline area+line SVG untuk kartu performa.
 */
import { computed } from 'vue';

const props = defineProps({
  /** Deret angka sparkline. */
  points: { type: Array, default: () => [] },
  /** Warna stroke. */
  color: { type: String, default: '#22c55e' },
});

/** Path line + area untuk SVG. */
const paths = computed(() => {
  const vals = (props.points || []).map((n) => Number(n) || 0);
  const w = 120;
  const h = 36;
  if (!vals.length) {
    return { line: '', area: '', w, h };
  }
  const max = Math.max(...vals, 1);
  const min = Math.min(...vals, 0);
  const span = Math.max(max - min, 1);
  const step = vals.length > 1 ? w / (vals.length - 1) : w;
  const coords = vals.map((v, i) => {
    const x = i * step;
    const y = h - ((v - min) / span) * (h * 0.75) - h * 0.1;
    return [x, y];
  });
  const line = coords.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const last = coords[coords.length - 1];
  const first = coords[0];
  const area = `${line} L${last[0].toFixed(1)},${h} L${first[0].toFixed(1)},${h} Z`;
  return { line, area, w, h };
});
</script>

<template>
  <div class="ddc-spark" aria-hidden="true">
    <svg
      :viewBox="`0 0 ${paths.w} ${paths.h}`"
      preserveAspectRatio="none"
    >
      <path
        :d="paths.area"
        :fill="color"
        fill-opacity="0.18"
      />
      <path
        :d="paths.line"
        fill="none"
        :stroke="color"
        stroke-width="1.75"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
  </div>
</template>
