<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, ref } from 'vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useProcReqEdit } from '@/composables/useProcReqEdit';
import { useRequestView } from '@/composables/useRequestView';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import InboxListView from './components/InboxListView.vue';
import './request-inbox.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'request-inbox';

// Dispatcher API + RBAC + toast + formatter + buka detail PR / form ProcReq
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const { can: canProcEdit } = useRbac('procurement-paket-edit');
const toast = useToast();
const { formatUserFacingError } = useUtils();
const auth = useAuthStore();
const { openProcReqCreate } = useProcReqEdit(MODULE_ID);
const { openRequestView } = useRequestView(MODULE_ID);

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
/** Error muat halaman. */
const pageError = ref('');
/** Ref list untuk reload. */
const listRef = ref(null);

// ============================================================
// HANDLERS
// ============================================================
/** Buka detail PR di modul request-view (tab baru). */
function handleView(row) {
  openRequestView(row);
}

/** Tandai siap dikonsolidasi dari daftar, lalu muat ulang. */
async function handleMarkReady(row) {
  const id = String(row?.request_id ?? '').trim();
  if (!id) return;
  if (!can('inbox_mark_ready')) {
    toast.error('Anda tidak memiliki akses untuk menandai PR siap dikonsolidasi.');
    return;
  }
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'inbox', 'mark_ready', { request_id: id });
    toast.success(res.message || 'Ditandai siap dikonsolidasi.');
    await listRef.value?.reload?.();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/**
 * Buka form ProcReq — bawa objek PR penuh agar Select langsung terisi.
 * @param {Array<Record<string, unknown>>} rows
 */
function handleCreateDraft(rows) {
  const list = (Array.isArray(rows) ? rows : []).filter((r) => String(r?.request_id ?? '').trim());
  if (!list.length) {
    toast.info('Pilih minimal satu PR yang siap dikonsolidasi.');
    return;
  }
  if (!canProcEdit('proc_req_insert') && !canProcEdit('data_list')) {
    toast.error('Anda tidak memiliki akses untuk membuat paket pengadaan.');
    return;
  }
  openProcReqCreate({
    pola: list.length > 1 ? 'konsolidasi' : 'pr_langsung',
    request_seed: list,
    title: list.length > 1 ? 'Buat Paket (Konsolidasi)' : 'Buat Paket Pengadaan',
  });
}
</script>

<template>
  <div class="module-request-inbox">
    <AppPageAlert v-if="pageError" class="mb-2">{{ pageError }}</AppPageAlert>

    <InboxListView
      ref="listRef"
      :module-id="MODULE_ID"
      :module-title="moduleTitle"
      :module-subtitle="moduleSubtitle"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      :can-create-draft="canProcEdit('proc_req_insert') || canProcEdit('data_list')"
      :can-mark="can('inbox_mark_ready')"
      @view="handleView"
      @mark-ready="handleMarkReady"
      @create-draft="handleCreateDraft"
      @error="(m) => (pageError = m)"
    />
  </div>
</template>
