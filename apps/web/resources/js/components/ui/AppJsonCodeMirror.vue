<script setup>
import CodeMirror from 'vue-codemirror6';
import { json, jsonParseLinter } from '@codemirror/lang-json';

const props = defineProps({
    /** Teks JSON yang ditampilkan / diedit. */
    modelValue: { type: String, default: '{}' },
    /** Mode gelap CodeMirror (selaras tema aplikasi). */
    dark: { type: Boolean, default: false },
    /** Placeholder saat konten kosong. */
    placeholder: { type: String, default: '{}' },
    /** Mode lihat saja (tanpa edit). */
    readonly: { type: Boolean, default: false },
    /** Soft-wrap baris panjang. */
    wrap: { type: Boolean, default: false },
});

const emit = defineEmits(['update:modelValue']);

/** Bahasa JSON untuk highlighting. */
const jsonLang = json();
/** Linter parse JSON (hanya mode edit). */
const jsonLinter = jsonParseLinter();

/** Teruskan perubahan hanya jika bukan mode readonly. */
function onUpdate(value) {
    if (!props.readonly) emit('update:modelValue', value);
}
</script>

<template>
    <CodeMirror
        :model-value="modelValue"
        :basic="true"
        :lang="jsonLang"
        :linter="readonly ? undefined : jsonLinter"
        :gutter="true"
        :dark="dark"
        :readonly="readonly"
        :wrap="wrap"
        :placeholder="placeholder"
        class="fw-json-editor"
        :class="{ 'fw-json-editor--readonly': readonly }"
        @update:model-value="onUpdate"
    />
</template>

<style scoped>
.fw-json-editor {
    font-family: ui-monospace, 'Cascadia Code', 'Fira Code', monospace !important;
    font-size: 12px !important;
    line-height: 1.5 !important;
    min-height: 12rem;
    border: 1px solid var(--fw-border);
    border-radius: var(--fw-radius);
    overflow: hidden;
    background: var(--fw-bg2, var(--p-surface-ground));
}

.fw-json-editor :deep(.cm-editor) {
    min-height: 12rem;
}

.fw-json-editor :deep(.cm-scroller) {
    min-height: 12rem;
}

.fw-json-editor :deep(.cm-content) {
    padding: 0.75rem;
}

.fw-json-editor--readonly {
    max-height: 20rem;
}

.fw-json-editor--readonly :deep(.cm-editor),
.fw-json-editor--readonly :deep(.cm-scroller) {
    max-height: 20rem;
}
</style>
