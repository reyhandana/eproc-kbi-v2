<script setup>
import { computed } from 'vue';
import { ColorPicker } from 'vue3-colorpicker';

const props = defineProps({
    modelValue: {
        type: [String, Object],
        default: '#000000',
    },
    label: {
        type: String,
        default: '',
    },
    disableAlpha: {
        type: Boolean,
        default: false,
    },
    format: {
        type: String,
        default: 'HEX',
    },
});

const emit = defineEmits(['update:modelValue']);

const pureColor = computed({
    get: () => props.modelValue ?? '#000000',
    set: (v) => emit('update:modelValue', v),
});
</script>

<template>
    <div class="app-colorpicker">
        <label v-if="label" class="app-colorpicker-label">{{ label }}</label>
        <ColorPicker
            v-model:pure-color="pureColor"
            :disable-alpha="disableAlpha"
            :format="format"
        />
    </div>
</template>

<style scoped>
.app-colorpicker {
    display: block;
}

.app-colorpicker-label {
    display: block;
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--fw-text-muted, #64748b);
    margin-bottom: 4px;
}
</style>
