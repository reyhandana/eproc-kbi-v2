<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import AutoComplete from 'primevue/autocomplete';
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import SelectButton from 'primevue/selectbutton';
import Tree from 'primevue/tree';
import { useActorWorkContext } from '@/composables/useActorWorkContext';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useInstansiToolbar } from '@/composables/useInstansiToolbar';
import { useAuthStore } from '@/stores/auth';
import OrgJabatanPanel from './components/OrgJabatanPanel.vue';
import OrgStructureFlow from './components/OrgStructureFlow.vue';
import {
  extractNonKepalaSuffix,
  nextNonKepalaSuffix,
} from './jabatanKode';
import '../_shared/eprocMasterPage.css';
import './master-organisasi.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'master-organisasi';

const { module } = useApi();
const {
  jabatanOptions,
  activeUserJabatanId,
  workContextError,
  needsJabatanPicker,
  withWorkContext,
  loadJabatanOptions,
  setActiveUserJabatanId,
} = useActorWorkContext(MODULE_ID);
const jabatanSelect = computed(() =>
  jabatanOptions.value.map((j) => ({
    label: String(j.label ?? j.jabatan_nama ?? 'Jabatan'),
    value: String(j.user_jabatan_id),
  })),
);
const jabatanFilter = computed({
  get: () => activeUserJabatanId.value,
  set: (v) => {
    setActiveUserJabatanId(v);
    void loadOrg();
  },
});
function api(option, action, data = {}) {
  return module(MODULE_ID, option, action, withWorkContext(data));
}
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError } = useUtils();
/** Metadata modul dari pohon boot. */
const auth = useAuthStore();
/** Picklist instansi: boot `user_context` dulu, lalu action modul ini. */
const {
  instansiOptions: toolbarInstansiOptions,
  loadInstansi: loadToolbarInstansi,
} = useInstansiToolbar(MODULE_ID, { picklistAction: 'user_instansi' });

// ============================================================
// LOCAL STATE
// ============================================================
/** Error halaman. */
const pageError = ref('');
/** Sedang memuat. */
const loading = ref(false);
/** Opsi instansi. */
const instansiOptions = ref([]);
/** Instansi terpilih. */
const curInstansi = ref(null);
/** Daftar flat unit. */
const orgRows = ref([]);
/** Node pohon. */
const treeNodes = ref([]);
/** Seleksi tree. */
const selectedKey = ref(null);
/** Unit terpilih. */
const selectedOrg = ref(null);
/** Baris jabatan. */
const jabatanRows = ref([]);
/** Dialog unit. */
const showOrgForm = ref(false);
/** Dialog jabatan. */
const showJabForm = ref(false);
/** Dialog assign. */
const showAssign = ref(false);
/** Saving. */
const saving = ref(false);
/** Form unit. */
const orgForm = ref({
  organisasi_id: null,
  instansi_id: null,
  parent_id: null,
  organisasi_kode: '',
  organisasi_nama: '',
  organisasi_nama_singkat: '',
  level_sort: 1,
});
/** Form jabatan. */
const jabForm = ref({
  jabatan_id: null,
  organisasi_id: null,
  jabatan_kode: '',
  /** Angka 4 digit terakhir (non-kepala). */
  jabatan_kode_suffix: '',
  jabatan_nama: '',
  jabatan_singkat: '',
  status_kepala: 0,
});
/** Form assign. */
const assignForm = ref({ jabatan_id: null, organisasi_id: null, user_id: null });
/** Opsi parent unit. */
const parentOptions = ref([]);
/** Opsi user. */
const userOptions = ref([]);
/** Keyword user. */
const userKeyword = ref('');
/** Mode tampilan: daftar (pohon) atau struktur (Vue Flow). */
const viewMode = ref('daftar');
/** Opsi toggle tampilan. */
const viewModeOptions = [
  { label: 'Daftar', value: 'daftar', icon: 'pi pi-list' },
  { label: 'Struktur', value: 'struktur', icon: 'pi pi-sitemap' },
];
/** Node pohon yang terbuka; default semua cabang expanded setelah load. */
const expandedKeys = ref({});
/** Nilai ketikan / pilihan pencarian global. */
const searchQuery = ref('');
/** Saran hasil pencarian unit + jabatan. */
const searchSuggestions = ref([]);
/** Sedang memuat saran pencarian. */
const searchLoading = ref(false);
/** jabatan_id yang difokus dari hasil pencarian. */
const focusJabatanId = ref(null);

