<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useActorWorkContext } from '@/composables/useActorWorkContext';
import { useApi } from '@/composables/useApi';
import { usePaketEdit } from '@/composables/usePaketEdit';
import { useProcReqView } from '@/composables/useProcReqView';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import PaketListView from './components/PaketListView.vue';
import ProsesView from './components/ProsesView.vue';
import './paket.css';

// ============================================================
// PROPS
// ============================================================
const props = defineProps({
  /** Payload tab (dari modul scoped: paket_id + view). */
  payload: { type: Object, default: null },
});

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'paket';

// Dispatcher API + toast + konfirmasi + formatter; edit dialihkan ke procurement-request; detail dibuka di procurement-paket-view
const { module } = useApi();
const { withWorkContext, loadJabatanOptions } = useActorWorkContext(MODULE_ID);
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError } = useUtils();
const auth = useAuthStore();
const { openPaketEdit } = usePaketEdit(MODULE_ID);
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
// STATE
// ============================================================
/** Layar aktif: list | proses (detail dibuka sebagai tab procurement-paket-view). */
const currentView = ref('list');
/** Paket + tahap awal untuk layar proses. */
const prosesPaketId = ref('');
const prosesTahap = ref('');
/** Error muat halaman (AppPageAlert). */
const pageError = ref('');
/** Ref list agar bisa reload tanpa remount. */
const listRef = ref(null);
/** Sedang menjalankan aksi. */
const saving = ref(false);
/** Dialog pembatalan / tender ulang + alasan + baris sasaran. */
const showCancel = ref(false);
const showRetender = ref(false);
const alasan = ref('');
const actionRow = ref(null);

// ============================================================
// NAVIGASI
// ============================================================
/** Tampilkan list; muat ulang bila diminta. */
async function goList(opts = {}) {
  currentView.value = 'list';
  pageError.value = '';
  if (opts.refresh) await listRef.value?.reload?.();
}

/** Buka layar proses (tahapan pengadaan) satu paket; `opts.tahap` = kode tahap awal. */
function goProses(row, opts = {}) {
  const id = String(row?.paket_id ?? '').trim();
  if (!id) return;
  pageError.value = '';
  prosesPaketId.value = id;
  prosesTahap.value = String(opts.tahap ?? '');
  currentView.value = 'proses';
}

/** Kembali dari layar proses ke daftar dan muat ulang. */
async function backFromProses() {
  await goList({ refresh: true });
}

/** Buka detail satu paket sebagai tab baru modul procurement-paket-view (paket_id = proc_req_id). */
function goDetail(row) {
  const id = String(row?.paket_id ?? '').trim();
  if (!id) return;
  openProcReqView({
    proc_req_id: id,
    proc_req_judul: row?.paket_judul,
    proc_req_nomor: row?.paket_kode,
  });
}

/** Muat ulang daftar setelah aksi. */
async function refreshAfter() {
  await listRef.value?.reload?.();
}

// ============================================================
// AKSI
// ============================================================
/** Umumkan paket setelah konfirmasi. */
async function handlePublish(row) {
  const ok = await confirm('Umumkan paket?', `Paket "${row.paket_judul}" akan diumumkan dan tahapan pengadaan siap dibuka.`, 'Ya, umumkan');
  if (!ok) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'paket', 'publish', withWorkContext({ paket_id: row.paket_id }));
    toast.success(res.message || 'Paket diumumkan.');
    await refreshAfter();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Buka dialog pembatalan. */
function openCancel(row) {
  actionRow.value = row;
  alasan.value = '';
  showCancel.value = true;
}

/** Buka dialog tender ulang. */
function openRetender(row) {
  actionRow.value = row;
  alasan.value = '';
  showRetender.value = true;
}

/** Kirim pembatalan beserta alasan. */
async function submitCancel() {
  const row = actionRow.value;
  if (!row) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'paket', 'cancel', withWorkContext({ paket_id: row.paket_id, alasan: alasan.value }));
    toast.success(res.message || 'Paket dibatalkan.');
    showCancel.value = false;
    await refreshAfter();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Kirim tender ulang; buka paket baru bila berhasil. */
