<script setup>
import { computed, useAttrs } from 'vue';
import { menuIconContainerClass, normalizeIconShape } from '@/utils/iconField';

defineOptions({ inheritAttrs: false });

const props = defineProps({
    /** Kelas ikon (PrimeIcons / Tabler; legacy Font Awesome → Tabler). */
    icon: {
        type: String,
        default: '',
    },
    /** Kelas dari slot PrimeVue (ukuran/layout). */
    glyphClass: {
        type: String,
        default: '',
    },
    iconStyle: {
        type: Object,
        default: null,
    },
    iconColorClass: {
        type: String,
        default: '',
    },
    /** plain | circle | rounded */
    shape: {
        type: String,
        default: 'plain',
    },
});

const attrs = useAttrs();

const normalizedShape = computed(() => normalizeIconShape(props.shape));

/** Ada warna khusus (hex / severity) — hover/active sidebar tidak menimpa. */
const hasCustomColor = computed(() => {
    if (String(props.iconColorClass ?? '').trim()) {
        return true;
    }
    const c = props.iconStyle?.color;
    return c != null && String(c).trim() !== '';
});

const glyphClasses = computed(() =>
    [
        props.glyphClass,
        props.icon,
        props.iconColorClass,
        hasCustomColor.value ? 'fw-menu-icon--custom-color' : '',
    ].filter(Boolean),
);

/** Kelas dari PrimeVue (headericon menggabungkan kelas ikon ke root slot). */
const rootClasses = computed(() => attrs.class);
</script>

<template>
    <i
        v-if="normalizedShape === 'plain'"
        :class="[glyphClasses, rootClasses]"
        :style="iconStyle || undefined"
        aria-hidden="true"
    />
    <span v-else :class="[menuIconContainerClass(normalizedShape), rootClasses]" aria-hidden="true">
        <i :class="glyphClasses" class="fw-menu-icon__glyph" :style="iconStyle || undefined" />
    </span>
</template>
