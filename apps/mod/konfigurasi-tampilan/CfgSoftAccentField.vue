<script setup>
/**
 * Field soft per severity: mode otomatis / opacity / warna kustom.
 * Nilai model: '' | '0.12' | '#hex'
 */
import { computed, ref, watch } from 'vue';
import {
    FW_SOFT_MODE_OPTIONS,
    looksLikeCssColor,
    softModeFromValue,
} from '@/utils/fwAccentAppearance';
import { normalizeHexColor } from '@/utils/fwSidebarAppearance.js';

const props = defineProps({
    /** Label singkat (Primary, Success, …). */
    label: { type: String, required: true },
    /** Nilai soft mentah. */
    modelValue: { type: String, default: '' },
    /** Mode ringkas tanpa hint panjang (kartu severity). */
    compact: { type: Boolean, default: false },
    /** Warna pratinjau soft (hex/rgba). */
    softPreviewColor: { type: String, default: '' },
    /** Warna solid untuk teks badge pratinjau. */
    solidPreviewColor: { type: String, default: '' },
});

const emit = defineEmits(['update:modelValue']);

/** Cadangan hex saat mode kustom. */
const customHex = ref('#dbeafe');

/** Mode select ('' | opacity | __custom__). */
const mode = computed({
    get() {
        return softModeFromValue(props.modelValue);
    },
    set(v) {
        if (v === '__custom__') {
            const hex =
                looksLikeCssColor(props.modelValue) && props.modelValue !== '__custom__'
                    ? String(props.modelValue).trim()
                    : customHex.value;
            customHex.value = hex;
            emit('update:modelValue', hex);
            return;
        }
        emit('update:modelValue', v === null || v === undefined ? '' : String(v));
    },
});

watch(
    () => props.modelValue,
    (v) => {
        if (looksLikeCssColor(v)) {
            customHex.value = String(v).trim();
        }
    },
    { immediate: true },
);

/** Update hex kustom. */
function onHexUpdate(v) {
    customHex.value = v;
    emit('update:modelValue', v);
}

/** Normalisasi hex saat blur. */
function onHexBlur() {
    const normalized = normalizeHexColor(props.modelValue, customHex.value || '#dbeafe');
    customHex.value = normalized;
    emit('update:modelValue', normalized);
}
</script>

<template>
    <div class="cfg-soft-field flex flex-column gap-2 min-w-0">
        <label class="font-medium text-sm m-0">{{ compact ? 'Soft' : `Soft — ${label}` }}</label>
        <p v-if="!compact" class="m-0 text-xs text-color-secondary leading-snug">
            Latar lembut (highlight, badge). Kosong = otomatis dari warna solid.
        </p>
        <Select
            v-model="mode"
            :options="FW_SOFT_MODE_OPTIONS"
            option-label="label"
            option-value="value"
            class="w-full"
            size="small"
            :aria-label="`Soft ${label}`"
        />
        <div v-if="mode === '__custom__'" class="cfg-color-row flex align-items-stretch gap-2">
            <div class="cfg-color-picker-wrap shrink-0">
                <AppColorPicker
                    :model-value="modelValue"
                    disable-alpha
                    @update:model-value="onHexUpdate"
                />
            </div>
            <InputText
                :model-value="modelValue"
                class="flex-1 font-mono text-sm min-w-0"
                size="small"
                :aria-label="`Soft ${label} hex`"
                @update:model-value="onHexUpdate"
                @blur="onHexBlur"
            />
        </div>
        <div
            v-if="softPreviewColor"
            class="cfg-soft-preview"
            :style="{
                background: softPreviewColor,
                color: solidPreviewColor || 'inherit',
            }"
            :title="`Pratinjau soft ${label}`"
            aria-hidden="true"
        >
            <span class="cfg-soft-preview__dot" :style="{ background: solidPreviewColor }" />
            <span class="cfg-soft-preview__text">{{ label }}</span>
        </div>
    </div>
</template>
