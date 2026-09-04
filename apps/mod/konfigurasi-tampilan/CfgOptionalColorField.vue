<script setup>
// ── Field warna opsional: kosong = ikuti tema, toggle untuk warna kustom ──
import { ref, computed } from 'vue';
import ToggleSwitch from 'primevue/toggleswitch';
import { normalizeHexColor } from '@/utils/fwSidebarAppearance.js';

const props = defineProps({
    /** Definisi field (meta_key, label, hint). */
    field: {
        type: Object,
        required: true,
    },
    /** Nilai hex; string kosong berarti mengikuti tema. */
    modelValue: {
        type: String,
        default: '',
    },
    /** Warna awal saat toggle kustom pertama kali diaktifkan. */
    fallbackColor: {
        type: String,
        default: '#e2e8f0',
    },
    /** Sembunyikan hint panjang (panel state ringkas). */
    hideHint: {
        type: Boolean,
        default: false,
    },
});

const emit = defineEmits(['update:modelValue']);

/** Cadangan warna terakhir agar toggle off→on mengembalikan pilihan user. */
const lastColor = ref(String(props.modelValue ?? '').trim() || props.fallbackColor);

/** Toggle: true = pakai warna kustom, false = ikuti tema (nilai kosong). */
const customEnabled = computed({
    get() {
        return String(props.modelValue ?? '').trim() !== '';
    },
    set(enabled) {
        if (enabled) {
            emit('update:modelValue', lastColor.value || props.fallbackColor);
        } else {
            const current = String(props.modelValue ?? '').trim();
            if (current) {
                lastColor.value = current;
            }
            emit('update:modelValue', '');
        }
    },
});

/** Normalisasi hex saat blur input teks. */
function onHexBlur() {
    const normalized = normalizeHexColor(props.modelValue, lastColor.value || props.fallbackColor);
    emit('update:modelValue', normalized);
}
</script>

<template>
    <div class="cfg-optional-color-field flex flex-column gap-2 min-w-0">
        <div class="flex align-items-center justify-content-between gap-2">
            <label :for="`cfg-hex-${field.meta_key}`" class="font-medium text-sm m-0">{{ field.label }}</label>
            <div class="flex align-items-center gap-2 shrink-0">
                <span class="text-xs text-color-secondary">{{ customEnabled ? 'Kustom' : 'Ikuti tema' }}</span>
                <ToggleSwitch v-model="customEnabled" :aria-label="`Warna kustom ${field.label}`" />
            </div>
        </div>
        <p v-if="!hideHint && field.hint" class="m-0 text-xs text-color-secondary leading-snug">{{ field.hint }}</p>
        <div v-if="customEnabled" class="cfg-color-row flex align-items-stretch gap-2">
            <div class="cfg-color-picker-wrap shrink-0">
                <AppColorPicker
                    :model-value="modelValue"
                    disable-alpha
                    @update:model-value="emit('update:modelValue', $event)"
                />
            </div>
            <InputText
                :id="`cfg-hex-${field.meta_key}`"
                :model-value="modelValue"
                class="flex-1 font-mono text-sm min-w-0"
                size="small"
                :aria-label="`${field.label} hex`"
                @update:model-value="emit('update:modelValue', $event)"
                @blur="onHexBlur"
            />
        </div>
    </div>
</template>
