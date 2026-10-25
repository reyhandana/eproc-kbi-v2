<script setup>
/**
 * Profil evaluasi: daftar profil (pl-page), komponen, set default, katalog baca.
 */
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, ref } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Menu from 'primevue/menu';
import Message from 'primevue/message';
import Select from 'primevue/select';
import Tab from 'primevue/tab';
import TabList from 'primevue/tablist';
import Tabs from 'primevue/tabs';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import { profilBolehDitawarkanSebagaiDefault, unwrapList } from '../../_shared/eprocMdHelpers.ts';

// ============================================================
// PROPS / EMITS
// ============================================================
const props = defineProps({
  /** ID modul dispatcher (sama dengan layar induk). */
  moduleId: { type: String, required: true },
});

const emit = defineEmits(['changed']);

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + RBAC + umpan balik UI
const { module } = useApi();
const { can } = useRbac(props.moduleId);
const toast = useToast();
const { confirmDelete } = useSwal();
const { formatUserFacingError } = useUtils();
const { first, limit, rowsPerPageOptions } = useFwTablePagination();
/** Metadata modul dari pohon boot. */
const auth = useAuthStore();

// ============================================================
// LOCAL STATE
// ============================================================
/** Tab aktif: profil | formula | ronde. */
const subView = ref('profil');
/** Error muat halaman. */
const pageError = ref('');
/** Baris profil. */
const rows = ref([]);
/** Total profil. */
const total = ref(0);
/** Loading daftar profil. */
const loading = ref(false);
/** Keyword input. */
const keyword = ref('');
/** Keyword terapan. */
const appliedKeyword = ref('');
/** Katalog formula (baca). */
const formulaRows = ref([]);
/** Tipe ronde (baca). */
const rondeRows = ref([]);
/** Opsi formula untuk form. */
const formulaOptions = ref([]);
/** Opsi metode untuk set default. */
const metodeOptions = ref([]);
/** Opsi jenis untuk set default. */
const jenisOptions = ref([]);
/** Dialog profil terbuka. */
const showForm = ref(false);
/** Mode form profil. */
const formMode = ref('create');
/** Draft profil. */
const form = ref({});
/** Menyimpan profil. */
const saving = ref(false);
/** Dialog daftar komponen terbuka. */
const showKomponen = ref(false);
/** Profil terpilih untuk komponen. */
const komponenParent = ref(null);
/** Baris komponen. */
const komponenRows = ref([]);
/** Dialog form komponen. */
const showKomponenForm = ref(false);
/** Mode form komponen. */
const komponenFormMode = ref('create');
/** Draft komponen. */
const komponenForm = ref({});
/** Menyimpan komponen. */
const komponenSaving = ref(false);
/** Menu kebab + baris aktif. */
const rowMenuRef = ref(null);
/** Baris yang menu kebab-nya sedang dibuka. */
const menuRow = ref(null);
/** Dialog set default. */
const showDefault = ref(false);
/** Draft set default. */
const defaultForm = ref({ evaluasi_metode_id: null, metode_id: null, jenis_pengadaan_id: null });
/** Menyimpan default. */
const defaultSaving = ref(false);

/** Status profil. */
const statusOptions = [
  { label: 'Draft', value: 'draft' },
  { label: 'Aktif', value: 'aktif' },
  { label: 'Nonaktif', value: 'nonaktif' },
];
/** Tipe komponen. */
const tipeOptions = [
  { label: 'Skor', value: 'skor' },
  { label: 'Lulus / tidak lulus', value: 'pass_fail' },
];
/** Sumber komponen — nilai dari katalog, bukan rumus UI. */
const sumberOptions = [
  { label: 'Isian evaluator', value: 'manual' },
  { label: 'Harga otomatis', value: 'harga_otomatis' },
];

/** RBAC tambah profil. */
const canInsert = computed(() => can('evaluasi_metode_insert'));
/** RBAC ubah profil. */
const canUpdate = computed(() => can('evaluasi_metode_update'));
/** RBAC hapus profil. */
const canDelete = computed(() => can('evaluasi_metode_delete'));
/** RBAC tambah komponen. */
const canKomponenInsert = computed(() => can('evaluasi_metode_komponen_insert'));
/** RBAC ubah komponen. */
const canKomponenUpdate = computed(() => can('evaluasi_metode_komponen_update'));
/** RBAC hapus komponen. */
const canKomponenDelete = computed(() => can('evaluasi_metode_komponen_delete'));
/** RBAC set default. */
const canSetDefault = computed(() => can('evaluasi_metode_set_default'));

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
const fwModule = computed(() => findAuthModuleById(auth.modules, props.moduleId));
/** Judul halaman dari metadata. */
const pageTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Profil Evaluasi');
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

