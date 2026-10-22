<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import ProgressSpinner from 'primevue/progressspinner';
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { usePaketEdit } from '@/composables/usePaketEdit';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import { unwrapList } from '../_shared/eprocMdHelpers.ts';
import PaketDetailView from './components/PaketDetailView.vue';
import PaketListView from './components/PaketListView.vue';
import PaketWorkspace from './components/PaketWorkspace.vue';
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

// Dispatcher API + toast + konfirmasi + formatter + pembuka tab form
const { module } = useApi();
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError, formatRupiah } = useUtils();
const auth = useAuthStore();
const { openPaketCreate, openPaketEdit } = usePaketEdit(MODULE_ID);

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
/** Layar aktif: list | detail | proses. */
const currentView = ref('list');
/** Hasil paket_get aktif. */
const detail = ref(null);
/** Paket + tahap awal untuk layar proses. */
const prosesPaketId = ref('');
const prosesTahap = ref('');
/** Error muat halaman (AppPageAlert). */
const pageError = ref('');
/** Spinner muat detail. */
const bootLoading = ref(false);
/** Ref list agar bisa reload tanpa remount. */
const listRef = ref(null);
/** Sedang menjalankan aksi. */
const saving = ref(false);
/** Dialog pembatalan / tender ulang + alasan + baris sasaran. */
const showCancel = ref(false);
const showRetender = ref(false);
const alasan = ref('');
const actionRow = ref(null);
/** Dialog "Bentuk Paket": ProcReq disetujui + yang dipilih. */
const showPick = ref(false);
const pickLoading = ref(false);
const pickRows = ref([]);
const pickedIds = ref([]);

// ============================================================
// COMPUTED
// ============================================================
/** Metode ProcReq pertama yang dipilih — pilihan lain wajib metode sama. */
const pickedMetode = computed(() => {
  const first = pickRows.value.find((r) => pickedIds.value.includes(r.proc_req_id));
  return first ? first.metode_id : null;
});

// ============================================================
// NAVIGASI
// ============================================================
/** Muat detail paket (termasuk data ProcReq sumber, riwayat, aktivitas). */
async function loadDetail(id) {
  const res = await module(MODULE_ID, 'paket', 'get', { paket_id: id });
  detail.value = res?.result?.result ?? res?.result ?? res;
}

