<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, ref } from 'vue';
import ProgressSpinner from 'primevue/progressspinner';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useRequestEdit } from '@/composables/useRequestEdit';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import { unwrapList } from '../_shared/eprocMdHelpers.ts';
import PlanDetailView from './components/PlanDetailView.vue';
import PlanFormDialog from './components/PlanFormDialog.vue';
import PlanListView from './components/PlanListView.vue';
import './plan.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'plan';

// Dispatcher API + RBAC + toast + konfirmasi + formatter
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirm, confirmDelete } = useSwal();
const { formatUserFacingError } = useUtils();
const auth = useAuthStore();
// Buka form Purchase Request (modul request-edit) dari detail RUP
const { openRequestCreate } = useRequestEdit(MODULE_ID);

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
/** Grup menu untuk breadcrumb: segmen nama pada fw_modules.menu (mis. "011;Pre Procurement;ti ti-x/"). */
const breadcrumbGroup = computed(() => {
  const head = String(fwModule.value?.menu ?? '').split('/')[0];
  const parts = head.split(';');
  return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});
/** Breadcrumb terakhir: singkatan dalam kurung pada nama modul (mis. "RUP"), atau nama utuh. */
const breadcrumbCurrent = computed(() => {
  const m = moduleTitle.value.match(/\(([^)]+)\)\s*$/);
  return m ? m[1] : moduleTitle.value;
});

// ============================================================
// LOCAL STATE
// ============================================================
/** Layar aktif: list | detail. */
const currentView = ref('list');
/** Detail paket aktif (plan_get + approval). */
const detail = ref(null);
/** Error muat halaman (AppPageAlert). */
const pageError = ref('');
/** Spinner muat detail. */
const bootLoading = ref(false);
/** Ref list agar bisa reload tanpa remount. */
const listRef = ref(null);
/** List perlu sinkron ulang setelah mutasi di detail. */
const listDirty = ref(false);
/** Fitur plan aktif menurut konfigurasi organisasi. */
const planEnabled = ref(true);
/** Dialog form paket. */
const formVisible = ref(false);
/** Baris yang diubah (null = paket baru). */
const formRow = ref(null);
/** Galat server untuk dialog form. */
const formError = ref('');
/** Sedang menyimpan / menjalankan aksi. */
const saving = ref(false);
/** Pilihan jenis pengadaan dan metode. */
const jenisOptions = ref([]);
const metodeOptions = ref([]);
/** Pilihan unit pengusul (Direktorat / Kantor Cabang). */
const unitOptions = ref([]);

