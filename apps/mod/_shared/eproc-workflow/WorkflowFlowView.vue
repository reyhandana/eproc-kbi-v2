<script setup>
import { computed, markRaw, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Background } from '@vue-flow/background';
import { Controls } from '@vue-flow/controls';
import { MarkerType, useVueFlow, VueFlow } from '@vue-flow/core';
import { buildWorkflowFlowGraph } from '../eprocWorkflowFlowLayout.ts';
import WorkflowFlowNode from './WorkflowFlowNode.vue';
import '@vue-flow/core/dist/style.css';
import '@vue-flow/core/dist/theme-default.css';
import '@vue-flow/controls/dist/style.css';

const props = defineProps({
  /** Langkah versi kerja. */
  nodes: { type: Array, default: () => [] },
  /** Jalur versi kerja. */
  edges: { type: Array, default: () => [] },
  /** Id store Vue Flow (unik per dialog). */
  flowId: { type: String, default: 'workflow-rancangan' },
  /** Tinggi kanvas (CSS); pakai nilai viewport agar tidak collapse di dialog. */
  height: { type: String, default: 'min(68vh, 40rem)' },
  /** Draf: boleh hapus langkah dari kotak. */
  editable: { type: Boolean, default: false },
});

const emit = defineEmits(['node-click', 'node-delete', 'edge-click']);

/** Root kanvas untuk ResizeObserver (maximize dialog). */
const rootEl = ref(null);
/** Observer ukuran container. */
let resizeObserver = null;

/** Jenis kotak kustom; markRaw agar Vue Flow tidak mereaktifkannya. */
const nodeTypes = { wf: markRaw(WorkflowFlowNode) };

/** Store diagram. */
const { fitView } = useVueFlow({ id: props.flowId });

/** Graph dari langkah/jalur. */
const graph = computed(() => buildWorkflowFlowGraph(props.nodes, props.edges));

/** Kotak Vue Flow + izin hapus pada draf. */
const flowNodes = computed(() =>
  graph.value.nodes.map((node) => {
    const type = String(node.data?.node_type ?? '');
    return {
      ...node,
      data: {
        ...node.data,
        canEdit: props.editable,
        canDelete: props.editable && type !== 'START' && type !== 'END',
        onEdit: (row) => emit('node-click', row),
        onDelete: (row) => emit('node-delete', row),
      },
    };
  }),
);

/** Garis dengan panah. */
const flowEdges = computed(() =>
  graph.value.edges.map((edge) => ({
    ...edge,
    markerEnd: MarkerType.ArrowClosed,
    style: { stroke: 'var(--wf-flow-edge, #94a3b8)' },
    labelStyle: { fill: 'var(--fw-text, #334155)', fontSize: '11px', fontWeight: 600 },
    labelBgStyle: { fill: 'var(--fw-surface, #fff)', fillOpacity: 0.92 },
    labelBgPadding: [4, 6],
    labelBgBorderRadius: 4,
  })),
);

/** Rapikan viewport setelah kotak terukur / dialog resize. */
function fitDiagram() {
  requestAnimationFrame(() => {
    fitView({ padding: 0.12, duration: 200, maxZoom: 1.35 });
  });
}

/** Klik kotak → langkah domain. */
function onNodeClick({ node }) {
  const row = node?.data?.row;
  if (row) emit('node-click', row);
}

/** Klik garis → jalur domain + event untuk menu. */
function onEdgeClick(payload) {
  const row = payload?.edge?.data?.row;
  if (row) emit('edge-click', row, payload?.event);
}

watch(
  () => [props.nodes, props.edges, props.height],
  async () => {
    await nextTick();
    fitDiagram();
    window.setTimeout(fitDiagram, 120);
  },
);

onMounted(() => {
  if (typeof ResizeObserver === 'undefined' || !rootEl.value) return;
  resizeObserver = new ResizeObserver(() => fitDiagram());
  resizeObserver.observe(rootEl.value);
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  resizeObserver = null;
});
</script>

<template>
  <div ref="rootEl" class="wf-flow" :style="{ height }">
    <div v-if="!nodes.length" class="wf-flow-empty">
      <i class="pi pi-sitemap" aria-hidden="true"></i>
      <p>Belum ada langkah untuk ditampilkan.</p>
    </div>
    <VueFlow
      v-else
      :id="flowId"
      :nodes="flowNodes"
      :edges="flowEdges"
      :node-types="nodeTypes"
      :nodes-connectable="false"
      :nodes-draggable="false"
      :edges-updatable="false"
      :elements-selectable="true"
      fit-view-on-init
      :min-zoom="0.25"
      :max-zoom="1.75"
      default-marker-color="#94a3b8"
      @nodes-initialized="fitDiagram"
      @node-click="onNodeClick"
      @edge-click="onEdgeClick"
    >
      <Background :gap="20" pattern-color="#cbd5e1" />
      <Controls :show-interactive="false" />
    </VueFlow>
  </div>
</template>
