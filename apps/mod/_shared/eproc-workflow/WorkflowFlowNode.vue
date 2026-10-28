<script setup>
import { Handle, Position } from '@vue-flow/core';

/** Isi kotak dari layout Vue Flow. */
defineProps({
  data: { type: Object, required: true },
});
</script>

<template>
  <div class="wf-flow-node" :data-tone="data.tone" role="button">
    <Handle id="in-top" type="target" :position="Position.Top" :connectable="false" />
    <Handle id="out-top" type="source" :position="Position.Top" :connectable="false" />
    <Handle id="in-left" type="target" :position="Position.Left" :connectable="false" />
    <Handle id="out-left" type="source" :position="Position.Left" :connectable="false" />
    <span class="wf-flow-node__type">{{ data.typeLabel }}</span>
    <span class="wf-flow-node__label">{{ data.label }}</span>
    <span class="wf-flow-node__key">{{ data.node_key }}</span>
    <span v-if="data.resolverLabel && data.resolverLabel !== '—'" class="wf-flow-node__meta">{{ data.resolverLabel }}</span>
    <div class="wf-flow-node__ops">
      <button
        v-if="data.canEdit"
        type="button"
        class="wf-flow-node__edit"
        aria-label="Ubah langkah"
        @click.stop="data.onEdit?.(data.row)"
      >
        <i class="pi pi-pencil" aria-hidden="true"></i>
      </button>
      <button
        v-if="data.canDelete"
        type="button"
        class="wf-flow-node__del"
        aria-label="Hapus langkah"
        @click.stop="data.onDelete?.(data.row)"
      >
        <i class="pi pi-times" aria-hidden="true"></i>
      </button>
    </div>
    <Handle id="in-right" type="target" :position="Position.Right" :connectable="false" />
    <Handle id="out-right" type="source" :position="Position.Right" :connectable="false" />
    <Handle id="in-bottom" type="target" :position="Position.Bottom" :connectable="false" />
    <Handle id="out-bottom" type="source" :position="Position.Bottom" :connectable="false" />
  </div>
</template>
