<script setup>
/**
 * Modul dokumentasi teknis — embed halaman PrimeVue AutoComplete via iframe.
 */
import { ref } from 'vue';
import Button from 'primevue/button';
import Message from 'primevue/message';
import '~modules/doc-teknis/doc-teknis.css';

/** URL dokumentasi PrimeVue AutoComplete yang di-embed. */
const DOC_IFRAME_SRC = 'https://primevue.dev/autocomplete/';

/** Flag error saat iframe gagal dimuat (mis. diblokir oleh situs target). */
const iframeLoadError = ref(false);

/** Buka dokumentasi di tab browser baru. */
function openExternalDoc() {
    window.open(DOC_IFRAME_SRC, '_blank', 'noopener,noreferrer');
}

/** Tangani gagal muat iframe — tampilkan fallback tautan eksternal. */
function onIframeError() {
    iframeLoadError.value = true;
}
</script>

<template>
    <div class="module-doc-teknis doc-teknis-embed" style="font-size: var(--fw-font-size-md)">
        <header class="doc-teknis-embed-header">
            <span class="inline-flex align-items-center gap-2 font-semibold">
                <i class="pi pi-file" aria-hidden="true" />
                Dokumentasi PrimeVue — AutoComplete
            </span>
            <Button
                label="Buka di tab baru"
                icon="pi pi-external-link"
                size="small"
                severity="secondary"
                outlined
                aria-label="Buka dokumentasi PrimeVue AutoComplete di tab baru"
                @click="openExternalDoc"
            />
        </header>

        <Message
            v-if="iframeLoadError"
            severity="warn"
            :closable="false"
            class="doc-teknis-embed-fallback"
        >
            Halaman tidak dapat ditampilkan dalam iframe. Gunakan tombol
            <strong>Buka di tab baru</strong> di atas.
        </Message>

        <div v-else class="doc-teknis-iframe-wrap">
            <iframe
                class="doc-teknis-iframe"
                :src="DOC_IFRAME_SRC"
                title="Dokumentasi PrimeVue AutoComplete"
                loading="lazy"
                referrerpolicy="no-referrer-when-downgrade"
                @error="onIframeError"
            />
        </div>
    </div>
</template>
