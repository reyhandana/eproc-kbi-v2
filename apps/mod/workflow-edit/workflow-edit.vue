<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import Menu from 'primevue/menu';
import ProgressSpinner from 'primevue/progressspinner';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useWorkflowView } from '@/composables/useWorkflowView';
import { useModulesStore } from '@/stores/modules';
import { unwrapList } from '../_shared/eprocMdHelpers.ts';
import {
  labelNodeType,
  labelResolver,
  labelRoutingMode,
} from '../_shared/eprocWorkflowAdminHelpers.ts';
import '../_shared/eprocMasterPage.css';
import '../_shared/eproc-workflow/eproc-workflow.css';
import EdgeFormDialog from '../_shared/eproc-workflow/EdgeFormDialog.vue';
import NodeFormDialog from '../_shared/eproc-workflow/NodeFormDialog.vue';
import RefStatusTag from '../_shared/eproc-workflow/RefStatusTag.vue';
import WorkflowFlowView from '../_shared/eproc-workflow/WorkflowFlowView.vue';
import './workflow-edit.css';

const props = defineProps({
  /** Payload tab: definition_id, from_module_id. */
  payload: { type: Object, default: null },
});

/** ID modul = folder / RBAC. */
const MODULE_ID = 'workflow-edit';
/** Modul daftar. */
const LIST_MODULE_ID = 'workflow';

const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError } = useUtils();
const { openWorkflowView } = useWorkflowView(MODULE_ID);
const modulesStore = useModulesStore();

/** PK definisi. */
const definitionId = computed(() => String(props.payload?.definition_id ?? '').trim());
/** Error halaman. */
const pageError = ref('');
/** Loading. */
const loading = ref(false);
/** Detail. */
const detail = ref(null);
/** Saving. */
const saving = ref(false);
/** Picklist siap. */
const picklistsReady = ref(false);
/** Opsi jenis node. */
const nodeTypeOptions = ref([]);
/** Opsi resolver. */
const resolverOptions = ref([]);
/** Opsi routing. */
const routingOptions = ref([]);
/** Opsi level. */
const levelOptions = ref([]);
/** Opsi unit. */
const organisasiOptions = ref([]);
/** Opsi jabatan. */
const jabatanOptions = ref([]);
/** Dialog langkah. */
const showNode = ref(false);
/** Record langkah. */
const nodeRecord = ref(null);
/** Dialog jalur. */
const showEdge = ref(false);
/** Record jalur. */
const edgeRecord = ref(null);
/** Galat dialog. */
const dialogError = ref('');
/** Menu jalur. */
const edgeMenu = ref();
/** Item menu jalur. */
const edgeMenuItems = ref([]);

/** Versi kerja. */
const version = computed(() => detail.value?.version ?? null);
/** Draf. */
const isDraft = computed(() => String(version.value?.status ?? '') === 'draft');
/** Nodes. */
const nodes = computed(() => (Array.isArray(detail.value?.nodes) ? detail.value.nodes : []));
/** Edges. */
const edges = computed(() => (Array.isArray(detail.value?.edges) ? detail.value.edges : []));
/** Judul. */
const pageTitle = computed(() => String(detail.value?.name ?? props.payload?.workflow_name ?? '').trim() || 'Ubah rancangan');
/** Subjudul. */
const pageSubtitle = computed(() => {
  const key = String(detail.value?.workflow_key ?? props.payload?.workflow_key ?? '').trim();
  const mod = String(detail.value?.module_key ?? '').trim();
  if (key && mod) return `${key} · ${mod}`;
  return 'Tambah atau ubah langkah dan jalur';
});
/** Id kanvas. */
const flowId = computed(() => `wf-edit-${definitionId.value || 'x'}`);

/** Muat detail. */
async function loadDetail() {
  if (!definitionId.value) {
    pageError.value = 'Workflow tidak ditemukan.';
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'definition', 'get', { id: definitionId.value });
    detail.value = res.result?.result ?? res.result;
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    detail.value = null;
  } finally {
    loading.value = false;
  }
}

/** Muat picklist editor. */
async function loadPicklists() {
  const [nt, rs, rm, lv, org, jab] = await Promise.all([
    module(MODULE_ID, 'picklist', 'node_type', {}),
    module(MODULE_ID, 'picklist', 'resolver', {}),
    module(MODULE_ID, 'picklist', 'routing_mode', {}),
    module(MODULE_ID, 'picklist', 'organisasi_level', {}),
    module(MODULE_ID, 'picklist', 'organisasi', {}),
    module(MODULE_ID, 'picklist', 'jabatan', {}),
  ]);
  nodeTypeOptions.value = unwrapList(nt.result).map((o) => ({
    value: o.value,
    label: `${labelNodeType(o.value)} (${o.value})`,
  }));
  resolverOptions.value = unwrapList(rs.result).map((o) => ({
    value: o.value,
    label: labelResolver(o.value),
  }));
  routingOptions.value = unwrapList(rm.result).map((o) => ({
    value: o.value,
    label: labelRoutingMode(o.value),
  }));
  levelOptions.value = unwrapList(lv.result);
  organisasiOptions.value = unwrapList(org.result);
  jabatanOptions.value = unwrapList(jab.result);
  picklistsReady.value = true;
}

