<script setup>
/**
 * Highlight kata kunci pencarian di sel teks (lokal modul, pola dev-ref-customer).
 */
import { computed } from 'vue';
import { highlightKeywordParts } from '@/utils/highlight.js';

const props = defineProps({
  /** Teks sumber. */
  text: { type: [String, Number, null], default: '' },
  /** Keyword aktif (applied). */
  keyword: { type: String, default: '' },
});

/** Segmen teks + flag match. */
const parts = computed(() => highlightKeywordParts(props.text, props.keyword));
</script>

<template>
  <span>
    <template v-for="(part, idx) in parts" :key="idx">
      <mark v-if="part.match" class="drc-hl-match">{{ part.text }}</mark>
      <template v-else>{{ part.text }}</template>
    </template>
  </span>
</template>
