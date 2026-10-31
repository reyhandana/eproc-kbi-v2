<script setup>
/**
 * Avatar penyedia: logo bila `vendor_logo_url` ada; selain itu inisial nama (nantinya logo menggantikan placeholder).
 */
import { computed, ref, watch } from 'vue';
import { initialsOf } from '../../_shared/eprocDetailRules.ts';

const props = defineProps({
  /** Nama penyedia (inisial & tooltip). */
  name: { type: String, default: '' },
  /** URL logo (`vendor_logo_url`); opsional. */
  logoUrl: { type: String, default: '' },
  /** Ukuran: sm (tabel) | md | lg (hero detail). */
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

/** True bila gambar logo gagal dimuat. */
const imageFailed = ref(false);
watch(
  () => props.logoUrl,
  () => {
    imageFailed.value = false;
  },
);

/** URL logo yang sudah dipangkas. */
const logoSrc = computed(() => String(props.logoUrl ?? '').trim());

/** Gambar dipakai hanya bila URL ada dan belum gagal. */
const showLogo = computed(() => logoSrc.value !== '' && !imageFailed.value);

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
  <span
    class="pl-vendor-avatar"
    :class="`pl-vendor-avatar--${size}`"
    :style="showLogo ? undefined : tint"
    :title="name"
    aria-hidden="true"
  >
    <img v-if="showLogo" :src="logoSrc" :alt="name" @error="imageFailed = true" />
    <template v-else>{{ initials }}</template>
  </span>
</template>
