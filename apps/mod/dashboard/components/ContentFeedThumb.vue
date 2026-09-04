<script setup>
/**
 * Thumbnail berita/pengumuman — foto artikel atau siluet placeholder.
 */
import { computed, ref, watch } from 'vue';
import { resolveStorageUrlForBrowser } from '@/utils/storagePublicPath.js';

const props = defineProps({
    /** Baris berita/pengumuman dari payload dashboard. */
    item: { type: Object, required: true },
    /** Jenis konten untuk ikon siluet bila tidak ada gambar. */
    kind: { type: String, default: 'berita' },
});

/** URL gambar siap tampil di browser. */
const imageUrl = computed(() => {
    const raw = String(props.item?.gambar_url ?? '').trim();
    return raw ? resolveStorageUrlForBrowser(raw) : '';
});
/** True bila gambar gagal dimuat sehingga siluet dipakai. */
const imageFailed = ref(false);

watch(
    () => props.item,
    () => {
        imageFailed.value = false;
    },
);

/** Tampilkan foto hanya jika URL valid dan tidak error load. */
const showImage = computed(() => Boolean(imageUrl.value) && !imageFailed.value);

/** Ikon siluet sesuai jenis konten. */
const placeholderIcon = computed(() =>
    props.kind === 'pengumuman' ? 'pi pi-megaphone' : 'pi pi-image',
);
</script>

<template>
    <span class="dash-feed-thumb" aria-hidden="true">
        <img
            v-if="showImage"
            :src="imageUrl"
            :alt="item.judul || 'Gambar artikel'"
            class="dash-feed-thumb-image"
            @error="imageFailed = true"
        >
        <span v-else class="dash-feed-thumb-placeholder" :class="`is-${kind}`">
            <i :class="placeholderIcon" />
        </span>
    </span>
</template>
