<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import ProgressSpinner from 'primevue/progressspinner';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useWorkflowEdit } from '@/composables/useWorkflowEdit';
import { useModulesStore } from '@/stores/modules';
import '../_shared/eprocMasterPage.css';
import '../_shared/eproc-workflow/eproc-workflow.css';
import RefStatusTag from '../_shared/eproc-workflow/RefStatusTag.vue';
import WorkflowFlowView from '../_shared/eproc-workflow/WorkflowFlowView.vue';
import './workflow-view.css';

const props = defineProps({
  /** Payload tab: definition_id, from_module_id. */
  payload: { type: Object, default: null },
});

/** ID modul = folder / RBAC. */
const MODULE_ID = 'workflow-view';
/** Modul daftar. */
const LIST_MODULE_ID = 'workflow';

const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const { can: canEditMod } = useRbac('workflow-edit');
const toast = useToast();
const { formatUserFacingError } = useUtils();
const { openWorkflowEdit } = useWorkflowEdit(MODULE_ID);
const modulesStore = useModulesStore();

/** PK definisi. */
const definitionId = computed(() => String(props.payload?.definition_id ?? '').trim());
/** Error halaman. */
const pageError = ref('');
/** Loading. */
const loading = ref(false);
/** Detail definisi. */
const detail = ref(null);
/** Saving draft. */
const saving = ref(false);

/** Versi kerja. */
const version = computed(() => detail.value?.version ?? null);
/** Draf. */
const isDraft = computed(() => String(version.value?.status ?? '') === 'draft');
/** Nodes. */
const nodes = computed(() => (Array.isArray(detail.value?.nodes) ? detail.value.nodes : []));
/** Edges. */
const edges = computed(() => (Array.isArray(detail.value?.edges) ? detail.value.edges : []));
/** Judul. */
const pageTitle = computed(() => String(detail.value?.name ?? props.payload?.workflow_name ?? '').trim() || 'Rancangan workflow');
/** Subjudul. */
const pageSubtitle = computed(() => {
  const key = String(detail.value?.workflow_key ?? props.payload?.workflow_key ?? '').trim();
  const mod = String(detail.value?.module_key ?? '').trim();
  if (key && mod) return `${key} · ${mod}`;
  return key || 'Tampilan langkah dan jalur (hanya baca)';
});
/** Id kanvas. */
const flowId = computed(() => `wf-view-${definitionId.value || 'x'}`);
/** Boleh buka edit. */
const canOpenEdit = computed(() => canEditMod('definition_get') || canEditMod('node_insert') || canEditMod('version_publish'));
/** Boleh buat draf dari view. */
const canCreateDraft = computed(() => can('version_create_draft'));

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

/** Tutup tab lalu buka katalog. */
async function goBack() {
  const tabId = modulesStore.activeTab;
  const from = String(props.payload?.from_module_id ?? LIST_MODULE_ID).trim() || LIST_MODULE_ID;
  if (tabId) modulesStore.closeTab(tabId);
  await modulesStore.openModule(from);
}

/** Buka tab ubah rancangan. */
function goEdit() {
  if (!detail.value?.id) return;
  openWorkflowEdit({
    id: detail.value.id,
    name: detail.value.name,
    workflow_key: detail.value.workflow_key,
  });
}

/** Buat draf lalu buka edit. */
async function createDraftAndEdit() {
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'version', 'create_draft', { definition_id: definitionId.value });
    detail.value = res.result?.result ?? res.result;
    toast.success('Draf siap diubah.');
    goEdit();
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

watch(definitionId, () => {
  void loadDetail();
});

onMounted(() => {
  void loadDetail();
});
</script>

<template>
  <div class="module-workflow-view eproc-master-page">
    <div class="pl-page wf-page">
      <nav class="pl-crumbs" aria-label="Breadcrumb">
        <i class="pi pi-home" aria-hidden="true"></i>
        <span class="pl-crumbs-sep">/</span>
        <button type="button" class="wf-link" @click="goBack">Workflow</button>
        <span class="pl-crumbs-sep">/</span>
        <strong>Lihat rancangan</strong>
      </nav>

      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

      <div v-if="loading && !detail" class="wf-loading">
        <ProgressSpinner stroke-width="4" />
      </div>

      <template v-else-if="detail">
        <header class="wf-hero">
          <div class="wf-hero-icon"><i class="pi pi-sitemap" aria-hidden="true"></i></div>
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
            <Button
              v-if="canOpenEdit && isDraft"
              label="Ubah rancangan"
              icon="pi pi-pencil"
              size="small"
              @click="goEdit"
            />
            <Button
              v-if="canOpenEdit && !isDraft && canCreateDraft"
              label="Buat draf & ubah"
              icon="pi pi-file-edit"
              size="small"
              :loading="saving"
              @click="createDraftAndEdit"
            />
          </div>
        </header>

        <section class="pl-table-card wf-flow-card">
          <header class="wf-card-head">
            <h2>Rancangan</h2>
          </header>
          <div class="wf-flow-fill">
            <WorkflowFlowView
              :key="flowId"
              :flow-id="flowId"
              :nodes="nodes"
              :edges="edges"
              :editable="false"
              height="100%"
            />
          </div>
        </section>
      </template>
    </div>
  </div>
</template>
