<script setup>
import { computed, ref, watch } from 'vue';
import { brandLogoSrc } from '@/utils/fwBranding';
import kbiLogoUrl from '../../../img/kbi/logo-kbi.png';

const props = defineProps({
    /** Slot logo: `app` (sidebar/header), `app-short` (sidebar collapsed), atau `login`. */
    variant: {
        type: String,
        required: true,
        validator: (v) => v === 'app' || v === 'app-short' || v === 'login',
    },
    /** Path relatif logo di fw_meta (kosong = fallback). */
    logoPath: {
        type: String,
        default: '',
    },
    /** Lebar tampilan (CSS). */
    width: {
        type: String,
        default: '40px',
    },
    /** Tinggi tampilan (CSS). */
    height: {
        type: String,
        default: '40px',
    },
    /** Cache-bust setelah unggah. */
    cacheKey: {
        type: [String, Number],
        default: '',
    },
    /** Kelas tambahan pada wrapper. */
    wrapperClass: {
        type: String,
        default: '',
    },
});

/** Tampilkan placeholder bila belum ada logo atau gagal muat. */
const useFallback = ref(!props.logoPath);

/** URL endpoint streaming logo PNG. */
const imgSrc = computed(() => {
    if (!props.logoPath) {
        return '';
    }
    return brandLogoSrc(props.variant, props.cacheKey);
});

/** Gaya kotak logo (object-fit contain). */
const boxStyle = computed(() => ({
    width: props.width,
    height: props.height,
    minWidth: props.width,
    minHeight: props.height,
}));

watch(
    () => props.logoPath,
    (path) => {
        useFallback.value = !path;
    },
);

/** Kembali ke placeholder jika gambar error. */
function onImgError() {
    useFallback.value = true;
}

/** Sembunyikan placeholder saat gambar sukses dimuat. */
function onImgLoad() {
    useFallback.value = false;
}
</script>

<template>
    <div
        class="fw-brand-logo inline-flex shrink-0 items-center justify-center overflow-hidden"
        :class="wrapperClass"
        :style="boxStyle"
    >
        <img
            v-if="logoPath && !useFallback"
            :src="imgSrc"
            alt=""
            class="fw-brand-logo__img h-full w-full object-contain"
            @error="onImgError"
            @load="onImgLoad"
        />
        <img v-else :src="kbiLogoUrl" alt="KBI" class="fw-brand-logo__img h-full w-full object-contain" />
    </div>
</template>