/** Tampilkan list; muat ulang bila diminta. */
async function goList(opts = {}) {
  currentView.value = 'list';
  detail.value = null;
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

/** Buka detail satu paket. */
async function goDetail(row) {
  bootLoading.value = true;
  pageError.value = '';
  try {
    await loadDetail(row.paket_id);
    currentView.value = 'detail';
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    bootLoading.value = false;
  }
}

/** Segarkan layar aktif setelah aksi (detail dimuat ulang atau daftar). */
async function refreshAfter(row) {
  if (currentView.value === 'detail') await loadDetail(row.paket_id);
  else await listRef.value?.reload?.();
}

// ============================================================
// BENTUK PAKET
// ============================================================
/** Buka dialog pilih Procurement Request disetujui. */
async function openPick() {
  pickedIds.value = [];
  showPick.value = true;
  pickLoading.value = true;
  try {
    const res = await module(MODULE_ID, 'paket', 'proc_req_picklist', {});
    pickRows.value = unwrapList(res.result);
  } catch (e) {
    toast.error(formatUserFacingError(e));
    showPick.value = false;
  } finally {
    pickLoading.value = false;
  }
}

/** ProcReq tidak bisa dipilih bila metodenya berbeda dari pilihan pertama. */
function pickDisabled(r) {
  return pickedMetode.value != null && r.metode_id !== pickedMetode.value && !pickedIds.value.includes(r.proc_req_id);
}

/** Lanjut ke form paket dengan ProcReq terpilih. */
function continuePick() {
  if (!pickedIds.value.length) {
    toast.warning('Pilih minimal satu Procurement Request.');
    return;
  }
  openPaketCreate({ proc_req_ids: [...pickedIds.value] });
  showPick.value = false;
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
    const res = await module(MODULE_ID, 'paket', 'publish', { paket_id: row.paket_id });
    toast.success(res.message || 'Paket diumumkan.');
    await refreshAfter(row);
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
    const res = await module(MODULE_ID, 'paket', 'cancel', { paket_id: row.paket_id, alasan: alasan.value });
    toast.success(res.message || 'Paket dibatalkan.');
    showCancel.value = false;
    await refreshAfter(row);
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
    const res = await module(MODULE_ID, 'paket', 'retender', { paket_id: row.paket_id, alasan: alasan.value });
    toast.success(res.message || 'Paket tender ulang dibuat.');
    showRetender.value = false;
    const baru = res.result?.result ?? res.result;
    await listRef.value?.reload?.();
    if (baru?.paket_id) await goDetail({ paket_id: baru.paket_id });
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Muat ulang setelah form menyimpan; buka detail bila diminta ("Simpan & Lanjutkan"). */
async function onPaketSaved(ev) {
  const id = ev?.detail?.paket_id;
  if (ev?.detail?.open_detail && id) {
    await goDetail({ paket_id: id });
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
/** Buka detail/proses dari payload tab (modul paket-tender dll.). */
async function applyPayload(p) {
  const id = String(p?.paket_id ?? '').trim();
  if (!id) return;
  const view = String(p?.view ?? 'detail').trim();
  if (view === 'proses') {
    goProses({ paket_id: id }, { tahap: p?.tahap });
    return;
  }
  await goDetail({ paket_id: id });
}

watch(
  () => props.payload,
  (p) => {
    void applyPayload(p);
  },
  { immediate: true, deep: true },
);

onMounted(() => window.addEventListener('fw:paket-saved', onPaketSaved));
onUnmounted(() => window.removeEventListener('fw:paket-saved', onPaketSaved));
</script>

<template>
  <div class="module-paket">
    <AppPageAlert v-if="pageError" class="mb-2">{{ pageError }}</AppPageAlert>
    <div v-if="bootLoading" class="pl-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>

    <PaketListView
      v-show="currentView === 'list'"
      ref="listRef"
      :module-id="MODULE_ID"
      :module-title="moduleTitle"
      :module-subtitle="moduleSubtitle"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      @add="openPick"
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
    <PaketDetailView
      v-if="currentView === 'detail' && detail && !bootLoading"
      :module-id="MODULE_ID"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      :row="detail"
      :busy="saving"
      @back="goList({ refresh: true })"
      @edit="openPaketEdit(detail)"
      @publish="handlePublish(detail)"
      @cancel="openCancel(detail)"
      @retender="openRetender(detail)"
      @open-paket="goDetail"
    >
      <template #workspace>
        <PaketWorkspace :module-id="MODULE_ID" :detail="detail" @refresh="loadDetail(detail.paket_id)" @open-proses="goProses(detail)" />
      </template>
    </PaketDetailView>

    <!-- ── Dialog pilih Procurement Request ── -->
    <AppModalDialog v-model:visible="showPick" variant="primary" icon="pi pi-box" title="Bentuk Paket Pengadaan" subtitle="Pilih Procurement Request yang sudah disetujui (metode pengadaan harus sama)" size="form" maximizable>
      <div v-if="pickLoading" class="pl-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>
      <p v-else-if="!pickRows.length" class="ap-timeline-empty">Belum ada Procurement Request yang disetujui dan siap dijadikan paket.</p>
      <div v-else class="pk-pick-list">
        <label v-for="r in pickRows" :key="r.proc_req_id" class="pk-pick-item" :class="{ 'pk-pick-item--off': pickDisabled(r) }">
          <Checkbox v-model="pickedIds" :value="r.proc_req_id" :disabled="pickDisabled(r)" :input-id="`pk-pick-${r.proc_req_id}`" />
          <span>
            <strong>{{ r.proc_req_judul }}</strong>
            <small>{{ r.proc_req_nomor }} • {{ r.metode_nama || 'Metode belum diisi' }} • {{ r.unit_nama || 'Unit belum diisi' }} • {{ r.jumlah_item }} item • HPS {{ formatRupiah(Number(r.hps ?? 0)) }}</small>
          </span>
        </label>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showPick = false" />
        <Button label="Lanjutkan" icon="pi pi-arrow-right" icon-pos="right" :disabled="!pickedIds.length" @click="continuePick" />
      </template>
    </AppModalDialog>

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