async function submitRetender() {
  const row = actionRow.value;
  if (!row) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'paket', 'retender', withWorkContext({ paket_id: row.paket_id, alasan: alasan.value }));
    toast.success(res.message || 'Paket tender ulang dibuat.');
    showRetender.value = false;
    const baru = res.result?.result ?? res.result;
    await listRef.value?.reload?.();
    if (baru?.paket_id) goDetail({ paket_id: baru.paket_id });
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Muat ulang setelah form menyimpan; buka detail bila diminta ("Simpan & Lanjutkan"). */
async function onPaketSaved(ev) {
  const id = ev?.detail?.paket_id;
  if (ev?.detail?.open_detail && id) goDetail({ paket_id: id });
  await listRef.value?.reload?.();
}

// ============================================================
// LIFECYCLE
// ============================================================
/** Buka proses / tender ulang / detail dari payload tab (modul paket-tender dll.). */
function applyPayload(p) {
  const id = String(p?.paket_id ?? '').trim();
  if (!id) return;
  const view = String(p?.view ?? 'detail').trim();
  if (view === 'proses') {
    goProses({ paket_id: id }, { tahap: p?.tahap });
    return;
  }
  if (view === 'retender') {
    openRetender({ paket_id: id, paket_judul: p?.paket_judul });
    return;
  }
  goDetail({ paket_id: id, paket_judul: p?.paket_judul, paket_kode: p?.paket_kode });
}

watch(
  () => props.payload,
  (p) => {
    applyPayload(p);
  },
  { immediate: true, deep: true },
);

onMounted(() => window.addEventListener('fw:paket-saved', onPaketSaved));
onUnmounted(() => window.removeEventListener('fw:paket-saved', onPaketSaved));
</script>

<template>
  <div class="module-paket">
    <AppPageAlert v-if="pageError" class="mb-2">{{ pageError }}</AppPageAlert>

    <PaketListView
      v-show="currentView === 'list'"
      ref="listRef"
      :module-id="MODULE_ID"
      :module-title="moduleTitle"
      :module-subtitle="moduleSubtitle"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      @view="goDetail"
      @edit="openPaketEdit"
      @proses="goProses"
      @publish="handlePublish"
      @cancel="openCancel"
      @retender="openRetender"
      @error="(msg) => (pageError = msg)"
    />
    <ProsesView
      v-if="currentView === 'proses'"
      :key="prosesPaketId"
      :module-id="MODULE_ID"
      :paket-id="prosesPaketId"
      :initial-tahap="prosesTahap"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      @back="backFromProses"
    />

    <!-- ── Dialog pembatalan ── -->
    <AppModalDialog v-model:visible="showCancel" variant="danger" icon="pi pi-ban" title="Batalkan Paket" subtitle="Procurement Request sumber dikembalikan agar dapat dijadikan paket lain" size="md">
      <div class="pk-form">
        <label for="pk-alasan">Alasan pembatalan <span class="pld-req">*</span></label>
        <Textarea id="pk-alasan" v-model="alasan" rows="3" class="w-full" />
      </div>
      <template #footer>
        <Button label="Kembali" severity="secondary" outlined @click="showCancel = false" />
        <Button label="Batalkan" severity="danger" :loading="saving" @click="submitCancel" />
      </template>
    </AppModalDialog>

    <!-- ── Dialog tender ulang ── -->
    <AppModalDialog v-model:visible="showRetender" variant="info" icon="pi pi-refresh" title="Tender Ulang" subtitle="Dibuat paket baru berstatus draft dari data paket ini" size="md">
      <div class="pk-form">
        <label for="pk-alasan-ulang">Alasan tender ulang</label>
        <Textarea id="pk-alasan-ulang" v-model="alasan" rows="3" class="w-full" />
      </div>
      <template #footer>
        <Button label="Kembali" severity="secondary" outlined @click="showRetender = false" />
        <Button label="Buat Tender Ulang" :loading="saving" @click="submitRetender" />
      </template>
    </AppModalDialog>
  </div>
</template>
