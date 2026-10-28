<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, onUnmounted, ref } from 'vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useRequestEdit } from '@/composables/useRequestEdit';
import { useRequestView } from '@/composables/useRequestView';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import RequestListView from './components/RequestListView.vue';
import './request.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'request';

// Dispatcher API + toast + konfirmasi + formatter + pembuka tab form/detail
const { module } = useApi();
const toast = useToast();
const { confirm, confirmDelete } = useSwal();
const { formatUserFacingError } = useUtils();
const auth = useAuthStore();
const { openRequestCreate, openRequestEdit } = useRequestEdit(MODULE_ID);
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
/** Payload API request + konteks jabatan dari list. */
function requestPayload(extra = {}) {
  return listRef.value?.withWorkContext?.(extra) ?? extra;
}
/** Form mandiri aktif menurut konfigurasi organisasi. */
const standaloneActive = ref(true);

// ============================================================
// HANDLERS
// ============================================================
/** Ringkasan list: tandai bila form mandiri nonaktif. */
function onMeta(meta) {
  if (meta) standaloneActive.value = meta.request_form !== 'embedded_in_letter';
}

/** Ajukan request untuk persetujuan setelah konfirmasi. */
async function handleSubmit(row) {
  const ok = await confirm(
    'Ajukan untuk persetujuan?',
    `Request "${row.request_judul}" akan dikirim ke approver dan tidak dapat diubah sampai ada keputusan.`,
    'Ya, ajukan',
  );
  if (!ok) return;
  try {
    const res = await module(MODULE_ID, 'request', 'submit', requestPayload({ request_id: row.request_id }));
    toast.success(res.message || 'Request diajukan.');
    await listRef.value?.reload();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Hapus request setelah konfirmasi. */
async function handleDelete(row) {
  const ok = await confirmDelete('Hapus request?', `Request "${row.request_judul}" akan dihapus.`);
  if (!ok) return;
  try {
    const res = await module(MODULE_ID, 'request', 'delete', requestPayload({ request_id: row.request_id }));
    toast.success(res.message || 'Request dihapus.');
    await listRef.value?.reload();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Muat ulang daftar setelah form/detail menyimpan atau mengajukan. */
function onRequestSaved() {
  void listRef.value?.reload();
}

// ============================================================
// LIFECYCLE
// ============================================================
onMounted(() => window.addEventListener('fw:request-saved', onRequestSaved));
onUnmounted(() => window.removeEventListener('fw:request-saved', onRequestSaved));
</script>

<template>
  <div class="module-request">
    <AppPageAlert v-if="pageError" class="mb-2">{{ pageError }}</AppPageAlert>

    <RequestListView
      ref="listRef"
      :module-id="MODULE_ID"
      :module-title="moduleTitle"
      :module-subtitle="moduleSubtitle"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      :standalone-active="standaloneActive"
      @add="openRequestCreate()"
      @view="openRequestView"
      @edit="openRequestEdit"
      @submit="handleSubmit"
      @delete="handleDelete"
      @meta="onMeta"
      @error="(m) => (pageError = m)"
    />
  </div>
</template>