/** Kembali ke katalog. */
async function goBack() {
  const tabId = modulesStore.activeTab;
  const from = String(props.payload?.from_module_id ?? LIST_MODULE_ID).trim() || LIST_MODULE_ID;
  if (tabId) modulesStore.closeTab(tabId);
  await modulesStore.openModule(from);
}

/** Buka tampilan baca. */
function goView() {
  if (!detail.value?.id) return;
  openWorkflowView({
    id: detail.value.id,
    name: detail.value.name,
    workflow_key: detail.value.workflow_key,
  });
}

/** Buat draf dari versi terbit. */
async function handleCreateDraft() {
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'version', 'create_draft', { definition_id: definitionId.value });
    detail.value = res.result?.result ?? res.result;
    toast.success('Draf siap diubah.');
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Publikasikan. */
async function handlePublish() {
  const ok = await confirm(
    'Publikasikan versi ini?',
    'Versi terbit sebelumnya diganti. Transaksi baru memakai rancangan ini.',
  );
  if (!ok) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'version', 'publish', {
      definition_id: definitionId.value,
      version_id: version.value?.id,
    });
    detail.value = res.result?.result ?? res.result;
    toast.success('Workflow dipublikasikan.');
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Pastikan draf sebelum ubah. */
function ensureDraft() {
  if (isDraft.value) return true;
  toast.info('Versi terbit tidak dapat diubah. Buat draf baru terlebih dahulu.');
  return false;
}

/** Buka form tambah/ubah langkah (dialog penuh, bukan di dalam modal katalog). */
function openNode(row) {
  if (!ensureDraft()) return;
  dialogError.value = '';
  nodeRecord.value = row
    ? { ...row }
    : { node_type: 'APPROVAL', routing_mode: 'AUTO', is_mandatory: 1, adhoc_actions: [] };
  showNode.value = true;
}

/** Klik kotak kanvas. */
function onFlowNode(row) {
  openNode(row);
}

/** Hapus dari ikon kotak. */
function onFlowNodeDelete(row) {
  if (!ensureDraft()) return;
  void deleteNode(row);
}

/** Klik jalur. */
function onFlowEdge(row, event) {
  if (!ensureDraft() || !row) return;
  edgeMenuItems.value = [
    { label: 'Ubah jalur', icon: 'pi pi-pencil', command: () => openEdge(row) },
    { label: 'Hapus jalur', icon: 'pi pi-trash', class: 'p-menuitem-danger', command: () => deleteEdge(row) },
  ];
  if (event) edgeMenu.value?.toggle(event);
  else openEdge(row);
}

/** Simpan langkah. */
async function saveNode(payload) {
  saving.value = true;
  dialogError.value = '';
  try {
    const action = payload.node_id ? 'update' : 'insert';
    const res = await module(MODULE_ID, 'node', action, {
      ...payload,
      definition_id: definitionId.value,
      version_id: version.value?.id,
    });
    detail.value = res.result?.result ?? res.result;
    showNode.value = false;
    toast.success(action === 'insert' ? 'Langkah ditambahkan.' : 'Langkah disimpan.');
  } catch (e) {
    dialogError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Hapus langkah. */
async function deleteNode(row) {
  const ok = await confirm('Hapus langkah ini?', 'Jalur yang menyinggung langkah ini juga dihapus.');
  if (!ok) return;
  try {
    const res = await module(MODULE_ID, 'node', 'delete', {
      definition_id: definitionId.value,
      version_id: version.value?.id,
      node_id: row.id,
    });
    detail.value = res.result?.result ?? res.result;
    toast.success('Langkah dihapus.');
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  }
}

/** Buka form jalur. */
function openEdge(row) {
  if (!ensureDraft()) return;
  dialogError.value = '';
  edgeRecord.value = row ? { ...row, condition_json: parseCondition(row.condition_json) } : null;
  showEdge.value = true;
}

/** Parse condition jsonb. */
function parseCondition(raw) {
  if (raw && typeof raw === 'object') return raw;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      return JSON.parse(raw);
    } catch {
      return {};
    }
  }
  return {};
}

