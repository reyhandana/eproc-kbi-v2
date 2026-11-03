<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, onUnmounted, ref } from 'vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { usePlanEdit } from '@/composables/usePlanEdit';
import { usePlanView } from '@/composables/usePlanView';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import { unwrapList } from '../_shared/eprocMdHelpers.ts';
import PlanListView from './components/PlanListView.vue';
import './plan.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'plan';

const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirm, confirmDelete } = useSwal();
const { formatUserFacingError } = useUtils();
const auth = useAuthStore();
const { openPlanCreate, openPlanEdit } = usePlanEdit(MODULE_ID);
const { openPlanView } = usePlanView(MODULE_ID);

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
/** Grup menu untuk breadcrumb. */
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
/** Error muat halaman (AppPageAlert). */
const pageError = ref('');
/** Ref list agar bisa reload tanpa remount. */
const listRef = ref(null);
/** Fitur plan aktif menurut konfigurasi organisasi. */
const planEnabled = ref(true);
/** Pilihan jenis pengadaan dan unit (filter). */
const jenisOptions = ref([]);
const unitOptions = ref([]);

// ============================================================
// PICKLIST
// ============================================================
/** Muat pilihan jenis pengadaan dan unit pengusul (filter daftar). */
async function loadPicklists() {
  try {
    const [jenisRes, unitRes] = await Promise.all([
      can('plan_jenis_picklist') ? module(MODULE_ID, 'plan', 'jenis_picklist', {}) : Promise.resolve({ result: [] }),
      can('plan_unit_picklist') ? module(MODULE_ID, 'plan', 'unit_picklist', {}) : Promise.resolve({ result: [] }),
    ]);
    unitOptions.value = unwrapList(unitRes.result).map((r) => ({
      label: r.organisasi_nama,
      value: r.organisasi_nama,
    }));
    jenisOptions.value = unwrapList(jenisRes.result).map((r) => ({
      label: r.jenis_pengadaan_nama,
      value: r.jenis_pengadaan_id,
    }));
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

// ============================================================
// NAVIGASI & AKSI
// ============================================================
/** Buka profil paket di modul plan-view. */
function goDetail(row) {
  pageError.value = '';
  openPlanView(row);
}

/** Muat ulang daftar setelah form menyimpan; buka detail bila diminta. */
async function onPlanSaved(ev) {
  const id = ev?.detail?.plan_item_id;
  if (ev?.detail?.open_detail && id) {
    openPlanView({ plan_item_id: id, plan_item_nama: ev?.detail?.plan_item_nama });
  }
  await listRef.value?.reload?.();
}

/** Ajukan paket dari baris daftar. */
async function handleSubmit(row) {
  const ok = await confirm(
    'Ajukan untuk persetujuan?',
    `Paket "${row.plan_item_nama}" akan dikirim ke approver dan tidak dapat diubah sampai ada keputusan.`,
    'Ya, ajukan',
  );
  if (!ok) return;
  try {
    const res = await module(MODULE_ID, 'plan', 'submit', { plan_item_id: row.plan_item_id });
    toast.success(res.message || 'Paket diajukan.');
    await listRef.value?.reload?.();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Hapus paket dari baris daftar. */
async function handleDelete(row) {
  const ok = await confirmDelete('Hapus paket?', `Paket "${row.plan_item_nama}" akan dihapus.`);
  if (!ok) return;
  try {
    const res = await module(MODULE_ID, 'plan', 'delete', { plan_item_id: row.plan_item_id });
    toast.success(res.message || 'Paket dihapus.');
    await listRef.value?.reload?.();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Ringkasan list: tandai fitur plan nonaktif. */
function onMeta(meta) {
  if (meta) planEnabled.value = meta.plan_type !== 'none';
}

onMounted(() => {
  void loadPicklists();
  window.addEventListener('fw:plan-saved', onPlanSaved);
});

onUnmounted(() => window.removeEventListener('fw:plan-saved', onPlanSaved));
</script>

<template>
  <div class="module-plan">
    <AppPageAlert v-if="pageError" class="mb-2">{{ pageError }}</AppPageAlert>

    <PlanListView
      ref="listRef"
      :module-id="MODULE_ID"
      :module-title="moduleTitle"
      :module-subtitle="moduleSubtitle"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      :unit-options="unitOptions"
      :jenis-options="jenisOptions"
      :plan-enabled="planEnabled"
      @add="openPlanCreate()"
      @view="goDetail"
      @edit="openPlanEdit"
      @submit="handleSubmit"
      @delete="handleDelete"
      @error="(msg) => (pageError = msg)"
      @meta="onMeta"
    />
  </div>
</template>





