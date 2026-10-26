<script setup>
import { computed } from 'vue';
import { initialsOf } from '../../_shared/eprocDetailRules.ts';

/** Nama untuk inisial & warna. */
const props = defineProps({
  name: { type: String, default: '' },
  /** sm | md | lg */
  size: { type: String, default: 'md' },
});

/** Palet warna avatar (hash nama). */
const TINTS = [
  ['#dbeafe', '#1d4ed8'],
  ['#ede9fe', '#6d28d9'],
  ['#dcfce7', '#15803d'],
  ['#fef3c7', '#b45309'],
  ['#fce7f3', '#be185d'],
  ['#e0f2fe', '#0369a1'],
];

/** Inisial tampilan. */
const initials = computed(() => initialsOf(props.name));

/** Warna latar/teks dari hash nama. */
const tint = computed(() => {
  let h = 0;
  for (const ch of String(props.name || '?')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const [bg, fg] = TINTS[h % TINTS.length];
  return { background: bg, color: fg };
});
</script>

<template>
  <span
    class="mo-avatar"
    :class="`mo-avatar--${size}`"
    :style="tint"
    :title="name"
    aria-hidden="true"
  >{{ initials }}</span>
</template>
