<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, onUnmounted, ref } from 'vue';
import Button from 'primevue/button';
import ProgressSpinner from 'primevue/progressspinner';
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useProcReqEdit } from '@/composables/useProcReqEdit';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import ProcReqDetailView from './components/ProcReqDetailView.vue';
import ProcReqListView from './components/ProcReqListView.vue';
import './procurement-request.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'procurement-request';

// Dispatcher API + toast + konfirmasi + formatter + pembuka tab form
const { module } = useApi();
const toast = useToast();
const { confirm, confirmDelete } = useSwal();
const { formatUserFacingError } = useUtils();
const auth = useAuthStore();
const { openProcReqCreate, openProcReqEdit } = useProcReqEdit(MODULE_ID);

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
// STATE
// ============================================================
/** Layar aktif: list | detail. */
const currentView = ref('list');
/** Bundel proc_req_get aktif. */
const detail = ref(null);
/** Error muat halaman (AppPageAlert). */
const pageError = ref('');
/** Spinner muat detail. */
const bootLoading = ref(false);
/** Ref list agar bisa reload tanpa remount. */
const listRef = ref(null);
/** Sedang menjalankan aksi. */
const saving = ref(false);
/** Dialog pembatalan + alasan + baris yang dibatalkan. */
const showCancel = ref(false);
const cancelAlasan = ref('');
const cancelRow = ref(null);

// ============================================================
// NAVIGASI
// ============================================================
/** Muat detail ProcReq (termasuk timeline approval). */
async function loadDetail(id) {
  const res = await module(MODULE_ID, 'proc_req', 'get', { proc_req_id: id });
  detail.value = res?.result?.result ?? res?.result ?? res;
}

/** Tampilkan list; muat ulang bila diminta. */
async function goList(opts = {}) {
  currentView.value = 'list';
  detail.value = null;
  pageError.value = '';
  if (opts.refresh) await listRef.value?.reload?.();
}

/** Buka detail satu ProcReq. */
async function goDetail(row) {
  bootLoading.value = true;
  pageError.value = '';
  try {
    await loadDetail(row.proc_req_id);
    currentView.value = 'detail';
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    bootLoading.value = false;
  }
}

// ============================================================
// AKSI
// ============================================================
/** Segarkan layar aktif setelah aksi (detail dimuat ulang atau daftar). */
async function refreshAfter(row) {
  if (currentView.value === 'detail') await loadDetail(row.proc_req_id);
  else await listRef.value?.reload?.();
}

/** Ajukan persetujuan setelah konfirmasi. */
async function handleSubmit(row) {
  const ok = await confirm(
    'Ajukan untuk persetujuan?',
    `Procurement Request "${row.proc_req_judul}" akan dikirim ke approver dan tidak dapat diubah sampai ada keputusan.`,
    'Ya, ajukan',
  );
  if (!ok) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'proc_req', 'submit', { proc_req_id: row.proc_req_id });
    toast.success(res.message || 'Procurement Request diajukan.');
    await refreshAfter(row);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Hapus ProcReq setelah konfirmasi. */
async function handleDelete(row) {
  const ok = await confirmDelete('Hapus Procurement Request?', `"${row.proc_req_judul}" akan dihapus.`);
  if (!ok) return;
  try {
    const res = await module(MODULE_ID, 'proc_req', 'delete', { proc_req_id: row.proc_req_id });
    toast.success(res.message || 'Procurement Request dihapus.');
    await goList({ refresh: true });
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Buka dialog pembatalan. */
function openCancel(row) {
  cancelRow.value = row;
  cancelAlasan.value = '';
  showCancel.value = true;
}

/** Kirim pembatalan beserta alasan. */
async function submitCancel() {
  const row = cancelRow.value;
  if (!row) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'proc_req', 'cancel', { proc_req_id: row.proc_req_id, alasan: cancelAlasan.value });
    toast.success(res.message || 'Procurement Request dibatalkan.');
    showCancel.value = false;
    await refreshAfter(row);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Muat ulang setelah form menyimpan; buka detail bila diminta ("Simpan & Lanjutkan"). */
async function onProcReqSaved(ev) {
  const id = ev?.detail?.proc_req_id;
  if (ev?.detail?.open_detail && id) {
    await goDetail({ proc_req_id: id });
    await listRef.value?.reload?.();
  } else if (currentView.value === 'detail' && id) {
    await loadDetail(id);
  } else {
    await listRef.value?.reload?.();
  }
}

// ============================================================
// LIFECYCLE
// ============================================================
onMounted(() => window.addEventListener('fw:proc-req-saved', onProcReqSaved));
onUnmounted(() => window.removeEventListener('fw:proc-req-saved', onProcReqSaved));
</script>

<template>
  <div class="module-procurement-request">
    <AppPageAlert v-if="pageError" class="mb-2">{{ pageError }}</AppPageAlert>
    <div v-if="bootLoading" class="pl-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>

    <ProcReqListView
      v-show="currentView === 'list'"
      ref="listRef"
      :module-id="MODULE_ID"
      :module-title="moduleTitle"
      :module-subtitle="moduleSubtitle"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      @add="(pola) => openProcReqCreate({ pola })"
      @view="goDetail"
      @edit="openProcReqEdit"
      @submit="handleSubmit"
      @delete="handleDelete"
      @cancel="openCancel"
      @error="(msg) => (pageError = msg)"
    />
    <ProcReqDetailView
      v-if="currentView === 'detail' && detail && !bootLoading"
      :module-id="MODULE_ID"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      :row="detail"
      :busy="saving"
      @back="goList({ refresh: true })"
      @edit="openProcReqEdit(detail)"
      @submit="handleSubmit(detail)"
      @delete="handleDelete(detail)"
      @cancel="openCancel(detail)"
    />

    <!-- ── Dialog pembatalan ── -->
    <AppModalDialog v-model:visible="showCancel" variant="danger" icon="pi pi-ban" title="Batalkan Procurement Request" subtitle="Jumlah yang dialokasikan akan dikembalikan ke sumbernya" size="md">
      <div class="pr-form">
        <label for="pr-alasan">Alasan pembatalan <span class="pld-req">*</span></label>
        <Textarea id="pr-alasan" v-model="cancelAlasan" rows="3" class="w-full" />
      </div>
      <template #footer>
        <Button label="Kembali" severity="secondary" outlined @click="showCancel = false" />
        <Button label="Batalkan" severity="danger" :loading="saving" @click="submitCancel" />
      </template>
    </AppModalDialog>
  </div>
</template>
