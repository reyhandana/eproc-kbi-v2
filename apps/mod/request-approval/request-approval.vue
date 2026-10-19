<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, ref } from 'vue';
import ProgressSpinner from 'primevue/progressspinner';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import RequestApprovalDetailView from './components/RequestApprovalDetailView.vue';
import RequestApprovalListView from './components/RequestApprovalListView.vue';
import './request-approval.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'request-approval';

// Dispatcher API + toast + formatter
const { module } = useApi();
const toast = useToast();
const { formatUserFacingError } = useUtils();
const auth = useAuthStore();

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
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || MODULE_ID);
/** Subjudul = description; kosong = disembunyikan. */
const moduleSubtitle = computed(() => String(fwModule.value?.description ?? '').trim());
/** Grup menu untuk breadcrumb: segmen nama pada fw_modules.menu. */
const breadcrumbGroup = computed(() => {
  const head = String(fwModule.value?.menu ?? '').split('/')[0];
  const parts = head.split(';');
  return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});
/** Breadcrumb terakhir: singkatan dalam kurung pada nama modul, atau nama utuh. */
const breadcrumbCurrent = computed(() => {
  const m = moduleTitle.value.match(/\(([^)]+)\)\s*$/);
  return m ? m[1] : moduleTitle.value;
});

// ============================================================
// LOCAL STATE
// ============================================================
/** Layar aktif: list | detail. */
const currentView = ref('list');
/** Detail approval aktif (approval_get). */
const detail = ref(null);
/** Error muat halaman (AppPageAlert). */
const pageError = ref('');
/** Spinner muat detail. */
const bootLoading = ref(false);
/** Ref list agar bisa reload tanpa remount. */
const listRef = ref(null);
/** Ref detail untuk menutup dialog keputusan. */
const detailRef = ref(null);
/** Sedang mengirim keputusan. */
const saving = ref(false);
/** Galat server untuk dialog keputusan. */
const decideError = ref('');
/** Tugas terpilih (untuk muat ulang detail). */
const currentTugasId = ref('');

// ============================================================
// NAVIGASI
// ============================================================
/** Muat detail satu tugas approval. */
async function loadDetail(tugasId) {
  const res = await module(MODULE_ID, 'approval', 'get', { approval_tugas_id: tugasId });
  detail.value = res?.result ?? res;
}

/** Kembali ke list dan muat ulang daftar. */
async function goList() {
  currentView.value = 'list';
  detail.value = null;
  pageError.value = '';
  await listRef.value?.reload?.();
}

/** Buka detail tugas terpilih. */
async function goDetail(row) {
  bootLoading.value = true;
  pageError.value = '';
  decideError.value = '';
  try {
    currentTugasId.value = row.approval_tugas_id;
    await loadDetail(row.approval_tugas_id);
    currentView.value = 'detail';
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    bootLoading.value = false;
  }
}

// ============================================================
// KEPUTUSAN
// ============================================================
/** Kirim keputusan approver lalu kembali ke daftar. */
async function handleDecide({ keputusan, catatan }) {
  saving.value = true;
  decideError.value = '';
  try {
    const res = await module(MODULE_ID, 'approval', 'decide', {
      approval_tugas_id: currentTugasId.value,
      keputusan,
      catatan,
    });
    toast.success(res.message || 'Keputusan disimpan.');
    detailRef.value?.closeDialog?.();
    await goList();
  } catch (e) {
    decideError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div class="module-request-approval" :class="{ 'module-request-approval--detail': currentView === 'detail' }">
    <AppPageAlert v-if="pageError" class="mb-2">{{ pageError }}</AppPageAlert>
    <div v-if="bootLoading" class="pl-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>

    <RequestApprovalListView
      v-show="currentView === 'list'"
      ref="listRef"
      :module-id="MODULE_ID"
      :module-title="moduleTitle"
      :module-subtitle="moduleSubtitle"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      @view="goDetail"
      @error="(msg) => (pageError = msg)"
    />
    <RequestApprovalDetailView
      v-if="currentView === 'detail' && detail && !bootLoading"
      ref="detailRef"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      :data="detail"
      :busy="saving"
      :error="decideError"
      @back="goList"
      @decide="handleDecide"
    />
  </div>
</template>
