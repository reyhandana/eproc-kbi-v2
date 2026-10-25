<script setup>
import { Handle, Position } from '@vue-flow/core';

/** Isi kotak yang dikirim diagram. */
defineProps({
    data: {
        type: Object,
        required: true,
    },
});
</script>

<template>
    <div class="pr-flow-node" :data-tone="data.tone">
        <Handle id="in-top" type="target" :position="Position.Top" />
        <Handle id="out-top" type="source" :position="Position.Top" />
        <Handle id="in-left" type="target" :position="Position.Left" />
        <Handle id="out-left" type="source" :position="Position.Left" />
        <span class="pr-flow-node__label">{{ data.label }}</span>
        <code v-if="data.moduleId" class="pr-flow-node__id">{{ data.moduleId }}</code>
        <Handle id="in-right" type="target" :position="Position.Right" />
        <Handle id="out-right" type="source" :position="Position.Right" />
        <Handle id="in-bottom" type="target" :position="Position.Bottom" />
        <Handle id="out-bottom" type="source" :position="Position.Bottom" />
    </div>
</template>
