<script setup>
import { computed } from 'vue';
import { Ckeditor } from '@ckeditor/ckeditor5-vue';
import {
    BlockQuote,
    Bold,
    ClassicEditor,
    Essentials,
    Heading,
    Italic,
    Link,
    List,
    Paragraph,
    Underline,
} from 'ckeditor5';
import idTranslations from 'ckeditor5/translations/id.js';
import 'ckeditor5/ckeditor5.css';

/** HTML isi tiket atau balasan. */
const model = defineModel({ type: String, default: '' });

const props = defineProps({
    /** Kunci editor saat halaman masih memuat atau tidak boleh diubah. */
    disabled: { type: Boolean, default: false },
});

/** Kelas editor CKEditor 5. */
const editor = ClassicEditor;

/** Toolbar ringkas berbahasa Indonesia. Lisensi GPL sesuai paket ckeditor5. */
const config = computed(() => ({
    licenseKey: 'GPL',
    language: 'id',
    translations: [idTranslations],
    plugins: [Essentials, Paragraph, Bold, Italic, Underline, Heading, Link, List, BlockQuote],
    toolbar: props.disabled
        ? []
        : ['undo', 'redo', '|', 'heading', '|', 'bold', 'italic', 'underline', '|', 'link', 'bulletedList', 'numberedList', 'blockQuote'],
    heading: {
        options: [
            { model: 'paragraph', title: 'Paragraf', class: 'ck-heading_paragraph' },
            { model: 'heading2', view: 'h2', title: 'Judul bagian', class: 'ck-heading_heading2' },
            { model: 'heading3', view: 'h3', title: 'Subbagian', class: 'ck-heading_heading3' },
        ],
    },
}));
</script>

<template>
    <Ckeditor v-model="model" :editor="editor" :config="config" :disabled="disabled" />
</template>