/** Halaman aktif (1-based). */
const currentPage = computed(() => Math.floor(first.value / limit.value) + 1);
/** Jumlah halaman. */
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / limit.value)));
/** Jendela nomor halaman (maks. 5). */
const pageNumbers = computed(() => {
  const size = Math.min(5, pageCount.value);
  let start = Math.max(1, currentPage.value - 2);
  if (start + size - 1 > pageCount.value) start = pageCount.value - size + 1;
  return Array.from({ length: size }, (_, i) => start + i);
});
/** Teks rentang baris di pager. */
const rangeText = computed(() =>
  total.value === 0 ? '0' : `${first.value + 1}–${Math.min(first.value + limit.value, total.value)}`,
);
/** Opsi baris per halaman. */
const rowsOptions = computed(() => [5, 10, ...rowsPerPageOptions.filter((n) => n >= 25 && n <= 100)]);
/** Label status profil untuk pil. */
const statusLabel = {
  draft: 'Draft',
  aktif: 'Aktif',
  nonaktif: 'Nonaktif',
};
/** Kelas pil status profil. */
function statusPillClass(status) {
  if (status === 'aktif') return 'pl-bool--yes';
  if (status === 'nonaktif') return 'pl-bool--no';
  return 'pl-bool--warn';
}
/** Item menu kebab per baris profil. */
const rowMenuItems = computed(() => {
  const r = menuRow.value;
  if (!r) return [];
  const items = [
    { label: 'Komponen', icon: 'pi pi-percentage', command: () => openKomponen(r) },
  ];
  if (canSetDefault.value && profilBolehDitawarkanSebagaiDefault(r.evaluasi_metode_status)) {
    items.push({ label: 'Jadikan default', icon: 'pi pi-bookmark', command: () => openDefault(r) });
  }
  if (canUpdate.value) {
    items.push({ label: 'Ubah', icon: 'pi pi-pencil', command: () => openEdit(r) });
  }
  if (canDelete.value) {
    items.push({ label: 'Hapus', icon: 'pi pi-trash', class: 'pl-menu-danger', command: () => handleDelete(r) });
  }
  return items;
});

/** Nomor urut baris lintas halaman. */
function rowNo(index) {
  return first.value + index + 1;
}

// ============================================================
// HANDLERS
// ============================================================
/** Muat katalog formula & tipe ronde (baca). */
async function loadCatalogs() {
  const [fRes, rRes] = await Promise.all([
    module(props.moduleId, 'evaluasi_formula', 'list', { page: 1, limit: 200 }),
    module(props.moduleId, 'bidding_tipe_ronde', 'list', { page: 1, limit: 200 }),
  ]);
  formulaRows.value = unwrapList(fRes.result);
  formulaOptions.value = formulaRows.value;
  rondeRows.value = unwrapList(rRes.result);
}

/** Muat daftar profil. */
async function loadList() {
  loading.value = true;
  pageError.value = '';
  try {
    const page = Math.floor(first.value / limit.value) + 1;
    const res = await module(props.moduleId, 'evaluasi_metode', 'list', {
      page,
      limit: limit.value,
      keyword: appliedKeyword.value,
    });
    rows.value = unwrapList(res.result);
    total.value = Number(res.total ?? 0);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    rows.value = [];
    total.value = 0;
  } finally {
    loading.value = false;
  }
}

/** Terapkan pencarian profil. */
function handleSearch() {
  appliedKeyword.value = keyword.value.trim();
  first.value = 0;
  void loadList();
}

/** Bersihkan kata kunci lalu muat ulang. */
function clearKeyword() {
  keyword.value = '';
  handleSearch();
}

/** Enter di kolom cari. */
function onSearchKeydown(e) {
  if (e.key === 'Enter') handleSearch();
}

/** Pindah halaman bernomor. */
function goPage(p) {
  const page = Math.min(Math.max(1, p), pageCount.value);
  first.value = (page - 1) * limit.value;
  void loadList();
}

/** Ganti baris per halaman. */
function onRowsChange() {
  first.value = 0;
  void loadList();
}

