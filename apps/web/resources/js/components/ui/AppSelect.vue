<script setup>
import VueMultiselect from 'vue-multiselect';

defineProps({
    modelValue: {
        type: [String, Number, Object, Array],
        default: null,
    },
    options: {
        type: Array,
        default: () => [],
    },
    placeholder: {
        type: String,
        default: 'Pilih...',
    },
    label: {
        type: String,
        default: '',
    },
    multiple: {
        type: Boolean,
        default: false,
    },
    trackBy: {
        type: String,
        default: 'value',
    },
    labelKey: {
        type: String,
        default: 'label',
    },
    disabled: {
        type: Boolean,
        default: false,
    },
    searchable: {
        type: Boolean,
        default: true,
    },
    allowEmpty: {
        type: Boolean,
        default: true,
    },
});

const emit = defineEmits(['update:modelValue']);
</script>

<template>
    <div class="app-select">
        <label v-if="label" class="app-select-label">{{ label }}</label>
        <VueMultiselect
            :model-value="modelValue"
            :options="options"
            :placeholder="placeholder"
            :multiple="multiple"
            :track-by="trackBy"
            :label="labelKey"
            :disabled="disabled"
            :searchable="searchable"
            :allow-empty="allowEmpty"
            :close-on-select="!multiple"
            select-label=""
            selected-label=""
            deselect-label=""
            @update:model-value="emit('update:modelValue', $event)"
        />
    </div>
</template>

<style src="vue-multiselect/dist/vue-multiselect.css"></style>

<style scoped>
.app-select {
    display: block;
}

.app-select-label {
    display: block;
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--fw-text-muted, #64748b);
    margin-bottom: 4px;
}

:deep(.multiselect) {
    min-height: 38px;
}

:deep(.multiselect__tags) {
    border-radius: 8px;
    border: 1px solid var(--fw-border, #e2e8f0);
    padding: 6px 40px 6px 10px; /* 40px right untuk caret dropdown */
    font-size: 0.9375rem;
}

:deep(.multiselect--active .multiselect__tags) {
    border-color: var(--fw-accent, #3b82f6);
}

:deep(.multiselect__content-wrapper) {
    border-radius: 8px;
    border: 1px solid var(--fw-border, #e2e8f0);
}
</style>
