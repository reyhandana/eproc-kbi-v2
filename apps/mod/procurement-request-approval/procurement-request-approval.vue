<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, onUnmounted, ref } from 'vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useProcReqView } from '@/composables/useProcReqView';
import { useAuthStore } from '@/stores/auth';
import ProcReqApprovalListView from './components/ProcReqApprovalListView.vue';
import './procurement-request-approval.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'procurement-request-approval';

// Store auth + buka detail paket (mode review)
const auth = useAuthStore();
const { openProcReqView } = useProcReqView(MODULE_ID);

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
/** Buka detail paket dengan tab Review (mode tinjau). */
function goDetail(row) {
  pageError.value = '';
  const procReqId = String(row?.proc_req_id ?? '').trim();
  const tugasId = String(row?.approval_tugas_id ?? '').trim();
  if (!procReqId) {
    pageError.value = 'Paket tidak ditemukan pada baris ini.';
    return;
  }
  openProcReqView({
    proc_req_id: procReqId,
    proc_req_judul: String(row?.proc_req_judul ?? '').trim(),
    proc_req_nomor: String(row?.proc_req_nomor ?? '').trim(),
    approval_tugas_id: tugasId,
    initial_tab: 'review',
  });
}

/** Muat ulang daftar setelah keputusan dari detail paket. */
function onApprovalDecided() {
  void listRef.value?.reload?.();
}

onMounted(() => {
  window.addEventListener('fw:proc-req-approval-decided', onApprovalDecided);
});

onUnmounted(() => {
  window.removeEventListener('fw:proc-req-approval-decided', onApprovalDecided);
});
</script>

<template>
  <div class="module-procurement-request-approval">
    <AppPageAlert v-if="pageError" class="mb-2">{{ pageError }}</AppPageAlert>

    <ProcReqApprovalListView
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
