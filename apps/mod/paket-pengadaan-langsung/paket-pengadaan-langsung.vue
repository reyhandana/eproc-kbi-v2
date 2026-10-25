<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, ref } from 'vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { usePaketEdit } from '@/composables/usePaketEdit';
import { useProcReqView } from '@/composables/useProcReqView';
import { useAuthStore } from '@/stores/auth';
import { useModulesStore } from '@/stores/modules';
import EprocPaketListView from '../_shared/eproc-paket/EprocPaketListView.vue';
import { PAKET_METODE_KODE } from '../_shared/eprocPaketScope.ts';
import '../_shared/eproc-paket/eproc-paket-page.css';

// ============================================================
// CONSTANTS
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'paket-pengadaan-langsung';
/** Kode metode yang dikunci di list. */
const LOCKED_METODE_KODE = PAKET_METODE_KODE.pengadaanLangsung;

// ============================================================
// COMPOSABLES
// ============================================================
const auth = useAuthStore();
const modulesStore = useModulesStore();
const { openPaketCreate, openPaketEdit } = usePaketEdit(MODULE_ID);
const { openProcReqView } = useProcReqView(MODULE_ID);

// ============================================================
// HEADER (fw_modules)
// ============================================================
/** Cari node modul di pohon boot. */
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

/** Metadata fw_modules. */
const fwModule = computed(() => findAuthModuleById(auth.modules, MODULE_ID));
/** Judul. */
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || MODULE_ID);
/** Subjudul. */
const moduleSubtitle = computed(() => String(fwModule.value?.description ?? '').trim());
/** Grup breadcrumb. */
const breadcrumbGroup = computed(() => {
  const head = String(fwModule.value?.menu ?? '').split('/')[0];
  const parts = head.split(';');
  return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});
/** Label breadcrumb terakhir. */
const breadcrumbCurrent = computed(() => {
  const m = moduleTitle.value.match(/\(([^)]+)\)\s*$/);
  return m ? m[1] : moduleTitle.value;
});

// ============================================================
// STATE
// ============================================================
/** Ref list untuk reload. */
const listRef = ref(null);
/** Error halaman. */
const pageError = ref('');

// ============================================================
// HANDLERS
// ============================================================
/** Detail → tab procurement-paket-view; proses / tender ulang → modul Semua Pengadaan (paket). */
function openInPaket(row, view = 'detail') {
  const id = String(row?.paket_id ?? '').trim();
  if (!id) return;
  if (view === 'detail') {
    openProcReqView({ proc_req_id: id, proc_req_judul: row?.paket_judul, proc_req_nomor: row?.paket_kode });
    return;
  }
  const mod = findAuthModuleById(auth.modules, 'paket') || {
    module_id: 'paket',
    name: 'Semua Pengadaan',
    icon: 'ti ti-package',
  };
  void modulesStore.openModule(mod, false, { paket_id: id, view, paket_judul: row?.paket_judul }, true);
}

/** Bentuk paket baru (form paket-edit). */
function onAdd() {
  openPaketCreate({});
}

/** Ubah draft di form paket-edit. */
function onEdit(row) {
  openPaketEdit(row);
}
</script>

<template>
  <div class="eproc-paket-page" :class="'module-' + MODULE_ID">
    <AppPageAlert v-if="pageError" class="mb-2">{{ pageError }}</AppPageAlert>
    <EprocPaketListView
      ref="listRef"
      :module-id="MODULE_ID"
      :module-title="moduleTitle"
      :module-subtitle="moduleSubtitle"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      :locked-metode-kode="LOCKED_METODE_KODE"
      @add="onAdd"
      @view="(row) => openInPaket(row, 'detail')"
      @edit="onEdit"
      @proses="(row) => openInPaket(row, 'proses')"
      @publish="(row) => openInPaket(row, 'detail')"
      @cancel="(row) => openInPaket(row, 'detail')"
      @retender="(row) => openInPaket(row, 'retender')"
      @error="(msg) => (pageError = msg)"
    />
  </div>
</template>
