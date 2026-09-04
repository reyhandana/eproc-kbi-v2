<script setup>
import { computed } from 'vue';
import { highlightKeywordParts } from '@/utils/highlight.js';

const props = defineProps({
    /** Teks sel (string/number). */
    text: { type: [String, Number], default: '' },
    /** Kata kunci pencarian — biasanya keyword yang sudah diterapkan ke API. */
    keyword: { type: String, default: '' },
    /** Elemen pembungkus per segmen non-match (default inline). */
    tag: { type: String, default: 'span' },
});

/** Segmen teks untuk render mark pada kecocokan keyword. */
const parts = computed(() => highlightKeywordParts(props.text, props.keyword));
</script>

<template>
    <component :is="tag" class="app-highlight-text">
        <template v-for="(part, index) in parts" :key="index">
            <mark v-if="part.match" class="fw-search-highlight">{{ part.text }}</mark>
            <template v-else>{{ part.text }}</template>
        </template>
    </component>
</template>
