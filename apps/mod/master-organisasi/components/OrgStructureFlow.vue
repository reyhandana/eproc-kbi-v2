<script setup>
import { computed, markRaw, nextTick, watch } from 'vue';
import { Background } from '@vue-flow/background';
import { Controls } from '@vue-flow/controls';
import { MarkerType, useVueFlow, VueFlow } from '@vue-flow/core';
import OrgStructureNode from './OrgStructureNode.vue';
import { buildOrgFlowGraph } from './orgFlowLayout.js';
import '@vue-flow/core/dist/style.css';
import '@vue-flow/core/dist/theme-default.css';
import '@vue-flow/controls/dist/style.css';

/** Daftar flat unit + id terpilih. */
const props = defineProps({
  rows: { type: Array, default: () => [] },
  selectedId: { type: [String, Number], default: null },
  height: { type: String, default: '32rem' },
});

/** Emit saat kotak unit diklik. */
const emit = defineEmits(['select']);

/** Jenis kotak kustom; markRaw agar Vue Flow tidak mereaktifkannya. */
const nodeTypes = { org: markRaw(OrgStructureNode) };

/** Id store Vue Flow khusus modul ini. */
const flowId = 'master-organisasi-struktur';

/** Store diagram. */
const { fitView } = useVueFlow(flowId);

/** Graph nodes/edges dari hierarki. */
const graph = computed(() => buildOrgFlowGraph(props.rows, props.selectedId));

/** Kotak Vue Flow. */
const nodes = computed(() => graph.value.nodes);

/** Garis hierarki. */
const edges = computed(() =>
  graph.value.edges.map((edge) => ({
    ...edge,
    markerEnd: MarkerType.ArrowClosed,
    style: { stroke: 'var(--mo-flow-edge, #94a3b8)' },
  })),
);

/** Rapikan viewport setelah kotak terukur. */
function fitDiagram() {
  fitView({ padding: 0.2, duration: 200 });
}

/** Klik kotak → pilih unit. */
function onNodeClick({ node }) {
  const row = node?.data?.row;
  if (row) emit('select', row);
}

watch(
  () => [props.rows, props.selectedId],
  async () => {
    await nextTick();
    fitDiagram();
  },
);
</script>

<template>
  <div class="mo-flow" :style="{ height }">
    <div v-if="!rows.length" class="mo-flow-empty">
      <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-sitemap"></i></span>
      <p>Belum ada unit kerja untuk ditampilkan sebagai struktur.</p>
    </div>
    <VueFlow
      v-else
      :id="flowId"
      :nodes="nodes"
      :edges="edges"
      :node-types="nodeTypes"
      :nodes-connectable="false"
      :nodes-draggable="false"
      :edges-updatable="false"
      :elements-selectable="true"
      fit-view-on-init
      :min-zoom="0.2"
      :max-zoom="1.6"
      default-marker-color="#94a3b8"
      @nodes-initialized="fitDiagram"
      @node-click="onNodeClick"
    >
      <Background :gap="20" pattern-color="#cbd5e1" />
      <Controls :show-interactive="false" />
    </VueFlow>
  </div>
</template>