/** Simpan jalur. */
async function saveEdge(payload) {
  saving.value = true;
  dialogError.value = '';
  try {
    const action = payload.edge_id ? 'update' : 'insert';
    const res = await module(MODULE_ID, 'edge', action, {
      ...payload,
      definition_id: definitionId.value,
      version_id: version.value?.id,
    });
    detail.value = res.result?.result ?? res.result;
    showEdge.value = false;
    toast.success('Jalur disimpan.');
  } catch (e) {
    dialogError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Hapus jalur. */
async function deleteEdge(row) {
  const ok = await confirm('Hapus jalur ini?', 'Langkah tidak ikut terhapus.');
  if (!ok) return;
  try {
    const res = await module(MODULE_ID, 'edge', 'delete', {
      definition_id: definitionId.value,
      version_id: version.value?.id,
      edge_id: row.id,
    });
    detail.value = res.result?.result ?? res.result;
    toast.success('Jalur dihapus.');
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  }
}

/** Bootstrap halaman. */
async function boot() {
  try {
    if (!picklistsReady.value) await loadPicklists();
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  }
  await loadDetail();
}

watch(definitionId, () => {
  void boot();
});

onMounted(() => {
  void boot();
});
</script>

<template>
  <div class="module-workflow-edit eproc-master-page">
    <div class="pl-page wf-page">
      <nav class="pl-crumbs" aria-label="Breadcrumb">
        <i class="pi pi-home" aria-hidden="true"></i>
        <span class="pl-crumbs-sep">/</span>
        <button type="button" class="wf-link" @click="goBack">Workflow</button>
        <span class="pl-crumbs-sep">/</span>
        <strong>Ubah rancangan</strong>
      </nav>

      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

      <div v-if="loading && !detail" class="wf-loading">
        <ProgressSpinner stroke-width="4" />
      </div>

      <template v-else-if="detail">
        <header class="wf-hero">
          <div class="wf-hero-icon"><i class="pi pi-pencil" aria-hidden="true"></i></div>
          <div class="min-w-0">
            <h1 class="pl-title">{{ pageTitle }}</h1>
            <p class="pl-subtitle">{{ pageSubtitle }}</p>
            <div class="wf-hero-tags">
              <RefStatusTag :enabled="detail.is_enabled" />
              <RefStatusTag v-if="version" :status="version.status" />
              <span v-if="version" class="wf-ver">v{{ version.version_no }}</span>
            </div>
          </div>
          <div class="wf-hero-actions">
            <Button label="Kembali" severity="secondary" outlined size="small" icon="pi pi-arrow-left" @click="goBack" />
            <Button label="Lihat" severity="secondary" outlined size="small" icon="pi pi-eye" @click="goView" />
            <Button
              v-if="!isDraft && can('version_create_draft')"
              label="Buat draf baru"
              icon="pi pi-file-edit"
              size="small"
              :loading="saving"
              @click="handleCreateDraft"
            />
            <Button
              v-if="isDraft && can('version_publish')"
              label="Publikasikan"
              icon="pi pi-send"
              size="small"
              :loading="saving"
              @click="handlePublish"
            />
          </div>
        </header>

        <section class="pl-table-card wf-flow-card">
          <header class="wf-card-head">
            <h2>Kanvas rancangan</h2>
            <div class="wf-flow-actions">
              <Button
                v-if="isDraft && can('node_insert')"
                label="Tambah langkah"
                icon="pi pi-plus"
                size="small"
                @click="openNode(null)"
              />
              <Button
                v-if="isDraft && can('edge_insert')"
                label="Tambah jalur"
                icon="pi pi-share-alt"
                severity="secondary"
                outlined
                size="small"
                @click="openEdge(null)"
              />
            </div>
          </header>
          <WorkflowFlowView
            :key="flowId"
            :flow-id="flowId"
            :nodes="nodes"
            :edges="edges"
            :editable="isDraft"
            height="min(68vh, 40rem)"
            @node-click="onFlowNode"
            @node-delete="onFlowNodeDelete"
            @edge-click="onFlowEdge"
          />
        </section>
      </template>
    </div>

    <Menu ref="edgeMenu" :model="edgeMenuItems" popup />

    <NodeFormDialog
      v-model:visible="showNode"
      :record="nodeRecord"
      :node-type-options="nodeTypeOptions"
      :resolver-options="resolverOptions"
      :routing-options="routingOptions"
      :level-options="levelOptions"
      :organisasi-options="organisasiOptions"
      :jabatan-options="jabatanOptions"
      :saving="saving"
      :error="dialogError"
      @save="saveNode"
    />
    <EdgeFormDialog
      v-model:visible="showEdge"
      :record="edgeRecord"
      :nodes="nodes"
      :saving="saving"
      :error="dialogError"
      @save="saveEdge"
    />
  </div>
</template>