// ============================================================
// COMPUTED / HELPERS
// ============================================================
/** Payload list. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
}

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

/** Baris fw_modules untuk layar ini. */
const fwModule = computed(() => findAuthModuleById(auth.modules, MODULE_ID));
/** Judul halaman dari metadata. */
const pageTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Organisasi');
/** Subjudul dari description. */
const pageSubtitle = computed(() => String(fwModule.value?.description ?? '').trim());
/** Grup breadcrumb (segmen ke-2 menu). */
const breadcrumbGroup = computed(() => {
  const head = String(fwModule.value?.menu ?? '').split('/')[0];
  const parts = head.split(';');
  return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});
/** Label breadcrumb terakhir. */
const breadcrumbCurrent = computed(() => {
  const m = pageTitle.value.match(/\(([^)]+)\)\s*$/);
  return m ? m[1] : pageTitle.value;
});
/** Boleh tambah unit. */
const canInsert = computed(() => can('data_insert'));
/** Boleh ubah unit. */
const canUpdate = computed(() => can('data_update'));
/** Boleh hapus unit. */
const canDelete = computed(() => can('data_delete'));
/** Boleh tambah jabatan. */
const canJabInsert = computed(() => can('jabatan_insert'));
/** Boleh ubah jabatan. */
const canJabUpdate = computed(() => can('jabatan_update'));
/** Boleh hapus jabatan. */
const canJabDelete = computed(() => can('jabatan_delete'));
/** Boleh tugaskan pejabat. */
const canAssign = computed(() => can('user_jabatan_insert'));

/** Muat ulang pohon unit dan jabatan unit terpilih. */
async function reloadAll() {
  await loadOrg();
  if (selectedOrg.value) await loadJabatan();
}

