<script setup>
/**
 * Avatar bulat pengirim chat: logo/foto bila ada, selain itu inisial nama dengan warna tetap per nama.
 */
import { computed, ref, watch } from 'vue';
import { initialsOf } from '../../_shared/eprocDetailRules.ts';

const props = defineProps({
  /** Nama pengirim (untuk inisial & tooltip). */
  name: { type: String, default: '' },
  /** URL logo/foto (opsional). */
  src: { type: String, default: '' },
  /** Ikon PrimeIcons pengganti inisial (mis. panitia tanpa nama). */
  icon: { type: String, default: '' },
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

/** True bila gambar gagal dimuat (kembali ke inisial). */
const gagal = ref(false);
watch(() => props.src, () => { gagal.value = false; });

/** Gambar dipakai hanya bila URL ada dan belum gagal. */
const tampilGambar = computed(() => String(props.src || '').trim() !== '' && !gagal.value);

/** Inisial yang ditampilkan. */
const initials = computed(() => initialsOf(props.name));

/** Warna latar/teks berdasarkan hash nama. */
const tint = computed(() => {
  let h = 0;
  for (const ch of String(props.name || '?')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const [bg, fg] = TINTS[h % TINTS.length];
  return { background: bg, color: fg };
});
</script>

<template>
  <span class="sap-avatar" :style="tampilGambar ? undefined : tint" :title="name" aria-hidden="true">
    <img v-if="tampilGambar" :src="src" :alt="name" @error="gagal = true" />
    <i v-else-if="icon && !name" :class="icon"></i>
    <template v-else>{{ initials }}</template>
  </span>
</template>
