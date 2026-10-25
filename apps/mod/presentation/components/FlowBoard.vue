<script setup>
import { computed, markRaw } from 'vue';
import { Background } from '@vue-flow/background';
import { Controls } from '@vue-flow/controls';
import { MarkerType, useVueFlow, VueFlow } from '@vue-flow/core';
import FlowNode from './FlowNode.vue';
import '@vue-flow/core/dist/style.css';
import '@vue-flow/core/dist/theme-default.css';
import '@vue-flow/controls/dist/style.css';

/** Jenis kotak kustom. markRaw agar Vue Flow tidak menjadikan komponen reaktif. */
const nodeTypes = { sistem: markRaw(FlowNode) };

/** Nama handle keluar dan masuk pada tiap sisi kotak. */
const HANDLE = {
    top: { source: 'out-top', target: 'in-top' },
    right: { source: 'out-right', target: 'in-right' },
    bottom: { source: 'out-bottom', target: 'in-bottom' },
    left: { source: 'out-left', target: 'in-left' },
};

/** Diagram dari katalog dan tinggi kanvas. */
const props = defineProps({
    graph: { type: Object, required: true },
    height: { type: String, default: '28rem' },
});

/** Id store Vue Flow. Wajib unik karena satu halaman memuat beberapa diagram. */
const flowId = String(props.graph.id || 'alur');

/** Store diagram ini, terpisah dari diagram lain di halaman. */
const { fitView } = useVueFlow(flowId);

/** Rapikan tampilan setelah kotak selesai diukur. */
function fitDiagram() {
    fitView({ padding: 0.18, duration: 0 });
}

/** Kotak Vue Flow. */
const nodes = computed(() => props.graph.nodes.map((node) => ({
    id: node.id,
    type: 'sistem',
    position: { x: node.x, y: node.y },
    data: {
        label: node.label,
        moduleId: node.moduleId || '',
        tone: node.tone,
    },
})));

/** Garis Vue Flow. Sisi kosong berarti turun dari bawah ke atas kotak berikut. */
const edges = computed(() => props.graph.edges.map((edge, index) => ({
    id: `${props.graph.id}-${edge.from}-${edge.to}-${index}`,
    source: edge.from,
    target: edge.to,
    sourceHandle: HANDLE[edge.fromSide || 'bottom'].source,
    targetHandle: HANDLE[edge.toSide || 'top'].target,
    label: edge.label || '',
    type: 'smoothstep',
    markerEnd: MarkerType.ArrowClosed,
})));
</script>

<template>
    <div class="pr-flow" :style="{ height }">
        <VueFlow
            :id="flowId"
            :nodes="nodes"
            :edges="edges"
            :node-types="nodeTypes"
            :nodes-connectable="false"
            :edges-updatable="false"
            :zoom-on-scroll="false"
            :prevent-scrolling="false"
            fit-view-on-init
            :min-zoom="0.25"
            :max-zoom="1.5"
            default-marker-color="#64748b"
            @nodes-initialized="fitDiagram"
        >
            <Background :gap="18" pattern-color="#cbd5e1" />
            <Controls :show-interactive="false" />
        </VueFlow>
    </div>
</template>
