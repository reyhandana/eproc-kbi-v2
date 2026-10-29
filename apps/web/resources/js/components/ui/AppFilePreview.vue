<script setup>
/**
 * Pratinjau berkas inline (PDF, gambar, Office, teks) lewat document-viewer.
 * Dokumen internal memakai renderer lokal — tidak dikirim ke Microsoft/Google.
 */
import { computed } from 'vue';

const props = defineProps({
    /** URL, path, atau kosong bila belum ada berkas. */
    url: { type: String, default: '' },
    /** Nama tampilan. Ekstensi diambil dari URL bila nama belum berekstensi. */
    fileName: { type: String, default: '' },
    /** MIME asli (mis. application/pdf). URL tidak dipakai sebagai MIME. */
    mimeType: { type: String, default: '' },
    /** Tinggi penampil. `100%` mengisi induk yang sudah punya tinggi. */
    height: { type: String, default: '100%' },
});

/** URL trim; kosong = keadaan kosong. */
const src = computed(() => String(props.url || '').trim());

/** Segmen nama terakhir dari URL. */
function leafName(url) {
    const raw = String(url || '').split(/[?#]/)[0].split('/').filter(Boolean).pop() || '';
    try {
        return decodeURIComponent(raw);
    } catch {
        return raw;
    }
}

/** Nama berkas untuk deteksi format penampil. */
const filename = computed(() => {
    const fromUrl = leafName(src.value);
    const label = String(props.fileName || '').trim();
    const ext = (fromUrl.match(/\.([a-z0-9]{1,8})$/i) || [])[1];
    if (label && ext && !/\.[a-z0-9]{1,8}$/i.test(label)) return `${label}.${ext}`;
    return label || fromUrl || 'berkas';
});

/** MIME hanya bila berbentuk type/subtype, bukan path. */
const mime = computed(() => {
    const raw = String(props.mimeType || '').trim();
    return /^[\w.+-]+\/[\w.+-]+$/.test(raw) ? raw : '';
});
</script>

<template>
    <div class="app-file-preview">
        <div v-if="!src" class="app-file-preview__empty">
            <i class="pi pi-file" aria-hidden="true"></i>
            <p>Tidak ada berkas untuk ditampilkan.</p>
        </div>
        <document-viewer
            v-else
            :key="src"
            :src="src"
            :filename="filename"
            :mime-type="mime"
            viewer-default="local"
            :docx-fit-width="true"
            :allow-download="true"
            :height="height"
            width="100%"
        />
    </div>
</template>

<style scoped>
.app-file-preview {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    height: 100%;
}

.app-file-preview :deep(.dv-root) {
    flex: 1 1 auto;
    min-height: 0;
    max-width: 100%;
    height: 100% !important;
    max-height: 100%;
}

.app-file-preview :deep(.dv-content) {
    min-height: 0;
}

.app-file-preview :deep(.dv-stage) {
    min-height: 0;
}

.app-file-preview__empty {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.35rem;
    min-height: 12rem;
    height: 100%;
    padding: 1.25rem 0.75rem;
    text-align: center;
    color: var(--p-text-muted-color, #64748b);
    background: var(--p-content-background, #fff);
    border: 1px dashed var(--fw-border, var(--p-content-border-color));
    border-radius: var(--fw-radius, 0.7rem);
}

.app-file-preview__empty .pi {
    font-size: 1.5rem;
    opacity: 0.7;
}

.app-file-preview__empty p {
    margin: 0;
}
</style>
