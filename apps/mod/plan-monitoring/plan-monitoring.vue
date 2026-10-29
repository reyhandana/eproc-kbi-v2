<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, ref } from 'vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { usePlanView } from '@/composables/usePlanView';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import { unwrapList } from '../_shared/eprocMdHelpers.ts';
import PlanMonitoringListView from './components/PlanMonitoringListView.vue';
import './plan-monitoring.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'plan-monitoring';

const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { formatUserFacingError } = useUtils();
const auth = useAuthStore();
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
/** Pilihan filter jenis dan unit. */
const jenisOptions = ref([]);
const unitOptions = ref([]);

// ============================================================
// PICKLIST
// ============================================================
/** Muat pilihan jenis dan unit (seluruh instansi). */
async function loadPicklists() {
  try {
    const [jenisRes, unitRes] = await Promise.all([
      can('monitoring_jenis_picklist')
        ? module(MODULE_ID, 'monitoring', 'jenis_picklist', {})
        : Promise.resolve({ result: [] }),
      can('monitoring_unit_picklist')
        ? module(MODULE_ID, 'monitoring', 'unit_picklist', {})
        : Promise.resolve({ result: [] }),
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

/** Buka profil paket (read-only) di plan-view. */
function goDetail(row) {
  pageError.value = '';
  openPlanView(row);
}

/** Ringkasan list: tandai fitur plan nonaktif. */
function onMeta(meta) {
  if (meta) planEnabled.value = meta.plan_type !== 'none';
}

onMounted(() => {
  void loadPicklists();
});
</script>

<template>
  <div class="module-plan-monitoring">
    <AppPageAlert v-if="pageError" class="mb-2">{{ pageError }}</AppPageAlert>

    <PlanMonitoringListView
      ref="listRef"
      :module-id="MODULE_ID"
      :module-title="moduleTitle"
      :module-subtitle="moduleSubtitle"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      :unit-options="unitOptions"
      :jenis-options="jenisOptions"
      :plan-enabled="planEnabled"
      @view="goDetail"
      @error="(msg) => (pageError = msg)"
      @meta="onMeta"
    />
  </div>
</template>
