<script setup>
/**
 * Badge status lokal modul dev-user-group-management (tiru pola RefStatusTag).
 * Bisa pakai tone preset atau warna custom (hex) untuk tag group.
 */
import { computed } from 'vue';

const props = defineProps({
  /** Teks status. */
  label: { type: String, default: '' },
  /** Tone: green | amber | red | blue | gray — diabaikan jika `color` valid. */
  tone: { type: String, default: 'gray' },
  /** Warna custom #RRGGBB / #RGB — mengalahkan tone. */
  color: { type: String, default: '' },
  /**
   * Bentuk: pill (kapsul, status) | box (kotak rounded, label group).
   */
  shape: { type: String, default: 'pill' },
});

/** Hex ternormalisasi atau null. */
const customHex = computed(() => {
  let s = String(props.color || '').trim().toLowerCase();
  if (!s) return null;
  if (!s.startsWith('#')) s = `#${s}`;
  if (/^#[0-9a-f]{3}$/.test(s)) {
    const r = s[1];
    const g = s[2];
    const b = s[3];
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  return null;
});

/** Modifier CSS tone (jika tidak ada color custom). */
const toneClass = computed(() => {
  if (customHex.value) return 'ugm-status-tag--custom';
  const t = String(props.tone || 'gray').toLowerCase();
  const allowed = new Set(['green', 'amber', 'red', 'blue', 'gray']);
  return `ugm-status-tag--${allowed.has(t) ? t : 'gray'}`;
});

/** Modifier bentuk tag. */
const shapeClass = computed(() =>
  props.shape === 'box' ? 'ugm-status-tag--box' : 'ugm-status-tag--pill',
);

/** Inline style untuk warna custom. */
const customStyle = computed(() => {
  const hex = customHex.value;
  if (!hex) return undefined;
  return {
    background: `color-mix(in srgb, ${hex} 14%, transparent)`,
    color: hex,
    borderColor: `color-mix(in srgb, ${hex} 35%, transparent)`,
  };
});
</script>

<template>
  <span
    v-if="label"
    class="ugm-status-tag"
    :class="[toneClass, shapeClass]"
    :style="customStyle"
  >{{ label }}</span>
</template>

<style scoped>
.ugm-status-tag {
  display: inline-flex;
  align-items: center;
  padding: 0.15rem 0.55rem;
  font-size: 0.7rem;
  font-weight: 600;
  letter-spacing: 0.02em;
  line-height: 1.4;
  white-space: nowrap;
  border: 1px solid transparent;
}

.ugm-status-tag--pill {
  border-radius: 999px;
}

.ugm-status-tag--box {
  border-radius: 0.35rem;
  padding: 0.12rem 0.45rem;
}

.ugm-status-tag--green {
  background: color-mix(in srgb, var(--p-green-500, #22c55e) 14%, transparent);
  color: var(--p-green-500, #22c55e);
  border-color: color-mix(in srgb, var(--p-green-500, #22c55e) 28%, transparent);
}

.ugm-status-tag--amber {
  background: color-mix(in srgb, var(--p-orange-500, #f59e0b) 14%, transparent);
  color: var(--p-orange-500, #f59e0b);
  border-color: color-mix(in srgb, var(--p-orange-500, #f59e0b) 28%, transparent);
}

.ugm-status-tag--red {
  background: color-mix(in srgb, var(--p-red-500, #ef4444) 14%, transparent);
  color: var(--p-red-500, #ef4444);
  border-color: color-mix(in srgb, var(--p-red-500, #ef4444) 28%, transparent);
}

.ugm-status-tag--blue {
  background: color-mix(in srgb, var(--p-blue-500, #3b82f6) 14%, transparent);
  color: var(--p-blue-500, #3b82f6);
  border-color: color-mix(in srgb, var(--p-blue-500, #3b82f6) 28%, transparent);
}

.ugm-status-tag--gray {
  background: color-mix(in srgb, var(--fw-text-muted, #64748b) 14%, transparent);
  color: var(--fw-text-muted, var(--p-text-muted-color, #64748b));
  border-color: color-mix(in srgb, var(--fw-text-muted, #64748b) 28%, transparent);
}

.ugm-status-tag--custom {
  /* warna dari :style inline */
}
</style>