/** Bangun pohon PrimeVue Tree dari daftar flat. */
function buildOrgTreeNodes(flat) {
  if (!Array.isArray(flat) || !flat.length) return [];
  const byId = new Map();
  for (const row of flat) {
    const id = row.organisasi_id;
    if (!id) continue;
    byId.set(String(id), {
      key: String(id),
      label: row.organisasi_nama || row.organisasi_kode,
      data: row,
      children: [],
    });
  }
  const roots = [];
  for (const row of flat) {
    const id = row.organisasi_id != null ? String(row.organisasi_id) : '';
    const node = byId.get(id);
    if (!node) continue;
    const pid = row.parent_id != null ? String(row.parent_id) : '';
    if (pid && pid !== id && byId.has(pid)) {
      byId.get(pid).children.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
}

/** Instansi efektif. */
const instansiId = computed(() => curInstansi.value?.instansi_id ?? null);

/** Label unit terpilih. */
const selectedOrgLabel = computed(() => selectedOrg.value?.organisasi_nama || 'Pilih unit');

/** Id unit terpilih untuk highlight di Vue Flow. */
const selectedOrgId = computed(() => selectedOrg.value?.organisasi_id ?? null);

/** Kode unit terpilih (dasar kode jabatan). */
const selectedOrgKode = computed(() => String(selectedOrg.value?.organisasi_kode ?? '').trim());

/** Preview kode jabatan di dialog. */
const jabatanKodePreview = computed(() => {
  const unit = selectedOrgKode.value;
  if (!unit) return '—';
  if (Number(jabForm.value.status_kepala) === 1) return unit;
  const s = String(jabForm.value.jabatan_kode_suffix ?? '').trim();
  return s ? `${unit}.${s}` : `${unit}.____`;
});

/** Apakah mode struktur (org chart Vue Flow). */
const isStrukturView = computed(() => viewMode.value === 'struktur');

/** Ada node pohon yang masih terbuka. */
const hasExpandedTree = computed(() => Object.keys(expandedKeys.value || {}).length > 0);

/** Kumpulkan semua key node yang punya anak. */
function collectExpandableKeys(nodes, out = {}) {
  for (const n of nodes || []) {
    if (n?.children?.length) {
      out[n.key] = true;
      collectExpandableKeys(n.children, out);
    }
  }
  return out;
}

/** Tutup semua cabang pohon unit. */
function collapseAllTree() {
  expandedKeys.value = {};
}

/** Buka semua cabang pohon unit. */
function expandAllTree() {
  expandedKeys.value = collectExpandableKeys(treeNodes.value);
}

/** Kunci induk unit (untuk expand path ke node). */
function ancestorKeysOf(organisasiId) {
  const byId = new Map(
    (orgRows.value || []).map((r) => [String(r.organisasi_id), r]),
  );
  const keys = {};
  let cur = byId.get(String(organisasiId ?? ''));
  const guard = new Set();
  while (cur?.parent_id != null) {
    const pid = String(cur.parent_id);
    if (!pid || guard.has(pid)) break;
    guard.add(pid);
    if (!byId.has(pid)) break;
    keys[pid] = true;
    cur = byId.get(pid);
  }
  return keys;
}

/** Cocokkan teks unit dengan keyword. */
function unitMatchesKeyword(row, kw) {
  const q = String(kw || '').trim().toLowerCase();
  if (!q) return false;
  const hay = [
    row.organisasi_nama,
    row.organisasi_kode,
    row.organisasi_nama_singkat,
  ]
    .map((v) => String(v || '').toLowerCase())
    .join(' ');
  return hay.includes(q);
}

/** Muat saran pencarian (unit lokal + jabatan API). */
async function onSearchComplete(event) {
  const keyword = String(event?.query ?? '').trim();
  if (!keyword || !instansiId.value) {
    searchSuggestions.value = [];
    return;
  }
  searchLoading.value = true;
  try {
    const unitHits = (orgRows.value || [])
      .filter((r) => unitMatchesKeyword(r, keyword))
      .slice(0, 8)
      .map((r) => ({
        kind: 'unit',
        key: `u-${r.organisasi_id}`,
        title: r.organisasi_nama || r.organisasi_kode || 'Unit',
        subtitle: r.organisasi_kode || '',
        organisasi_id: r.organisasi_id,
        jabatan_id: null,
        row: r,
      }));

    let jabHits = [];
    if (can('jabatan_search') || can('jabatan_list')) {
      try {
        const res = await api('jabatan', 'search', {
          instansi_id: instansiId.value,
          keyword,
        });
        jabHits = unwrapList(res.result)
          .slice(0, 16)
          .map((r) => {
            const isPejabat = r.hit_kind === 'pejabat' || r.pejabat_nama;
            return {
              kind: isPejabat ? 'pejabat' : 'jabatan',
              key: isPejabat ? `p-${r.user_jabatan_id || r.jabatan_id}` : `j-${r.jabatan_id}`,
              title: isPejabat
                ? r.pejabat_nama || 'Pejabat'
                : r.jabatan_nama || r.jabatan_kode || 'Jabatan',
              subtitle: isPejabat
                ? [r.jabatan_nama, r.organisasi_nama || r.organisasi_kode].filter(Boolean).join(' · ')
                : [r.jabatan_kode, r.organisasi_nama || r.organisasi_kode].filter(Boolean).join(' · '),
              organisasi_id: r.organisasi_id,
              jabatan_id: r.jabatan_id,
              row: r,
            };
          });
      } catch {
        jabHits = [];
      }
    }

    searchSuggestions.value = [...unitHits, ...jabHits];
  } finally {
    searchLoading.value = false;
  }
}

/** Buka unit (dan jabatan) dari hasil pencarian. */
async function goToSearchHit(hit) {
  if (!hit?.organisasi_id) return;
  viewMode.value = 'daftar';
  const oid = String(hit.organisasi_id);
  const org = orgRows.value.find((r) => String(r.organisasi_id) === oid) || null;
  if (!org) {
    toast.error('Unit kerja tidak ditemukan pada instansi ini.');
    return;
  }
  expandedKeys.value = { ...expandedKeys.value, ...ancestorKeysOf(oid) };
  selectedKey.value = { [oid]: true };
  selectedOrg.value = org;
  focusJabatanId.value = hit.jabatan_id ?? null;
  searchQuery.value = hit.title || '';
  await loadJabatan();
  await nextTick();
}

/** Pilih saran AutoComplete. */
function onSearchSelect(event) {
  const hit = event?.value;
  if (hit && typeof hit === 'object' && hit.organisasi_id) {
    void goToSearchHit(hit);
  }
}

/** Muat instansi (boot/toolbar dulu, fallback semua instansi tenant). */
async function loadInstansi() {
  try {
    await loadToolbarInstansi();
    let rows = toolbarInstansiOptions.value ?? [];
    if (!rows.length) {
      const all = await api('picklist', 'instansi', {});
      rows = unwrapList(all.result);
    }
    instansiOptions.value = rows;
    if (!curInstansi.value && rows.length) {
      curInstansi.value = rows[0];
    }
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  }
}

/** Muat unit. */
async function loadOrg() {
  if (!instansiId.value) {
    orgRows.value = [];
    treeNodes.value = [];
    expandedKeys.value = {};
    return;
  }
  loading.value = true;
  try {
    const res = await api('data', 'list', { instansi_id: instansiId.value });
    orgRows.value = unwrapList(res.result);
    treeNodes.value = buildOrgTreeNodes(orgRows.value);
    // Default: seluruh cabang terbuka.
    expandedKeys.value = collectExpandableKeys(treeNodes.value);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Muat jabatan unit. */
async function loadJabatan() {
  const oid = selectedOrg.value?.organisasi_id;
  if (!oid) {
    jabatanRows.value = [];
    return;
  }
  const res = await api('jabatan', 'list', { organisasi_id: oid, flag: 'unit' });
  jabatanRows.value = unwrapList(res.result);
}

/** Pilih node pohon. */
function onTreeSelect(node) {
  const data = node?.data ?? (typeof node === 'object' ? node : null);
  selectedOrg.value = data ?? null;
  focusJabatanId.value = null;
  void loadJabatan();
}

/** Pilih unit dari kotak struktur Vue Flow. */
function onFlowSelect(row) {
  if (!row?.organisasi_id) return;
  selectedOrg.value = row;
  selectedKey.value = { [String(row.organisasi_id)]: true };
  focusJabatanId.value = null;
  void loadJabatan();
}

watch(selectedKey, (key) => {
  if (!key) return;
  const id = typeof key === 'object' ? Object.keys(key)[0] : key;
  const row = orgRows.value.find((r) => String(r.organisasi_id) === String(id));
  if (row) {
    selectedOrg.value = row;
    void loadJabatan();
  }
});

watch(curInstansi, () => {
  selectedOrg.value = null;
  selectedKey.value = null;
  void loadOrg();
});

/** Dialog unit baru. */
async function openOrgCreate() {
  orgForm.value = {
    organisasi_id: null,
    instansi_id: instansiId.value,
    parent_id: selectedOrg.value?.organisasi_id ?? null,
    organisasi_kode: '',
    organisasi_nama: '',
    organisasi_nama_singkat: '',
    level_sort: 1,
  };
  const res = await api('picklist', 'parent', { instansi_id: instansiId.value });
  parentOptions.value = unwrapList(res.result);
  showOrgForm.value = true;
}

/** Dialog ubah unit. */
async function openOrgEdit() {
  if (!selectedOrg.value) return;
  orgForm.value = { ...selectedOrg.value };
  const res = await api('picklist', 'parent', {
    instansi_id: instansiId.value,
    exclude_id: selectedOrg.value.organisasi_id,
  });
  parentOptions.value = unwrapList(res.result);
  showOrgForm.value = true;
}

/** Simpan unit. */
async function saveOrg() {
  saving.value = true;
  try {
    const action = orgForm.value.organisasi_id ? 'update' : 'insert';
    await api('data', action, { ...orgForm.value, instansi_id: instansiId.value });
    toast.success('Unit kerja disimpan');
    showOrgForm.value = false;
    await loadOrg();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Hapus unit. */
async function deleteOrg() {
  if (!selectedOrg.value) return;
  const ok = await confirm({ title: 'Hapus unit kerja?', text: selectedOrg.value.organisasi_nama, icon: 'warning' });
  if (!ok) return;
  try {
    await api('data', 'delete', { organisasi_id: selectedOrg.value.organisasi_id });
    toast.success('Unit kerja dihapus');
    selectedOrg.value = null;
    await loadOrg();
    jabatanRows.value = [];
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Suffix 4 digit berikutnya dari daftar jabatan unit. */
function suggestNextJabatanSuffix(excludeKode = '') {
  const unit = selectedOrgKode.value;
  const codes = jabatanRows.value
    .map((r) => String(r.jabatan_kode ?? ''))
    .filter((k) => k && k !== excludeKode);
  return nextNonKepalaSuffix(unit, codes);
}

/** Sesuaikan field kode saat centang/lepas Kepala unit. */
function onKepalaToggle(nextVal) {
  const isKepala = Number(nextVal ?? jabForm.value.status_kepala) === 1;
  jabForm.value.status_kepala = isKepala ? 1 : 0;
  const unit = selectedOrgKode.value;
  if (isKepala) {
    jabForm.value.jabatan_kode = unit;
    jabForm.value.jabatan_kode_suffix = '';
    return;
  }
  if (!jabForm.value.jabatan_kode_suffix) {
    jabForm.value.jabatan_kode_suffix = suggestNextJabatanSuffix(jabForm.value.jabatan_kode);
  }
  jabForm.value.jabatan_kode = unit
    ? `${unit}.${jabForm.value.jabatan_kode_suffix}`
    : jabForm.value.jabatan_kode_suffix;
}

/** Batasi input suffix ke digit, maks 4. */
function onJabatanSuffixInput(event) {
  const digits = String(event?.target?.value ?? jabForm.value.jabatan_kode_suffix ?? '')
    .replace(/\D/g, '')
    .slice(0, 4);
  jabForm.value.jabatan_kode_suffix = digits;
  const unit = selectedOrgKode.value;
  jabForm.value.jabatan_kode = unit && digits ? `${unit}.${digits}` : unit ? `${unit}.` : digits;
}

/** Dialog jabatan. */
function openJabCreate() {
  if (!selectedOrg.value) return;
  const unit = selectedOrgKode.value;
  const suffix = suggestNextJabatanSuffix();
  jabForm.value = {
    jabatan_id: null,
    organisasi_id: selectedOrg.value.organisasi_id,
    jabatan_kode: unit ? `${unit}.${suffix}` : suffix,
    jabatan_kode_suffix: suffix,
    jabatan_nama: '',
    jabatan_singkat: '',
    status_kepala: 0,
  };
  showJabForm.value = true;
}

/** Ubah jabatan. */
function openJabEdit(row) {
  const unit = selectedOrgKode.value || String(row.organisasi_kode ?? '').trim();
  const isKepala = Number(row.status_kepala) === 1 ? 1 : 0;
  const suffix =
    isKepala === 1
      ? ''
      : extractNonKepalaSuffix(unit, String(row.jabatan_kode ?? '')) ||
        suggestNextJabatanSuffix(String(row.jabatan_kode ?? ''));
  jabForm.value = {
    jabatan_id: row.jabatan_id,
    organisasi_id: row.organisasi_id,
    jabatan_kode: row.jabatan_kode,
    jabatan_kode_suffix: suffix,
    jabatan_nama: row.jabatan_nama,
    jabatan_singkat: row.jabatan_singkat,
    status_kepala: isKepala,
  };
  showJabForm.value = true;
}

/** Simpan jabatan. */
async function saveJab() {
  saving.value = true;
  try {
    const action = jabForm.value.jabatan_id ? 'update' : 'insert';
    await api('jabatan', action, {
      ...jabForm.value,
      organisasi_id: selectedOrg.value.organisasi_id,
    });
    toast.success('Jabatan disimpan');
    showJabForm.value = false;
    await loadJabatan();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Hapus jabatan. */
async function deleteJab(row) {
  const ok = await confirm({ title: 'Hapus jabatan?', text: row.jabatan_nama, icon: 'warning' });
  if (!ok) return;
  try {
    await api('jabatan', 'delete', { jabatan_id: row.jabatan_id });
    toast.success('Jabatan dihapus');
    await loadJabatan();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Buka assign. */
async function openAssign(row) {
  assignForm.value = {
    jabatan_id: row.jabatan_id,
    organisasi_id: selectedOrg.value.organisasi_id,
    user_id: null,
  };
  userKeyword.value = '';
  await searchUsers();
  showAssign.value = true;
}

/** Cari user. */
async function searchUsers() {
  const res = await api('picklist', 'users', { keyword: userKeyword.value, limit: 20 });
  userOptions.value = unwrapList(res.result);
}

/** Simpan assign. */
async function saveAssign() {
  saving.value = true;
  try {
    await api('user_jabatan', 'insert', { ...assignForm.value });
    toast.success('Pejabat ditugaskan');
    showAssign.value = false;
    await loadJabatan();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Akhiri penugasan. */
async function endAssign(pejabat) {
  const ok = await confirm({ title: 'Akhiri penugasan?', text: pejabat.nama, icon: 'warning' });
  if (!ok) return;
  try {
    await api('user_jabatan', 'delete', { user_jabatan_id: pejabat.user_jabatan_id });
    toast.success('Penugasan diakhiri');
    await loadJabatan();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

onMounted(async () => {
  const ok = await loadJabatanOptions();
  if (!ok && workContextError.value) {
    toast.error(workContextError.value);
    return;
  }
  await loadInstansi();
  await loadOrg();
});
</script>

<template>
  <div class="module-master-organisasi">
    <div class="eproc-master-page">
      <div class="pl-page">
        <nav v-if="breadcrumbCurrent" class="pl-crumbs" aria-label="Breadcrumb">
          <i class="pi pi-home" aria-hidden="true"></i>
          <template v-if="breadcrumbGroup">
            <i class="pi pi-angle-right" aria-hidden="true"></i>
            <span>{{ breadcrumbGroup }}</span>
          </template>
          <span class="pl-crumbs-sep">/</span>
          <strong>{{ breadcrumbCurrent }}</strong>
        </nav>

        <header class="pl-head mo-head">
          <div class="min-w-0">
            <h1 class="pl-title">{{ pageTitle }}</h1>
          </div>
          <div class="pl-head-actions mo-head-actions">
            <div v-if="needsJabatanPicker" class="flex align-items-center gap-2">
              <label for="mo-jabatan" class="text-sm white-space-nowrap">Jabatan aktif</label>
              <Select id="mo-jabatan" v-model="jabatanFilter" :options="jabatanSelect" option-label="label" option-value="value" placeholder="Pilih jabatan…" size="small" class="w-16rem" />
            </div>
            <div class="mo-search" aria-label="Cari unit atau jabatan">
              <i class="pi pi-search mo-search__ico" aria-hidden="true"></i>
              <AutoComplete
                v-model="searchQuery"
                input-id="mo-search"
                :suggestions="searchSuggestions"
                option-label="title"
                :loading="searchLoading"
                :disabled="!instansiId"
                placeholder="Cari unit, jabatan, atau pejabat…"
                class="mo-search-ac"
                input-class="mo-search-input"
                panel-class="mo-search-panel"
                size="small"
                empty-search-message="Tidak ada hasil"
                aria-label="Cari unit, jabatan, atau pejabat"
                @complete="onSearchComplete"
                @item-select="onSearchSelect"
              >
                <template #option="{ option }">
                  <div class="mo-search-opt">
                    <i
                      class="pi mo-search-opt__ico"
                      :class="
                        option.kind === 'unit'
                          ? 'pi-sitemap'
                          : option.kind === 'pejabat'
                            ? 'pi-user'
                            : 'pi-id-card'
                      "
                      aria-hidden="true"
                    ></i>
                    <div class="mo-search-opt__body">
                      <span class="mo-search-opt__title">{{ option.title }}</span>
                      <span v-if="option.subtitle" class="mo-search-opt__sub">{{ option.subtitle }}</span>
                    </div>
                    <span class="mo-search-opt__kind">
                      {{
                        option.kind === 'unit'
                          ? 'Unit'
                          : option.kind === 'pejabat'
                            ? 'Pejabat'
                            : 'Jabatan'
                      }}
                    </span>
                  </div>
                </template>
              </AutoComplete>
            </div>
            <SelectButton
              v-model="viewMode"
              :options="viewModeOptions"
              option-label="label"
              option-value="value"
              :allow-empty="false"
              size="small"
              aria-label="Mode tampilan"
            >
              <template #option="{ option }">
                <i :class="option.icon" aria-hidden="true" />
                <span>{{ option.label }}</span>
              </template>
            </SelectButton>
            <Button
              icon="pi pi-refresh"
              severity="secondary"
              outlined
              size="small"
              aria-label="Muat ulang daftar"
              :loading="loading"
              @click="reloadAll"
            />
          </div>
        </header>

        <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

        <section v-if="instansiOptions.length > 1" class="pl-filters">
          <div class="pl-filter">
            <label for="mo-f-ins">Instansi</label>
            <Select
              id="mo-f-ins"
              v-model="curInstansi"
              :options="instansiOptions"
              option-label="instansi_nama"
              placeholder="Instansi"
              size="small"
              class="w-full"
            />
          </div>
        </section>

        <section
          v-if="isStrukturView"
          class="pl-table-card mo-struktur-card"
          aria-label="Struktur organisasi"
        >
          <div class="pl-pane-head">
            <div>
              <h2 class="pl-pane-title" style="padding: 0">Struktur organisasi</h2>
              <p class="pl-pane-sub" style="padding: 0">
                Klik unit untuk memilih.
                <template v-if="selectedOrg"> · Terpilih: {{ selectedOrgLabel }}</template>
                · Kelola jabatan di mode Daftar.
              </p>
            </div>
            <div class="pl-actions">
              <button
                v-if="canInsert"
                type="button"
                class="pl-icon-btn"
                aria-label="Tambah unit kerja"
                title="Tambah unit kerja"
                :disabled="!instansiId"
                @click="openOrgCreate"
              >
                <i class="pi pi-plus" aria-hidden="true"></i>
              </button>
              <template v-if="selectedOrg">
                <button
                  v-if="canUpdate"
                  type="button"
                  class="pl-icon-btn"
                  aria-label="Ubah unit"
                  @click="openOrgEdit"
                >
                  <i class="pi pi-pencil" aria-hidden="true"></i>
                </button>
                <button
                  v-if="canDelete"
                  type="button"
                  class="pl-icon-btn pl-icon-btn--danger"
                  aria-label="Hapus unit"
                  @click="deleteOrg"
                >
                  <i class="pi pi-trash" aria-hidden="true"></i>
                </button>
              </template>
            </div>
          </div>
          <div class="mo-struktur-flow-wrap">
            <OrgStructureFlow
              :rows="orgRows"
              :selected-id="selectedOrgId"
              height="100%"
              @select="onFlowSelect"
            />
          </div>
        </section>

        <div v-else class="pl-split">
          <section class="pl-table-card mo-unit-card" aria-label="Pohon unit kerja">
            <div class="pl-pane-head mo-unit-card__head">
              <h2 class="pl-pane-title" style="padding: 0">Unit kerja</h2>
              <div class="pl-actions">
                <button
                  v-if="treeNodes.length"
                  type="button"
                  class="pl-icon-btn"
                  :aria-label="hasExpandedTree ? 'Tutup semua cabang' : 'Buka semua cabang'"
                  :title="hasExpandedTree ? 'Collapse semua' : 'Expand semua'"
                  @click="hasExpandedTree ? collapseAllTree() : expandAllTree()"
                >
                  <i
                    class="pi"
                    :class="hasExpandedTree ? 'pi-chevron-up' : 'pi-chevron-down'"
                    aria-hidden="true"
                  ></i>
                </button>
                <button
                  v-if="canUpdate"
                  type="button"
                  class="pl-icon-btn"
                  aria-label="Ubah unit"
                  title="Ubah unit"
                  :disabled="!selectedOrg"
                  @click="openOrgEdit"
                >
                  <i class="pi pi-pencil" aria-hidden="true"></i>
                </button>
                <button
                  v-if="canDelete"
                  type="button"
                  class="pl-icon-btn pl-icon-btn--danger"
                  aria-label="Hapus unit"
                  title="Hapus unit"
                  :disabled="!selectedOrg"
                  @click="deleteOrg"
                >
                  <i class="pi pi-trash" aria-hidden="true"></i>
                </button>
                <button
                  v-if="canInsert"
                  type="button"
                  class="pl-icon-btn"
                  aria-label="Tambah unit kerja"
                  title="Tambah unit kerja"
                  :disabled="!instansiId"
                  @click="openOrgCreate"
                >
                  <i class="pi pi-plus" aria-hidden="true"></i>
                </button>
              </div>
            </div>
            <div class="mo-pane-body">
              <div v-if="!treeNodes.length && !loading" class="pl-empty">
                <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-sitemap"></i></span>
                <p>Belum ada unit kerja pada instansi ini.</p>
              </div>
              <Tree
                v-else
                v-model:selection-keys="selectedKey"
                v-model:expanded-keys="expandedKeys"
                :value="treeNodes"
                selection-mode="single"
                :loading="loading"
                class="pl-tree"
                @node-select="onTreeSelect"
              />
            </div>
          </section>

          <OrgJabatanPanel
            :selected-org="selectedOrg"
            :selected-org-label="selectedOrgLabel"
            :jabatan-rows="jabatanRows"
            :focus-jabatan-id="focusJabatanId"
            empty-hint="Pilih unit di kiri untuk melihat dan mengatur jabatan."
            :can-jab-insert="canJabInsert"
            :can-jab-update="canJabUpdate"
            :can-jab-delete="canJabDelete"
            :can-assign="canAssign"
            @create-jab="openJabCreate"
            @edit-jab="openJabEdit"
            @delete-jab="deleteJab"
            @assign="openAssign"
            @end-assign="endAssign"
          />
        </div>
      </div>
    </div>

    <AppModalDialog v-model:visible="showOrgForm" variant="primary" :title="orgForm.organisasi_id ? 'Ubah unit' : 'Unit kerja baru'" size="form">
      <div class="mo-field">
        <label>Kode</label>
        <InputText v-model="orgForm.organisasi_kode" size="small" class="w-full" />
      </div>
      <div class="mo-field">
        <label>Nama</label>
        <InputText v-model="orgForm.organisasi_nama" size="small" class="w-full" />
      </div>
      <div class="mo-field">
        <label>Nama singkat</label>
        <InputText v-model="orgForm.organisasi_nama_singkat" size="small" class="w-full" />
      </div>
      <div class="mo-field">
        <label>Induk</label>
        <Select
          v-model="orgForm.parent_id"
          :options="parentOptions"
          option-label="organisasi_nama"
          option-value="organisasi_id"
          show-clear
          placeholder="Tanpa induk"
          size="small"
          class="w-full"
        />
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" @click="showOrgForm = false" />
        <Button label="Simpan" size="small" :loading="saving" @click="saveOrg" />
      </template>
    </AppModalDialog>

    <AppModalDialog v-model:visible="showJabForm" variant="primary" :title="jabForm.jabatan_id ? 'Ubah jabatan' : 'Jabatan baru'" size="form">
      <div class="mo-field flex-row align-items-center gap-2">
        <Checkbox
          v-model="jabForm.status_kepala"
          :binary="true"
          :true-value="1"
          :false-value="0"
          input-id="kepala"
          @update:model-value="onKepalaToggle"
        />
        <label for="kepala">Kepala unit</label>
      </div>
      <div class="mo-field">
        <label>Kode jabatan</label>
        <InputText
          v-if="Number(jabForm.status_kepala) === 1"
          :model-value="selectedOrgKode"
          size="small"
          class="w-full"
          readonly
          disabled
        />
        <div v-else class="mo-kode-row">
          <span class="mo-kode-prefix" :title="selectedOrgKode">{{ selectedOrgKode || '—' }}.</span>
          <InputText
            :model-value="jabForm.jabatan_kode_suffix"
            size="small"
            class="mo-kode-suffix"
            maxlength="4"
            inputmode="numeric"
            placeholder="1000"
            aria-label="Empat digit terakhir kode jabatan"
            @input="onJabatanSuffixInput"
          />
        </div>
        <small class="mo-kode-hint">
          <template v-if="Number(jabForm.status_kepala) === 1">
            Kepala memakai kode unit: <strong>{{ jabatanKodePreview }}</strong>
          </template>
          <template v-else>
            Non-kepala: kode unit + 4 digit. Hasil: <strong>{{ jabatanKodePreview }}</strong>
          </template>
        </small>
      </div>
      <div class="mo-field">
        <label>Nama jabatan</label>
        <InputText v-model="jabForm.jabatan_nama" size="small" class="w-full" />
      </div>
      <div class="mo-field">
        <label>Singkat</label>
        <InputText v-model="jabForm.jabatan_singkat" size="small" class="w-full" />
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" @click="showJabForm = false" />
        <Button label="Simpan" size="small" :loading="saving" @click="saveJab" />
      </template>
    </AppModalDialog>

    <AppModalDialog v-model:visible="showAssign" variant="primary" title="Tugaskan pejabat" size="md">
      <div class="mo-field">
        <label>Cari pengguna</label>
        <div class="flex gap-2">
          <InputText v-model="userKeyword" size="small" class="w-full" @keyup.enter="searchUsers" />
          <Button icon="pi pi-search" size="small" aria-label="Cari user" @click="searchUsers" />
        </div>
      </div>
      <div class="mo-field">
        <label>Pengguna</label>
        <Select
          v-model="assignForm.user_id"
          :options="userOptions"
          option-label="nama"
          option-value="user_id"
          size="small"
          class="w-full"
        />
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" @click="showAssign = false" />
        <Button label="Simpan" size="small" :loading="saving" @click="saveAssign" />
      </template>
    </AppModalDialog>
  </div>
</template>
