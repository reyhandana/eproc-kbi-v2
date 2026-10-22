<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, ref } from 'vue';
import ProgressSpinner from 'primevue/progressspinner';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useProcReqEdit } from '@/composables/useProcReqEdit';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import InboxDetailView from './components/InboxDetailView.vue';
import InboxListView from './components/InboxListView.vue';
import './request-inbox.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'request-inbox';

// Dispatcher API + RBAC + toast + formatter + buka form ProcReq
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const { can: canProcEdit } = useRbac('procurement-request-edit');
const toast = useToast();
const { formatUserFacingError } = useUtils();
const auth = useAuthStore();
const { openProcReqCreate } = useProcReqEdit(MODULE_ID);

// ============================================================
// HEADER MODUL (metadata fw_modules dari boot)
// ============================================================
/** Cari node modul di pohon boot berdasarkan module_id. */
function findAuthModuleById(nodes, moduleId) {
  const id = String(moduleId ?? '').trim();
  if (!id || !Array.isArray(nodes)) return null;
  for (const n of nodes) {
    if (!n || typeof n !== 'object') continue;
    if (String(n.module_id ?? '') === id) return n;
    const found = findAuthModuleById(n.children, moduleId);
    if (found) return found;
  }
  return null;
}

/** Baris fw_modules untuk layar ini. */
const fwModule = computed(() => findAuthModuleById(auth.modules, MODULE_ID));
/** Judul header = name modul. */
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Request Masuk');
/** Subjudul = description. */
const moduleSubtitle = computed(() => String(fwModule.value?.description ?? '').trim());
/** Grup menu breadcrumb. */
const breadcrumbGroup = computed(() => {
  const head = String(fwModule.value?.menu ?? '').split('/')[0];
  const parts = head.split(';');
  return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});
/** Breadcrumb terakhir. */
const breadcrumbCurrent = computed(() => {
  const m = moduleTitle.value.match(/\(([^)]+)\)\s*$/);
  return m ? m[1] : moduleTitle.value;
});

// ============================================================
// LOCAL STATE
// ============================================================
/** Layar aktif: list | detail. */
const currentView = ref('list');
/** Detail inbox aktif. */
const detail = ref(null);
/** Error muat halaman. */
const pageError = ref('');
/** Spinner muat detail. */
const bootLoading = ref(false);
/** Sedang menandai siap. */
const marking = ref(false);
/** Ref list untuk reload. */
const listRef = ref(null);

// ============================================================
// NAVIGASI
// ============================================================
/** Muat detail satu PR. */
async function loadDetail(requestId) {
  const res = await module(MODULE_ID, 'inbox', 'get', { request_id: requestId });
  detail.value = res?.result ?? res;
}

/** Kembali ke list. */
async function goList() {
  currentView.value = 'list';
  detail.value = null;
  pageError.value = '';
  await listRef.value?.reload?.();
}

/** Buka detail PR. */
async function goDetail(row) {
  bootLoading.value = true;
  pageError.value = '';
  try {
    await loadDetail(row.request_id);
    currentView.value = 'detail';
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    bootLoading.value = false;
  }
}

/** Tandai siap dikonsolidasi lalu muat ulang detail. */
async function handleMarkReady() {
  if (!detail.value?.request_id) return;
  marking.value = true;
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'inbox', 'mark_ready', { request_id: detail.value.request_id });
    toast.success(res.message || 'Ditandai siap dikonsolidasi.');
    await loadDetail(detail.value.request_id);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    marking.value = false;
  }
}

/**
 * Buka form ProcReq dengan PR terpilih.
 * @param {Array<{ request_id?: string }>} rows
 */
function handleCreateDraft(rows) {
  const ids = (rows ?? []).map((r) => String(r.request_id ?? '').trim()).filter(Boolean);
  if (!ids.length) {
    toast.info('Pilih minimal satu PR yang siap dikonsolidasi.');
    return;
  }
  if (!canProcEdit('proc_req_insert') && !canProcEdit('data_list')) {
    toast.error('Anda tidak memiliki akses untuk membuat Procurement Request.');
    return;
  }
  openProcReqCreate({
    pola: ids.length > 1 ? 'konsolidasi' : 'pr_langsung',
    request_ids: ids,
    title: ids.length > 1 ? 'Buat Draft Requisition (Konsolidasi)' : 'Buat Draft Requisition',
  });
}
</script>

<template>
  <div class="module-request-inbox">
    <AppPageAlert v-if="pageError" class="mb-2">{{ pageError }}</AppPageAlert>
    <div v-if="bootLoading" class="pl-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>

    <InboxListView
      v-show="currentView === 'list'"
      ref="listRef"
      :module-id="MODULE_ID"
      :module-title="moduleTitle"
      :module-subtitle="moduleSubtitle"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      @view="goDetail"
      @create-draft="handleCreateDraft"
      @error="(m) => (pageError = m)"
    />

    <InboxDetailView
      v-if="currentView === 'detail' && detail && !bootLoading"
      :detail="detail"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      :marking="marking"
      :can-mark="can('inbox_mark_ready')"
      :can-create-draft="canProcEdit('proc_req_insert') || canProcEdit('data_list')"
      @back="goList"
      @mark-ready="handleMarkReady"
      @create-draft="handleCreateDraft"
    />
  </div>
</template>