// ============================================================
// PICKLIST
// ============================================================
/** Muat pilihan jenis pengadaan, metode, dan unit pengusul (sesuai hak akses). */
async function loadPicklists() {
  try {
    const [jenisRes, metodeRes, unitRes] = await Promise.all([
      can('plan_jenis_picklist') ? module(MODULE_ID, 'plan', 'jenis_picklist', {}) : Promise.resolve({ result: [] }),
      can('plan_metode_picklist') ? module(MODULE_ID, 'plan', 'metode_picklist', {}) : Promise.resolve({ result: [] }),
      can('plan_unit_picklist') ? module(MODULE_ID, 'plan', 'unit_picklist', {}) : Promise.resolve({ result: [] }),
    ]);
    // Unit disimpan sebagai nama (kompatibel autofill request), jadi value = nama unit.
    unitOptions.value = unwrapList(unitRes.result).map((r) => ({
      label: r.organisasi_nama,
      value: r.organisasi_nama,
    }));
    jenisOptions.value = unwrapList(jenisRes.result).map((r) => ({
      label: r.jenis_pengadaan_nama,
      value: r.jenis_pengadaan_id,
    }));
    metodeOptions.value = unwrapList(metodeRes.result).map((r) => ({
      label: r.metode_nama || r.metode_kode,
      value: r.metode_id,
    }));
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

// ============================================================
// NAVIGASI
// ============================================================
/** Muat detail paket (termasuk timeline approval). */
async function loadDetail(id) {
  const res = await module(MODULE_ID, 'plan', 'get', { plan_item_id: id });
  detail.value = res?.result ?? res;
}

/** Tampilkan list (tetap mounted via v-show); refresh bila ada perubahan. */
async function goList(opts = {}) {
  currentView.value = 'list';
  detail.value = null;
  pageError.value = '';
  if (opts.refresh || listDirty.value) {
    listDirty.value = false;
    await listRef.value?.reload?.();
  }
}

/** Buka detail satu paket. */
async function goDetail(row) {
  bootLoading.value = true;
  pageError.value = '';
  try {
    await loadDetail(row.plan_item_id);
    currentView.value = 'detail';
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    bootLoading.value = false;
  }
}

// ============================================================
// FORM (tambah / ubah)
// ============================================================
/** Buka dialog paket baru. */
async function openCreate() {
  formRow.value = null;
  formError.value = '';
  if (!jenisOptions.value.length && !metodeOptions.value.length && !unitOptions.value.length) await loadPicklists();
  formVisible.value = true;
}

/** Buka dialog ubah; ambil data lengkap dari server. */
async function openEdit(row) {
  formError.value = '';
  try {
    const res = await module(MODULE_ID, 'plan', 'get', { plan_item_id: row.plan_item_id });
    formRow.value = res?.result ?? res;
    if (!jenisOptions.value.length && !metodeOptions.value.length && !unitOptions.value.length) await loadPicklists();
    formVisible.value = true;
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/**
 * Simpan paket (tambah/ubah). mode `draft` → tutup & kembali ke daftar;
 * mode `lanjut` → tutup & buka halaman detail paket.
 */
async function handleSave(payload, mode = 'draft') {
  saving.value = true;
  formError.value = '';
  try {
    const isEdit = Boolean(payload.plan_item_id);
    const res = await module(MODULE_ID, 'plan', isEdit ? 'update' : 'insert', payload);
    toast.success(res.message || 'Paket disimpan.');
    formVisible.value = false;
    listDirty.value = true;
    const id = payload.plan_item_id || res?.result?.plan_item_id;
    if (mode === 'lanjut' && id) {
      await goDetail({ plan_item_id: id });
    } else if (currentView.value === 'detail' && id) {
      await loadDetail(id);
    } else {
      await goList({ refresh: true });
    }
  } catch (e) {
    formError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

// ============================================================
// AKSI: KIRIM APPROVAL & HAPUS
// ============================================================
/** Ajukan paket ke approval setelah konfirmasi. */
async function handleSubmit(row) {
  const ok = await confirm(
    'Ajukan untuk persetujuan?',
    `Paket "${row.plan_item_nama}" akan dikirim ke approver dan tidak dapat diubah sampai ada keputusan.`,
    'Ya, ajukan',
  );
  if (!ok) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'plan', 'submit', { plan_item_id: row.plan_item_id });
    toast.success(res.message || 'Paket diajukan.');
    listDirty.value = true;
    if (currentView.value === 'detail') await loadDetail(row.plan_item_id);
    else await goList({ refresh: true });
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Buka form Purchase Request dengan paket RUP ini sudah terpilih. */
function openPurchaseRequest(row) {
  openRequestCreate({ title: 'Buat Purchase Request', plan_item_id: row.plan_item_id });
}

/** Hapus paket setelah konfirmasi. */
async function handleDelete(row) {
  const ok = await confirmDelete('Hapus paket?', `Paket "${row.plan_item_nama}" akan dihapus.`);
  if (!ok) return;
  try {
    const res = await module(MODULE_ID, 'plan', 'delete', { plan_item_id: row.plan_item_id });
    toast.success(res.message || 'Paket dihapus.');
    await goList({ refresh: true });
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Ringkasan list: tandai fitur plan nonaktif. */
function onMeta(meta) {
  if (meta) planEnabled.value = meta.plan_type !== 'none';
}

// ============================================================
// LIFECYCLE
// ============================================================
onMounted(loadPicklists);
</script>

<template>
  <div class="module-plan">
    <AppPageAlert v-if="pageError" class="mb-2">{{ pageError }}</AppPageAlert>
    <div v-if="bootLoading" class="pl-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>

    <PlanListView
      v-show="currentView === 'list'"
      ref="listRef"
      :module-id="MODULE_ID"
      :module-title="moduleTitle"
      :module-subtitle="moduleSubtitle"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      :unit-options="unitOptions"
      :jenis-options="jenisOptions"
      :plan-enabled="planEnabled"
      @add="openCreate"
      @view="goDetail"
      @edit="openEdit"
      @submit="handleSubmit"
      @delete="handleDelete"
      @error="(msg) => (pageError = msg)"
      @meta="onMeta"
    />
    <PlanDetailView
      v-if="currentView === 'detail' && detail && !bootLoading"
      :module-id="MODULE_ID"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      :row="detail"
      :busy="saving"
      @back="goList()"
      @edit="openEdit(detail)"
      @submit="handleSubmit(detail)"
      @delete="handleDelete(detail)"
      @request="openPurchaseRequest(detail)"
    />

    <PlanFormDialog
      v-model:visible="formVisible"
      :row="formRow"
      :jenis-options="jenisOptions"
      :metode-options="metodeOptions"
      :unit-options="unitOptions"
      :saving="saving"
      :error="formError"
      @save="handleSave"
    />
  </div>
</template>
