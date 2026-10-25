<script setup>
/** Highlight kata kunci pencarian di sel tabel. */
import { computed } from 'vue';

const props = defineProps({
  /** Teks sumber. */
  text: { type: [String, Number], default: '' },
  /** Keyword terapan (kosong = tanpa highlight). */
  keyword: { type: String, default: '' },
});

/** HTML aman dengan mark pada kecocokan (escape dulu). */
const html = computed(() => {
  const raw = String(props.text ?? '');
  const kw = String(props.keyword ?? '').trim();
  const esc = (s) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  if (!kw) return esc(raw);
  const re = new RegExp(`(${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
  return esc(raw).replace(re, '<mark class="drc-hl-match">$1</mark>');
});
</script>

<template>
  <span v-html="html" />
</template>
