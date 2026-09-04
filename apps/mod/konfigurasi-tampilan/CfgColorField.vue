<script setup>
import { normalizeHexColor } from '@/utils/fwSidebarAppearance.js';

const props = defineProps({
    field: {
        type: Object,
        required: true,
    },
    modelValue: {
        type: String,
        default: '',
    },
});

const emit = defineEmits(['update:modelValue']);

function onHexBlur() {
    const normalized = normalizeHexColor(props.modelValue, props.field.default_value ?? '#000000');
    emit('update:modelValue', normalized);
}
</script>

<template>
    <div class="cfg-color-field flex flex-column gap-2 min-w-0">
        <label :for="`cfg-hex-${field.meta_key}`" class="font-medium text-sm m-0">{{ field.label }}</label>
        <p v-if="field.hint" class="m-0 text-xs text-color-secondary leading-snug">{{ field.hint }}</p>
        <div class="cfg-color-row flex align-items-stretch gap-2">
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
