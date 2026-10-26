<script setup>
import { Handle, Position } from '@vue-flow/core';

/** Data kotak unit dari layout Vue Flow. */
defineProps({
  data: {
    type: Object,
    required: true,
  },
});
</script>

<template>
  <div class="mo-flow-node" :class="{ 'mo-flow-node--selected': data.selected }" role="button">
    <Handle id="in-top" type="target" :position="Position.Top" :connectable="false" />
    <span v-if="data.kode" class="mo-flow-node__kode">{{ data.kode }}</span>
    <span class="mo-flow-node__nama">{{ data.nama }}</span>
    <span v-if="data.singkat" class="mo-flow-node__singkat">{{ data.singkat }}</span>
    <Handle id="out-bottom" type="source" :position="Position.Bottom" :connectable="false" />
  </div>
</template>