/** Buka menu kebab baris. */
function openRowMenu(event, row) {
  menuRow.value = row;
  rowMenuRef.value?.toggle(event);
}

/** Muat ulang daftar + katalog. */
async function reloadAll() {
  try {
    await loadCatalogs();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
  await loadList();
}

/** Form profil kosong. */
function emptyProfil() {
  return {
    evaluasi_metode_id: null,
    evaluasi_formula_id: null,
    evaluasi_metode_nama: '',
    evaluasi_metode_min_skor_teknis: null,
    evaluasi_metode_preferensi_tkdn_maksimal: null,
    evaluasi_metode_status: 'draft',
  };
}

/** Buka form tambah profil. */
async function openCreate() {
  try {
    await loadCatalogs();
  } catch (e) {
    toast.error(formatUserFacingError(e));
    return;
  }
  formMode.value = 'create';
  form.value = emptyProfil();
  showForm.value = true;
}

/** Buka form ubah profil. */
async function openEdit(row) {
  try {
    await loadCatalogs();
  } catch (e) {
    toast.error(formatUserFacingError(e));
    return;
  }
  formMode.value = 'edit';
  form.value = { ...emptyProfil(), ...row };
  showForm.value = true;
}

/** Simpan create/update profil. */
async function saveForm() {
  saving.value = true;
  try {
    const action = formMode.value === 'edit' ? 'update' : 'insert';
    await module(props.moduleId, 'evaluasi_metode', action, { ...form.value });
    toast.success(formMode.value === 'edit' ? 'Profil diperbarui.' : 'Profil disimpan.');
    showForm.value = false;
    await loadList();
    emit('changed');
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Konfirmasi dan hapus profil. */
async function handleDelete(row) {
  const ok = await confirmDelete('Hapus profil evaluasi?', 'Profil yang masih dipakai sebagai default tidak dapat dihapus.');
  if (!ok) return;
  try {
    await module(props.moduleId, 'evaluasi_metode', 'delete', { evaluasi_metode_id: row.evaluasi_metode_id });
    toast.success('Profil dihapus.');
    await loadList();
    emit('changed');
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Buka dialog komponen untuk satu profil. */
async function openKomponen(row) {
  komponenParent.value = row;
  showKomponen.value = true;
  await loadKomponen();
}

/** Muat komponen profil terpilih. */
async function loadKomponen() {
  if (!komponenParent.value) return;
  try {
    const res = await module(props.moduleId, 'evaluasi_metode_komponen', 'list', {
      page: 1,
      limit: 200,
      evaluasi_metode_id: komponenParent.value.evaluasi_metode_id,
    });
    komponenRows.value = unwrapList(res.result);
  } catch (e) {
    toast.error(formatUserFacingError(e));
    komponenRows.value = [];
  }
}

/** Form komponen kosong dengan FK profil. */
function emptyKomponen() {
  return {
    evaluasi_metode_komponen_id: null,
    evaluasi_metode_id: komponenParent.value?.evaluasi_metode_id,
    evaluasi_metode_komponen_nama: '',
    evaluasi_metode_komponen_tipe: 'skor',
    evaluasi_metode_komponen_sumber: 'manual',
    evaluasi_metode_komponen_bobot: null,
    evaluasi_metode_komponen_urutan: komponenRows.value.length + 1,
  };
}

/** Buka form tambah komponen. */
function openKomponenCreate() {
  komponenFormMode.value = 'create';
  komponenForm.value = emptyKomponen();
  showKomponenForm.value = true;
}

/** Buka form ubah komponen. */
function openKomponenEdit(row) {
  komponenFormMode.value = 'edit';
  komponenForm.value = { ...emptyKomponen(), ...row };
  showKomponenForm.value = true;
}

/** Simpan komponen — validasi bobot di server. */
async function saveKomponen() {
  komponenSaving.value = true;
  try {
    const action = komponenFormMode.value === 'edit' ? 'update' : 'insert';
    await module(props.moduleId, 'evaluasi_metode_komponen', action, { ...komponenForm.value });
    toast.success(komponenFormMode.value === 'edit' ? 'Komponen diperbarui.' : 'Komponen disimpan.');
    showKomponenForm.value = false;
    await loadKomponen();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    komponenSaving.value = false;
  }
}

/** Konfirmasi dan hapus komponen. */
async function handleKomponenDelete(row) {
  const ok = await confirmDelete('Hapus komponen?', 'Total bobot skor tersisa harus tetap 100 bila masih ada komponen skor.');
  if (!ok) return;
  try {
    await module(props.moduleId, 'evaluasi_metode_komponen', 'delete', {
      evaluasi_metode_komponen_id: row.evaluasi_metode_komponen_id,
    });
    toast.success('Komponen dihapus.');
    await loadKomponen();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Buka dialog set default — picklist lokal modul ini. */
async function openDefault(row) {
  try {
    const [mRes, jRes] = await Promise.all([
      module(props.moduleId, 'picklist', 'metode', { page: 1, limit: 200 }),
      module(props.moduleId, 'picklist', 'jenis_pengadaan', { page: 1, limit: 200 }),
    ]);
    metodeOptions.value = unwrapList(mRes.result);
    jenisOptions.value = unwrapList(jRes.result);
  } catch (e) {
    toast.error(formatUserFacingError(e));
    return;
  }
  defaultForm.value = {
    evaluasi_metode_id: row.evaluasi_metode_id,
    metode_id: null,
    jenis_pengadaan_id: null,
  };
  showDefault.value = true;
}

/** Terapkan profil default ke metode dan/atau jenis. */
async function saveDefault() {
  defaultSaving.value = true;
  try {
    await module(props.moduleId, 'evaluasi_metode', 'set_default', { ...defaultForm.value });
    toast.success('Profil default ditetapkan.');
    showDefault.value = false;
    await loadList();
    emit('changed');
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    defaultSaving.value = false;
  }
}

onMounted(async () => {
  try {
    await loadCatalogs();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
  await loadList();
});

defineExpose({ reload: loadList });
</script>

<template>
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

      <header class="pl-head">
        <div class="min-w-0">
          <h1 class="pl-title">{{ pageTitle }}</h1>
          <p v-if="pageSubtitle" class="pl-subtitle">{{ pageSubtitle }}</p>
        </div>
        <div class="pl-head-actions flex flex-wrap align-items-center gap-2">
          <Button
            icon="pi pi-refresh"
            severity="secondary"
            outlined
            size="small"
            aria-label="Muat ulang daftar"
            :loading="loading"
            @click="reloadAll"
          />
          <Button
            v-if="canInsert && subView === 'profil'"
            label="Tambah profil"
            icon="pi pi-plus"
            size="small"
            class="pl-add"
            @click="openCreate"
          />
        </div>
      </header>

      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

      <Message class="pl-note" severity="info" :closable="false">
        Rumus pemenang tidak dihitung di sini. Katalog formula hanya dibaca; komponen berbobot disimpan sebagai data.
        Total bobot skor harus 100. Harga otomatis tidak memakai skor evaluator.
      </Message>

      <section v-if="subView === 'profil'" class="pl-filters">
        <div class="pl-search">
          <i class="pi pi-search" aria-hidden="true"></i>
          <input
            v-model="keyword"
            type="text"
            placeholder="Cari nama profil atau formula…"
            aria-label="Cari nama profil atau formula"
            @keydown="onSearchKeydown"
          />
          <button
            v-if="keyword"
            type="button"
            class="pl-search-clear"
            aria-label="Hapus kata kunci"
            @click="clearKeyword"
          >
            <i class="pi pi-times" aria-hidden="true"></i>
          </button>
        </div>
      </section>

      <section class="pl-tabs-wrap">
        <Tabs v-model:value="subView">
          <TabList>
            <Tab value="profil">
              <span class="emp-tab"><i class="pi pi-sliders-h" aria-hidden="true" /> Profil</span>
            </Tab>
            <Tab value="formula">
              <span class="emp-tab"><i class="pi pi-book" aria-hidden="true" /> Katalog formula</span>
            </Tab>
            <Tab value="ronde">
              <span class="emp-tab"><i class="pi pi-replay" aria-hidden="true" /> Tipe ronde</span>
            </Tab>
          </TabList>
        </Tabs>
      </section>

      <section v-if="subView === 'profil'" class="pl-table-card">
        <div class="pl-table-scroll">
          <DataTable :value="rows" :loading="loading" data-key="evaluasi_metode_id" lazy class="pl-table">
            <template #empty>
              <div class="pl-empty">
                <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
                <p>Belum ada profil untuk filter ini. Susun profil dari katalog formula, lalu atur komponen berbobot bila diperlukan.</p>
              </div>
            </template>
            <Column header="No" style="width: 3.25rem" header-class="text-center" body-class="text-center">
              <template #body="{ index }">
                <span class="pl-row-no">{{ rowNo(index) }}</span>
              </template>
            </Column>
            <Column header="Profil" style="min-width: 10rem">
              <template #body="{ data }">
                <button v-if="canUpdate" type="button" class="pl-link" @click="openEdit(data)">
                  <AppHighlightText :text="data.evaluasi_metode_nama || '—'" :keyword="appliedKeyword" />
                </button>
                <AppHighlightText v-else :text="data.evaluasi_metode_nama || '—'" :keyword="appliedKeyword" />
              </template>
            </Column>
            <Column header="Formula" style="min-width: 9rem">
              <template #body="{ data }">
                <AppHighlightText :text="data.evaluasi_formula_nama || '—'" :keyword="appliedKeyword" />
              </template>
            </Column>
            <Column header="Status" style="width: 7.5rem">
              <template #body="{ data }">
                <span class="pl-bool" :class="statusPillClass(data.evaluasi_metode_status)">
                  {{ statusLabel[data.evaluasi_metode_status] || data.evaluasi_metode_status || '—' }}
                </span>
              </template>
            </Column>
            <Column header="Aksi" style="width: 9rem">
              <template #body="{ data }">
                <div class="pl-actions">
                  <button type="button" class="pl-icon-btn" aria-label="Komponen" @click="openKomponen(data)">
                    <i class="pi pi-percentage" aria-hidden="true"></i>
                  </button>
                  <button
                    v-if="canUpdate"
                    type="button"
                    class="pl-icon-btn"
                    aria-label="Ubah"
                    @click="openEdit(data)"
                  >
                    <i class="pi pi-pencil" aria-hidden="true"></i>
                  </button>
                  <button
                    type="button"
                    class="pl-icon-btn"
                    aria-label="Aksi lainnya"
                    aria-haspopup="true"
                    @click="openRowMenu($event, data)"
                  >
                    <i class="pi pi-ellipsis-v" aria-hidden="true"></i>
                  </button>
                </div>
              </template>
            </Column>
          </DataTable>
        </div>
        <Menu ref="rowMenuRef" :model="rowMenuItems" popup />
        <footer class="pl-pager">
          <div class="pl-pager-left">
            <span>Baris per halaman</span>
            <Select
              v-model="limit"
              :options="rowsOptions"
              size="small"
              class="pl-pager-select"
              aria-label="Baris per halaman"
              @change="onRowsChange"
            />
            <span>{{ rangeText }} dari <strong>{{ total }}</strong> profil</span>
          </div>
          <nav class="pl-pager-right" aria-label="Navigasi halaman">
            <button
              type="button"
              class="pl-page-btn"
              :disabled="currentPage <= 1"
              aria-label="Halaman sebelumnya"
              @click="goPage(currentPage - 1)"
            >
              <i class="pi pi-angle-left" aria-hidden="true"></i>
            </button>
            <button
              v-for="p in pageNumbers"
              :key="p"
              type="button"
              class="pl-page-btn"
              :class="{ 'pl-page-btn--on': p === currentPage }"
              :aria-current="p === currentPage ? 'page' : undefined"
              @click="goPage(p)"
            >
              {{ p }}
            </button>
            <button
              type="button"
              class="pl-page-btn"
              :disabled="currentPage >= pageCount"
              aria-label="Halaman berikutnya"
              @click="goPage(currentPage + 1)"
            >
              <i class="pi pi-angle-right" aria-hidden="true"></i>
            </button>
          </nav>
        </footer>
      </section>

      <section v-else-if="subView === 'formula'" class="pl-table-card">
        <div class="pl-table-scroll">
          <DataTable :value="formulaRows" data-key="evaluasi_formula_id" class="pl-table">
            <template #empty>
              <div class="pl-empty">
                <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
                <p>Katalog formula belum tersedia.</p>
              </div>
            </template>
            <Column field="evaluasi_formula_kode" header="Kode" style="min-width: 10rem" />
            <Column field="evaluasi_formula_nama" header="Nama" style="min-width: 12rem" />
            <Column header="Butuh komponen" style="width: 9rem">
              <template #body="{ data }">
                <span class="pl-bool" :class="data.evaluasi_formula_butuh_komponen ? 'pl-bool--info' : 'pl-bool--no'">
                  {{ data.evaluasi_formula_butuh_komponen ? 'Ya' : 'Tidak' }}
                </span>
              </template>
            </Column>
          </DataTable>
        </div>
      </section>

      <section v-else class="pl-table-card">
        <div class="pl-table-scroll">
          <DataTable :value="rondeRows" data-key="bidding_tipe_ronde_id" class="pl-table">
            <template #empty>
              <div class="pl-empty">
                <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
                <p>Katalog tipe ronde belum tersedia.</p>
              </div>
            </template>
            <Column field="bidding_tipe_ronde_kode" header="Kode" style="min-width: 8rem" />
            <Column field="bidding_tipe_ronde_nama" header="Nama" style="min-width: 10rem" />
          </DataTable>
        </div>
      </section>
    </div>

    <AppModalDialog
      v-model:visible="showForm"
      variant="primary"
      icon="pi pi-sliders-h"
      :title="formMode === 'edit' ? 'Ubah profil evaluasi' : 'Tambah profil evaluasi'"
      size="form"
      maximizable
    >
      <div class="fw-dialog-host">
        <div class="emp-form-grid">
          <div class="emp-field emp-field--full">
            <label for="emp-em-nama">Nama profil <span class="emp-req">*</span></label>
            <InputText id="emp-em-nama" v-model="form.evaluasi_metode_nama" fluid />
          </div>
          <div class="emp-field">
            <label for="emp-em-formula">Formula <span class="emp-req">*</span></label>
            <Select
              id="emp-em-formula"
              v-model="form.evaluasi_formula_id"
              :options="formulaOptions"
              option-label="evaluasi_formula_nama"
              option-value="evaluasi_formula_id"
              placeholder="Pilih dari katalog"
              fluid
            />
          </div>
          <div class="emp-field">
            <label for="emp-em-status">Status</label>
            <Select
              id="emp-em-status"
              v-model="form.evaluasi_metode_status"
              :options="statusOptions"
              option-label="label"
              option-value="value"
              fluid
            />
          </div>
          <div class="emp-field">
            <label for="emp-em-min">Ambang skor teknis</label>
            <InputNumber
              id="emp-em-min"
              v-model="form.evaluasi_metode_min_skor_teknis"
              fluid
              :min-fraction-digits="0"
              :max-fraction-digits="2"
            />
          </div>
          <div class="emp-field">
            <label for="emp-em-tkdn">Preferensi TKDN maksimal</label>
            <InputNumber
              id="emp-em-tkdn"
              v-model="form.evaluasi_metode_preferensi_tkdn_maksimal"
              fluid
              :min-fraction-digits="0"
              :max-fraction-digits="2"
            />
          </div>
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" @click="showForm = false" />
        <Button label="Simpan" icon="pi pi-check" size="small" :loading="saving" @click="saveForm" />
      </template>
    </AppModalDialog>

    <AppModalDialog
      v-model:visible="showKomponen"
      variant="info"
      icon="pi pi-percentage"
      title="Komponen profil"
      :subtitle="komponenParent?.evaluasi_metode_nama"
      size="form"
      maximizable
    >
      <div class="fw-dialog-host emp-nested">
        <div class="flex justify-content-end">
          <Button
            v-if="canKomponenInsert"
            label="Tambah komponen"
            icon="pi pi-plus"
            size="small"
            @click="openKomponenCreate"
          />
        </div>
        <DataTable :value="komponenRows" data-key="evaluasi_metode_komponen_id" class="pl-table">
          <Column field="evaluasi_metode_komponen_urutan" header="Urutan" style="width: 5rem" />
          <Column field="evaluasi_metode_komponen_nama" header="Nama" />
          <Column field="evaluasi_metode_komponen_tipe" header="Tipe" />
          <Column field="evaluasi_metode_komponen_sumber" header="Sumber" />
          <Column field="evaluasi_metode_komponen_bobot" header="Bobot" />
          <Column header="Aksi" style="width: 6.5rem">
            <template #body="{ data }">
              <div class="emp-nested-actions">
                <Button
                  v-if="canKomponenUpdate"
                  icon="pi pi-pencil"
                  text
                  rounded
                  size="small"
                  aria-label="Ubah"
                  @click="openKomponenEdit(data)"
                />
                <Button
                  v-if="canKomponenDelete"
                  icon="pi pi-trash"
                  text
                  rounded
                  size="small"
                  severity="danger"
                  aria-label="Hapus"
                  @click="handleKomponenDelete(data)"
                />
              </div>
            </template>
          </Column>
          <template #empty>
            <p class="emp-empty-inline">Belum ada komponen. Formula tanpa komponen skor tidak wajib diisi.</p>
          </template>
        </DataTable>
      </div>
    </AppModalDialog>

    <AppModalDialog
      v-model:visible="showKomponenForm"
      variant="primary"
      icon="pi pi-percentage"
      :title="komponenFormMode === 'edit' ? 'Ubah komponen' : 'Tambah komponen'"
      size="md"
    >
      <div class="fw-dialog-host">
        <div class="emp-form-grid">
          <div class="emp-field emp-field--full">
            <label for="emp-kom-nama">Nama <span class="emp-req">*</span></label>
            <InputText id="emp-kom-nama" v-model="komponenForm.evaluasi_metode_komponen_nama" fluid />
          </div>
          <div class="emp-field">
            <label for="emp-kom-tipe">Tipe <span class="emp-req">*</span></label>
            <Select
              id="emp-kom-tipe"
              v-model="komponenForm.evaluasi_metode_komponen_tipe"
              :options="tipeOptions"
              option-label="label"
              option-value="value"
              fluid
            />
          </div>
          <div class="emp-field">
            <label for="emp-kom-sumber">Sumber <span class="emp-req">*</span></label>
            <Select
              id="emp-kom-sumber"
              v-model="komponenForm.evaluasi_metode_komponen_sumber"
              :options="sumberOptions"
              option-label="label"
              option-value="value"
              fluid
            />
          </div>
          <div class="emp-field">
            <label for="emp-kom-bobot">Bobot (skor)</label>
            <InputNumber
              id="emp-kom-bobot"
              v-model="komponenForm.evaluasi_metode_komponen_bobot"
              fluid
              :min="0"
              :max="100"
              :min-fraction-digits="0"
              :max-fraction-digits="2"
            />
          </div>
          <div class="emp-field">
            <label for="emp-kom-urutan">Urutan <span class="emp-req">*</span></label>
            <InputNumber id="emp-kom-urutan" v-model="komponenForm.evaluasi_metode_komponen_urutan" fluid :min="0" />
          </div>
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" @click="showKomponenForm = false" />
        <Button label="Simpan" icon="pi pi-check" size="small" :loading="komponenSaving" @click="saveKomponen" />
      </template>
    </AppModalDialog>

    <AppModalDialog
      v-model:visible="showDefault"
      variant="primary"
      icon="pi pi-bookmark"
      title="Tetapkan profil default"
      subtitle="Pilih metode dan/atau jenis pengadaan."
      size="md"
    >
      <div class="fw-dialog-host">
        <div class="emp-form-grid">
          <div class="emp-field emp-field--full">
            <label for="emp-def-metode">Metode</label>
            <Select
              id="emp-def-metode"
              v-model="defaultForm.metode_id"
              :options="metodeOptions"
              option-label="metode_nama"
              option-value="metode_id"
              placeholder="Opsional"
              show-clear
              fluid
            />
          </div>
          <div class="emp-field emp-field--full">
            <label for="emp-def-jenis">Jenis pengadaan</label>
            <Select
              id="emp-def-jenis"
              v-model="defaultForm.jenis_pengadaan_id"
              :options="jenisOptions"
              option-label="jenis_pengadaan_nama"
              option-value="jenis_pengadaan_id"
              placeholder="Opsional"
              show-clear
              fluid
            />
          </div>
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" @click="showDefault = false" />
        <Button label="Terapkan" icon="pi pi-check" size="small" :loading="defaultSaving" @click="saveDefault" />
      </template>
    </AppModalDialog>
  </div>
</template>

<style scoped>
.emp-tab {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}

.emp-empty-inline {
  margin: 0.75rem;
  color: var(--fw-text-muted, var(--p-text-muted-color, #64748b));
}

.emp-form-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
  gap: 0.85rem 1rem;
}

.emp-field {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.emp-field--full {
  grid-column: 1 / -1;
}

.emp-field label {
  font-weight: 600;
  font-size: 0.8rem;
}

.emp-req {
  color: var(--p-red-500, #ef4444);
}

.emp-nested {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  min-height: 16rem;
}

.emp-nested-actions {
  display: inline-flex;
  gap: 0.25rem;
}
</style>
