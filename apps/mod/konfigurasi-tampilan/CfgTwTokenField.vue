<script setup>
import { TW_TOKEN_SWATCH_LAYOUT_CLASS_SM } from '@/utils/fwTwAppearance';
import { twTokenSwatchStyle } from '@/utils/fwThemeResolve';

const props = defineProps({
    field: {
        type: Object,
        required: true,
    },
    modelValue: {
        type: String,
        default: '',
    },
    fallbackToken: {
        type: String,
        default: 'blue-600',
    },
    /** Sembunyikan hint (mis. kartu severity yang sudah punya judul). */
    hideHint: {
        type: Boolean,
        default: false,
    },
    /** Label override singkat. */
    label: {
        type: String,
        default: '',
    },
    /** Sembunyikan label (mis. kartu severity yang sudah punya judul). */
    hideLabel: {
        type: Boolean,
        default: false,
    },
});

const emit = defineEmits(['update:modelValue']);

/** Style swatch dari token Tailwind. */
function swatchStyle(token) {
    return twTokenSwatchStyle(token, props.fallbackToken);
}

const twTokenSelectPt = {
    root: { class: 'w-full min-w-0' },
    label: {
        class: 'overflow-visible whitespace-nowrap max-w-none w-full',
        style: { textOverflow: 'clip' },
    },
    dropdown: { class: 'shrink-0' },
    overlay: { style: { minWidth: '15rem', width: 'max-content', maxWidth: 'min(100vw - 2rem, 22rem)' } },
    listContainer: { style: { minWidth: '15rem' } },
    option: { class: 'whitespace-nowrap' },
};
</script>

<template>
    <div class="cfg-tw-token-field flex flex-column gap-2 min-w-0">
        <label
            v-if="!hideLabel"
            :for="`cfg-${field.meta_key}`"
            class="font-medium text-sm m-0"
            >{{ label || field.label }}</label
        >
        <p v-if="!hideHint && field.hint" class="m-0 text-xs text-color-secondary leading-snug">
            {{ field.hint }}
        </p>
        <Select
            :input-id="`cfg-${field.meta_key}`"
            :model-value="modelValue"
            :options="field.select_options ?? []"
            option-label="label"
            option-value="value"
            filter
            filter-placeholder="Cari token…"
            class="cfg-tw-token-select w-full"
            size="small"
            scroll-height="16rem"
            append-to="body"
            :pt="twTokenSelectPt"
            :aria-label="label || field.label"
            @update:model-value="emit('update:modelValue', $event)"
        >
            <template #option="{ option }">
                <span class="inline-flex align-items-center gap-2 whitespace-nowrap">
                    <span
                        :class="TW_TOKEN_SWATCH_LAYOUT_CLASS_SM"
                        :style="swatchStyle(option.value)"
                        aria-hidden="true"
                    />
                    <span class="font-mono text-sm">{{ option.value }}</span>
                </span>
            </template>
            <template #value="{ value }">
                <span v-if="value" class="cfg-tw-token-value" :title="value">
                    <span
                        :class="TW_TOKEN_SWATCH_LAYOUT_CLASS_SM"
                        class="shrink-0"
                        :style="swatchStyle(value)"
                        aria-hidden="true"
                    />
                    <span class="cfg-tw-token-value__text">{{ value }}</span>
                </span>
            </template>
        </Select>
    </div>
</template>
