<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, onUnmounted, ref } from 'vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useRequestView } from '@/composables/useRequestView';
import { useAuthStore } from '@/stores/auth';
import RequestApprovalListView from './components/RequestApprovalListView.vue';
import './request-approval.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'request-approval';

// Store auth + buka profil request-view
const auth = useAuthStore();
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
/** Error muat halaman (AppPageAlert). */
const pageError = ref('');
/** Ref list agar bisa reload tanpa remount. */
const listRef = ref(null);

// ============================================================
// NAVIGASI
// ============================================================
/** Buka profil request-view dengan tab Peninjauan. */
function goDetail(row) {
  pageError.value = '';
  const requestId = String(row?.request_id ?? '').trim();
  const tugasId = String(row?.approval_tugas_id ?? '').trim();
  if (!requestId) {
    pageError.value = 'Purchase Request tidak ditemukan pada baris ini.';
    return;
  }
  openRequestView({
    request_id: requestId,
    request_judul: String(row?.request_judul ?? '').trim(),
    approval_tugas_id: tugasId,
    initial_tab: 'peninjauan',
  });
}

/** Muat ulang daftar setelah keputusan dari request-view. */
function onApprovalDecided() {
  void listRef.value?.reload?.();
}

onMounted(() => {
  window.addEventListener('fw:request-approval-decided', onApprovalDecided);
});

onUnmounted(() => {
  window.removeEventListener('fw:request-approval-decided', onApprovalDecided);
});
</script>

<template>
  <div class="module-request-approval">
    <AppPageAlert v-if="pageError" class="mb-2">{{ pageError }}</AppPageAlert>

    <RequestApprovalListView
      ref="listRef"
      :module-id="MODULE_ID"
      :module-title="moduleTitle"
      :module-subtitle="moduleSubtitle"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      @view="goDetail"
      @error="(msg) => (pageError = msg)"
    />
  </div>
</template>
