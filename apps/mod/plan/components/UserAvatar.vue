<script setup>
/**
 * Avatar lingkaran berisi inisial nama; warna tetap per nama.
 */
import { computed } from 'vue';
import { initialsOf } from '../../_shared/eprocDetailRules.ts';

const props = defineProps({
  /** Nama lengkap pengguna. */
  name: { type: String, default: '' },
  /** Ukuran: sm | md. */
  size: { type: String, default: 'md' },
});

/** Pasangan warna latar/teks yang dipilih deterministik dari nama. */
const TINTS = [
  ['#dbeafe', '#1d4ed8'],
  ['#ede9fe', '#6d28d9'],
  ['#dcfce7', '#15803d'],
  ['#fef3c7', '#b45309'],
  ['#fce7f3', '#be185d'],
  ['#e0f2fe', '#0369a1'],
];

/** Inisial yang ditampilkan. */
const initials = computed(() => initialsOf(props.name));

/** Gaya warna berdasarkan hash nama. */
const tint = computed(() => {
  let h = 0;
  for (const ch of String(props.name || '?')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const [bg, fg] = TINTS[h % TINTS.length];
  return { background: bg, color: fg };
});
</script>

<template>
  <span class="pl-avatar" :class="`pl-avatar--${size}`" :style="tint" :title="name" aria-hidden="true">{{ initials }}</span>
</template>
