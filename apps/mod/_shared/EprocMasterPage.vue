<script setup>
/**
 * Shell UI master data eProcurement: list pl-page (pola stage-pengumuman) + dialog CRUD.
 */
import { computed, onMounted, provide, ref } from 'vue';
import AutoComplete from 'primevue/autocomplete';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Menu from 'primevue/menu';
import MultiSelect from 'primevue/multiselect';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import ToggleSwitch from 'primevue/toggleswitch';
import { useActorWorkContext } from '@/composables/useActorWorkContext';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import EprocMasterChildPane from './EprocMasterChildPane.vue';
import { profilBolehDitawarkanSebagaiDefault, unwrapList } from './eprocMdHelpers.ts';
import './eprocMasterPage.css';

const props = defineProps({
  moduleId: { type: String, required: true },
  title: { type: String, required: true },
  /** Ikon fallback pemanggil; header halaman memakai metadata fw_modules. */
  icon: { type: String, default: 'ti ti-database' },
  option: { type: String, required: true },
  pk: { type: String, required: true },
  columns: { type: Array, required: true },
  fields: { type: Array, required: true },
  searchPlaceholder: { type: String, default: 'Cari…' },
  addLabel: { type: String, default: 'Tambah' },
  recordLabel: { type: String, default: 'data' },
  child: { type: Object, default: null },
  toolbarFilters: { type: Array, default: () => [] },
  /** Label di kiri kontrol (inline); default stacked di atas. */
  formInline: { type: Boolean, default: false },
  /** false = muat/CRUD tanpa picker jabatan aktif (`user_jabatan_id`). */
  requireWorkContext: { type: Boolean, default: true },
});

const emit = defineEmits(['changed']);

const { module } = useApi();
const { can } = useRbac(props.moduleId);
const toast = useToast();
const { confirmDelete } = useSwal();
const { formatUserFacingError } = useUtils();
const { first, limit, rowsPerPageOptions } = useFwTablePagination();
/** Metadata modul dari pohon boot. */
const auth = useAuthStore();
/** Konteks jabatan aktif (scope tenant konfigurasi). */
const {
  jabatanOptions,
  activeUserJabatanId,
  workContextError,
  needsJabatanPicker,
  withWorkContext,
  loadJabatanOptions,
  setActiveUserJabatanId,
} = useActorWorkContext(props.moduleId);

/** Payload API — dengan atau tanpa konteks jabatan aktif. */
function apiPayload(payload = {}) {
  return props.requireWorkContext ? withWorkContext(payload) : { ...payload };
}

provide('eprocWithWorkContext', apiPayload);

/** Opsi Select jabatan aktif (multi penempatan). */
const jabatanSelect = computed(() =>
  jabatanOptions.value.map((j) => ({
    label: String(j.label ?? j.jabatan_nama ?? 'Jabatan'),
    value: String(j.user_jabatan_id),
  })),
);
/** v-model jabatan + reload daftar saat ganti. */
const jabatanFilter = computed({
  get: () => activeUserJabatanId.value,
  set: (v) => {
    setActiveUserJabatanId(v);
    first.value = 0;
    void reloadAll();
  },
});

/** Baris halaman ini. */
const rows = ref([]);
/** Total server-side. */
const total = ref(0);
/** Loading tabel utama. */
const loading = ref(false);
/** Error muat halaman (ditampilkan AppPageAlert). */
const pageError = ref('');
/** Keyword input toolbar. */
const keyword = ref('');
/** Keyword terapan (API + highlight). */
const appliedKeyword = ref('');
/** Dialog form utama terbuka. */
const showForm = ref(false);
/** Mode form create|edit. */
const formMode = ref('create');
/** Draft form utama. */
const form = ref({});
/** Menyimpan form utama. */
const saving = ref(false);
/** Opsi select yang di-load dari API modul ini. */
const selectOptions = ref({});
/** Saran AutoComplete per baris repeater. */
const repeaterSuggestions = ref({});
/** Nilai filter toolbar (mis. tahun edisi). */
const toolbarFilterValues = ref(
  Object.fromEntries((props.toolbarFilters || []).map((f) => [f.key, f.default ?? null])),
);
/** Opsi Select untuk filter toolbar. */
const toolbarSelectOptions = ref({});
/** Dialog anak terbuka. */
const showChild = ref(false);
/** Baris induk untuk CRUD anak. */
const childParent = ref(null);
/** Menu kebab + baris aktif. */
const rowMenuRef = ref(null);
/** Baris yang menu kebab-nya sedang dibuka. */
const menuRow = ref(null);

/** Boleh tambah baris. */
const canInsert = computed(() => can(`${props.option}_insert`));
/** Boleh ubah baris. */
const canUpdate = computed(() => can(`${props.option}_update`));
/** Boleh hapus baris. */
const canDelete = computed(() => can(`${props.option}_delete`));
/** Tambah dinonaktifkan bila filter wajib toolbar belum terisi. */
const addDisabled = computed(() => {
  for (const filter of props.toolbarFilters || []) {
    if (!filter.required) continue;
    const v = toolbarFilterValues.value[filter.key];
    if (v === null || v === undefined || v === '') return true;
  }
  return false;
});
/** Tampilkan kolom aksi bila ada izin atau child pane. */
const showRowActions = computed(() => Boolean(props.child) || canUpdate.value || canDelete.value);
/** Field highlight pertama — judul biru yang membuka form ubah. */
const primaryField = computed(() => (props.columns || []).find((col) => col.highlight)?.field || props.columns?.[0]?.field || '');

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
/** Judul halaman dari metadata; fallback prop title. */
const pageTitle = computed(() => String(fwModule.value?.name ?? '').trim() || props.title);
/** Subjudul dari description; kosong = disembunyikan. */
const pageSubtitle = computed(() => String(fwModule.value?.description ?? '').trim());
/** Grup breadcrumb (segmen ke-2 menu). */
const breadcrumbGroup = computed(() => {
  const head = String(fwModule.value?.menu ?? '').split('/')[0];
  const parts = head.split(';');
  return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});
/** Label breadcrumb terakhir (singkatan dalam kurung, atau judul). */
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
/** Opsi baris per halaman (5/10 + opsi ≥25). */
const rowsOptions = computed(() => [5, 10, ...rowsPerPageOptions.filter((n) => n >= 25 && n <= 100)]);
/** Item menu kebab per baris. */
const rowMenuItems = computed(() => {
  const r = menuRow.value;
  if (!r) return [];
  const items = [];
  if (props.child) {
    items.push({ label: props.child.title || 'Data terkait', icon: 'pi pi-list', command: () => openChild(r) });
  }
  if (canUpdate.value) {
    items.push({ label: 'Ubah', icon: 'pi pi-pencil', command: () => openEdit(r) });
  }
  if (canDelete.value) {
    items.push({
      label: 'Hapus',
      icon: 'pi pi-trash',
      class: 'pl-menu-danger',
      command: () => handleDelete(r),
    });
  }
  return items;
});

/** Nomor urut baris lintas halaman. */
function rowNo(index) {
  return first.value + index + 1;
}

/** Nilai default satu field form. */
function defaultFieldValue(field) {
  if (field.type === 'toggle') return Boolean(field.default ?? false);
  if (field.type === 'number') return field.default ?? null;
  if (field.type === 'multiselect' || field.type === 'repeater') return field.default ?? [];
  return field.default ?? (field.type === 'select' ? null : '');
}

/** Baris kosong untuk field repeater. */
function emptyRepeaterItem(field) {
  const o = {};
  for (const item of field.itemFields || []) {
    o[item.key] = defaultFieldValue(item);
  }
  return o;
}

/** Objek form kosong dari definisi fields. */
function emptyForm() {
  const o = {};
  for (const field of props.fields) {
    if (field.type === 'repeater' && field.startOne) {
      o[field.key] = [emptyRepeaterItem(field)];
    } else {
      o[field.key] = defaultFieldValue(field);
    }
  }
  // Prefill dari filter toolbar bila nama key sama (mis. instansi_level_id).
  for (const filter of props.toolbarFilters || []) {
    if (!Object.prototype.hasOwnProperty.call(o, filter.key)) continue;
    const v = toolbarFilterValues.value[filter.key];
    if (v !== null && v !== undefined && v !== '') {
      o[filter.key] = v;
    }
  }
  return o;
}

/** Setelah ganti select form: kosongkan + muat ulang field yang bergantung. */
async function onSelectFieldChange(field) {
  let needReload = false;
  for (const f of props.fields) {
    if (!f.loadFormParams) continue;
    if (Object.values(f.loadFormParams).includes(field.key)) {
      form.value[f.key] = f.type === 'multiselect' ? [] : null;
      needReload = true;
    }
  }
  if (!needReload) return;
  try {
    await loadSelectOptions();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Tambah baris repeater. */
function addRepeaterRow(field) {
  const list = Array.isArray(form.value[field.key]) ? [...form.value[field.key]] : [];
  list.push(emptyRepeaterItem(field));
  form.value[field.key] = list;
}

/** Hapus baris repeater. */
function removeRepeaterRow(field, index) {
  const list = Array.isArray(form.value[field.key]) ? [...form.value[field.key]] : [];
  list.splice(index, 1);
  form.value[field.key] = list;
}

/** Pastikan nilai repeater berupa array objek. */
function normalizeRepeaterValues(draft) {
  for (const field of props.fields) {
    if (field.type !== 'repeater') continue;
    let value = draft[field.key];
    if (typeof value === 'string') {
      try {
        value = JSON.parse(value);
      } catch {
        value = [];
      }
    }
    draft[field.key] = Array.isArray(value) ? value : [];
  }
}

/** Field yang memuat opsi dari API (select / item repeater). */
function loadableOptionFields() {
  const list = [];
  for (const field of props.fields) {
    if ((field.type === 'select' || field.type === 'multiselect') && field.loadOption) {
      list.push(field);
    }
    if (field.type === 'repeater') {
      for (const item of field.itemFields || []) {
        if (item.loadOption) list.push(item);
      }
    }
  }
  return list;
}

/** Muat opsi Select / AutoComplete via action di modul yang sama. */
async function loadSelectOptions() {
  const next = {};
  for (const field of loadableOptionFields()) {
    const extra = { ...(field.loadExtra || {}) };
    if (field.loadFormParams) {
      for (const [param, formKey] of Object.entries(field.loadFormParams)) {
        extra[param] = form.value[formKey];
      }
    }
    if (field.passPkAs) {
      extra[field.passPkAs] = form.value[props.pk] ?? null;
    }
    const res = await module(
      props.moduleId,
      field.loadOption,
      field.loadAction || 'list',
      apiPayload({
        page: 1,
        limit: field.loadLimit || 200,
        ...extra,
      }),
    );
    let opts = unwrapList(res.result);
    if (field.excludeSelf) {
      const currentId = form.value[props.pk];
      if (currentId) {
        const valueKey = field.optionValue || props.pk;
        opts = opts.filter((r) => r[valueKey] !== currentId);
      }
    }
    if (field.forDefaultProfil) {
      const current = form.value[field.key];
      const valueKey = field.optionValue || 'value';
      opts = opts.filter(
        (r) =>
          profilBolehDitawarkanSebagaiDefault(String(r.evaluasi_metode_status ?? '')) ||
          r[valueKey] === current,
      );
    }
    next[field.key] =
      field.type === 'autocomplete'
        ? opts.map((row) => (typeof row === 'string' ? row : String(row[field.optionValue || field.key] ?? row.jenis_dokumen_flag ?? '')))
        : opts;
  }
  selectOptions.value = next;
}

/** Saring saran AutoComplete; nilai ketikan ikut ditawarkan bila belum ada. */
function onRepeaterComplete(field, itemField, idx, event) {
  const source = (selectOptions.value[itemField.key] || itemField.options || []).map((s) => String(s));
  const query = itemField.slug
    ? sanitizeSlug(event.query ?? '')
    : String(event.query ?? '').trim();
  const q = query.toLowerCase();
  let filtered = q === '' ? [...source] : source.filter((s) => s.toLowerCase().includes(q));
  if (query !== '' && !filtered.some((s) => s.toLowerCase() === q)) {
    filtered = [query, ...filtered];
  }
  repeaterSuggestions.value = {
    ...repeaterSuggestions.value,
    [`${field.key}-${idx}-${itemField.key}`]: filtered,
  };
}

/** Normalisasi slug: huruf kecil, spasi → -, hanya a-z 0-9 dan minus. */
function sanitizeSlug(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/_/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-');
}

/** Saat ketik/pilih Autocomplete slug, paksa format. */
function onRepeaterSlugUpdate(field, itemField, idx, value) {
  const next = sanitizeSlug(value);
  const list = Array.isArray(form.value[field.key]) ? [...form.value[field.key]] : [];
  const row = { ...(list[idx] || emptyRepeaterItem(field)), [itemField.key]: next };
  list[idx] = row;
  form.value[field.key] = list;
}

/** Ambil nilai opsi select (objek atau primitif). */
function optionValuesOf(list, valueKey) {
  return (list || []).map((o) => (typeof o === 'object' && o !== null ? o[valueKey] : o));
}

/** Pastikan filter toolbar punya nilai awal dari opsi yang tersedia. */
function ensureToolbarFilterValue(filter, list) {
  const valueKey = filter.optionValue || 'value';
  const values = optionValuesOf(list, valueKey);
  const cur = toolbarFilterValues.value[filter.key];
  if ((cur === null || cur === undefined || cur === '' || !values.includes(cur)) && values.length > 0) {
    toolbarFilterValues.value[filter.key] = values[0];
  }
}

/** Muat opsi filter toolbar (data_list, picklist action, atau options statis). */
async function loadToolbarFilterOptions() {
  const next = { ...toolbarSelectOptions.value };
  let needDataList = false;
  for (const filter of props.toolbarFilters || []) {
    if (filter.type === 'select' && filter.loadFrom === 'data_list') {
      needDataList = true;
      break;
    }
  }
  /** Payload ringkas data_list bila filter butuh opsi dari situ. */
  let dataPayload = null;
  if (needDataList) {
    const res = await module(props.moduleId, 'data', 'list', apiPayload({}));
    dataPayload = res.result ?? {};
  }
  for (const filter of props.toolbarFilters || []) {
    if (filter.type !== 'select') continue;
    if (filter.loadFrom === 'data_list') {
      const key = filter.optionsKey || filter.key;
      const raw = dataPayload?.[key];
      const list = Array.isArray(raw) ? raw : [];
      next[filter.key] = list.map((v) =>
        typeof v === 'object' && v !== null
          ? v
          : { label: String(v), value: v },
      );
      ensureToolbarFilterValue(filter, next[filter.key]);
    } else if (filter.loadOption) {
      const res = await module(
        props.moduleId,
        filter.loadOption,
        filter.loadAction || 'list',
        apiPayload({
          page: 1,
          limit: filter.loadLimit || 200,
          ...(filter.loadExtra || {}),
        }),
      );
      next[filter.key] = unwrapList(res.result);
      ensureToolbarFilterValue(filter, next[filter.key]);
    } else if (filter.options) {
      next[filter.key] = filter.options;
      ensureToolbarFilterValue(filter, next[filter.key]);
    }
  }
  toolbarSelectOptions.value = next;
}

/** Muat daftar utama dengan paginasi server. */
async function loadList() {
  loading.value = true;
  pageError.value = '';
  try {
    const page = Math.floor(first.value / limit.value) + 1;
    const extra = {};
    for (const filter of props.toolbarFilters || []) {
      const v = toolbarFilterValues.value[filter.key];
      if (v !== null && v !== undefined && v !== '') {
        extra[filter.key] = v;
      }
    }
    const res = await module(
      props.moduleId,
      props.option,
      'list',
      apiPayload({
        page,
        limit: limit.value,
        keyword: appliedKeyword.value,
        ...extra,
      }),
    );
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

/** Muat ulang opsi filter lalu daftar. */
async function reloadAll() {
  try {
    await loadToolbarFilterOptions();
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  }
  await loadList();
}

/** Terapkan filter toolbar dan muat ulang dari halaman 1. */
function onToolbarFilterChange() {
  first.value = 0;
  void loadList();
}

/** Terapkan keyword pencarian dan muat ulang. */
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

/** Buka form tambah. */
async function openCreate() {
  formMode.value = 'create';
  form.value = emptyForm();
  try {
    await loadSelectOptions();
  } catch (e) {
    toast.error(formatUserFacingError(e));
    return;
  }
  showForm.value = true;
}

/** Buka form ubah baris. */
async function openEdit(row) {
  formMode.value = 'edit';
  const draft = { ...emptyForm(), ...row };
  normalizeRepeaterValues(draft);
  form.value = draft;
  try {
    await loadSelectOptions();
  } catch (e) {
    toast.error(formatUserFacingError(e));
    return;
  }
  showForm.value = true;
}

/** Simpan create/update baris utama. */
async function saveForm() {
  saving.value = true;
  try {
    const action = formMode.value === 'edit' ? 'update' : 'insert';
    await module(props.moduleId, props.option, action, apiPayload({ ...form.value }));
    toast.success(formMode.value === 'edit' ? 'Data diperbarui.' : 'Data disimpan.');
    showForm.value = false;
    emit('changed');
    await reloadAll();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Konfirmasi dan hapus baris utama. */
async function handleDelete(row) {
  const ok = await confirmDelete('Hapus data?', 'Data yang dihapus tidak dapat dikembalikan.');
  if (!ok) return;
  try {
    await module(
      props.moduleId,
      props.option,
      'delete',
      apiPayload({ [props.pk]: row[props.pk] }),
    );
    toast.success('Data dihapus.');
    emit('changed');
    await reloadAll();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Teks sel tabel (boolean → Ya/Tidak). */
function cellText(row, col) {
  const v = row[col.field];
  if (col.boolean) return v ? 'Ya' : 'Tidak';
  if (v === null || v === undefined || v === '') return '—';
  return String(v);
}

/** Buka dialog CRUD anak untuk baris induk. */
function openChild(row) {
  childParent.value = row;
  showChild.value = true;
}

/** Notifikasi perubahan dari pane anak — muat ulang induk agar ringkasan flag ikut. */
function onChildChanged() {
  emit('changed');
  void loadList();
}

onMounted(async () => {
  if (props.requireWorkContext) {
    const ok = await loadJabatanOptions();
    if (!ok && workContextError.value) {
      pageError.value = workContextError.value;
      return;
    }
  }
  await reloadAll();
});

defineExpose({ reload: reloadAll, withWorkContext: apiPayload });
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
            v-if="canInsert"
            :label="addLabel"
            icon="pi pi-plus"
            size="small"
            class="pl-add"
            :disabled="addDisabled"
            @click="openCreate"
          />
        </div>
      </header>

      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
      <AppPageAlert v-else-if="requireWorkContext && workContextError">{{ workContextError }}</AppPageAlert>

      <section class="pl-filters">
        <div v-if="requireWorkContext && needsJabatanPicker" class="pl-filter pl-filter--jabatan">
          <label for="emp-filter-jabatan">Jabatan aktif</label>
          <Select
            id="emp-filter-jabatan"
            v-model="jabatanFilter"
            :options="jabatanSelect"
            option-label="label"
            option-value="value"
            placeholder="Pilih jabatan…"
            size="small"
            class="w-full"
          />
        </div>
        <div v-for="filter in toolbarFilters" :key="filter.key" class="pl-filter">
          <label :for="`emp-filter-${filter.key}`">{{ filter.label }}</label>
          <Select
            v-if="filter.type === 'select'"
            :id="`emp-filter-${filter.key}`"
            v-model="toolbarFilterValues[filter.key]"
            :options="toolbarSelectOptions[filter.key] || filter.options || []"
            :option-label="filter.optionLabel || 'label'"
            :option-value="filter.optionValue || 'value'"
            :placeholder="filter.placeholder || 'Semua …'"
            :show-clear="filter.clearable !== false"
            size="small"
            class="w-full"
            @update:model-value="onToolbarFilterChange"
          />
          <InputNumber
            v-else
            :id="`emp-filter-${filter.key}`"
            v-model="toolbarFilterValues[filter.key]"
            :min="filter.min"
            :max="filter.max"
            :placeholder="filter.placeholder"
            size="small"
            class="w-full"
            :use-grouping="false"
            @update:model-value="onToolbarFilterChange"
          />
        </div>
        <div class="pl-search">
          <i class="pi pi-search" aria-hidden="true"></i>
          <input
            v-model="keyword"
            type="text"
            :placeholder="searchPlaceholder"
            :aria-label="searchPlaceholder"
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

      <section class="pl-table-card">
        <div class="pl-table-scroll">
          <DataTable
            :value="rows"
            :loading="loading"
            :data-key="pk"
            lazy
            class="pl-table"
          >
            <template #empty>
              <div class="pl-empty">
                <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
                <p>Belum ada {{ recordLabel }} untuk filter ini.</p>
              </div>
            </template>
            <Column header="No" style="width: 3.25rem" header-class="text-center" body-class="text-center">
              <template #body="{ index }">
                <span class="pl-row-no">{{ rowNo(index) }}</span>
              </template>
            </Column>
            <Column
              v-for="col in columns"
              :key="col.field"
              :field="col.field"
              :header="col.header"
              :style="col.style || 'min-width: 8rem'"
            >
              <template #body="{ data }">
                <span
                  v-if="col.boolean"
                  class="pl-bool"
                  :class="data[col.field] ? 'pl-bool--yes' : 'pl-bool--no'"
                >
                  {{ cellText(data, col) }}
                </span>
                <button
                  v-else-if="col.field === primaryField && canUpdate"
                  type="button"
                  class="pl-link"
                  @click="openEdit(data)"
                >
                  <AppHighlightText :text="cellText(data, col)" :keyword="appliedKeyword" />
                </button>
                <AppHighlightText
                  v-else-if="col.highlight"
                  :text="cellText(data, col)"
                  :keyword="appliedKeyword"
                />
                <span v-else>{{ cellText(data, col) }}</span>
              </template>
            </Column>
            <Column v-if="showRowActions" header="Aksi" style="width: 9rem">
              <template #body="{ data }">
                <div class="pl-actions">
                  <button
                    v-if="child"
                    type="button"
                    class="pl-icon-btn"
                    :aria-label="child.title"
                    @click="openChild(data)"
                  >
                    <i class="pi pi-list" aria-hidden="true"></i>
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
            <span>{{ rangeText }} dari <strong>{{ total }}</strong> {{ recordLabel }}</span>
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
    </div>

    <AppModalDialog
      v-model:visible="showForm"
      variant="primary"
      :icon="formMode === 'edit' ? 'pi pi-pencil' : 'pi pi-plus'"
      :title="formMode === 'edit' ? `Ubah ${title}` : `Tambah ${title}`"
      size="form"
      maximizable
    >
      <div class="fw-dialog-host">
        <div class="emp-form-grid" :class="{ 'emp-form-grid--inline': formInline }">
          <div
            v-for="field in fields"
            :key="field.key"
            class="emp-field"
            :class="{ 'emp-field--full': field.full || formInline, 'emp-field--inline': formInline }"
          >
            <label :for="`emp-${option}-${field.key}`">
              {{ field.label }}
              <span v-if="field.required" class="emp-req">*</span>
            </label>
            <InputText
              v-if="field.type === 'text' || field.type === 'string' || !field.type"
              :id="`emp-${option}-${field.key}`"
              v-model="form[field.key]"
              fluid
            />
            <Textarea
              v-else-if="field.type === 'textarea'"
              :id="`emp-${option}-${field.key}`"
              v-model="form[field.key]"
              rows="3"
              fluid
            />
            <InputNumber
              v-else-if="field.type === 'number'"
              :id="`emp-${option}-${field.key}`"
              v-model="form[field.key]"
              fluid
              :min="field.min"
              :max="field.max"
              :min-fraction-digits="field.fraction || 0"
              :max-fraction-digits="field.fraction || 0"
              :use-grouping="field.useGrouping === true"
            />
            <Select
              v-else-if="field.type === 'select'"
              :id="`emp-${option}-${field.key}`"
              v-model="form[field.key]"
              :options="field.options || selectOptions[field.key] || []"
              :option-label="field.optionLabel || 'label'"
              :option-value="field.optionValue || 'value'"
              :placeholder="field.placeholder || 'Pilih'"
              :filter="Boolean(field.filter)"
              :filter-placeholder="field.filterPlaceholder || 'Cari…'"
              :show-clear="field.clearable !== false"
              :disabled="Boolean(field.disabled)"
              fluid
              @update:model-value="onSelectFieldChange(field)"
            />
            <MultiSelect
              v-else-if="field.type === 'multiselect'"
              :id="`emp-${option}-${field.key}`"
              v-model="form[field.key]"
              :options="field.options || selectOptions[field.key] || []"
              :option-label="field.optionLabel || 'label'"
              :option-value="field.optionValue || 'value'"
              :placeholder="field.placeholder || 'Pilih'"
              display="chip"
              filter
              fluid
            />
            <ToggleSwitch
              v-else-if="field.type === 'toggle'"
              :input-id="`emp-${option}-${field.key}`"
              v-model="form[field.key]"
            />
            <div v-else-if="field.type === 'repeater'" class="emp-repeater">
              <div
                v-for="(item, idx) in form[field.key] || []"
                :key="`${field.key}-${idx}`"
                class="emp-repeater-row"
              >
                <template v-for="itemField in field.itemFields" :key="itemField.key">
                  <AutoComplete
                    v-if="itemField.type === 'autocomplete'"
                    :input-id="`emp-${option}-${field.key}-${idx}-${itemField.key}`"
                    :model-value="item[itemField.key]"
                    :suggestions="repeaterSuggestions[`${field.key}-${idx}-${itemField.key}`] || []"
                    dropdown
                    fluid
                    :placeholder="itemField.placeholder || itemField.label"
                    empty-search-message="Tidak ada yang cocok — nilai ketikan tetap dipakai"
                    @complete="onRepeaterComplete(field, itemField, idx, $event)"
                    @update:model-value="
                      itemField.slug
                        ? onRepeaterSlugUpdate(field, itemField, idx, $event)
                        : (item[itemField.key] = $event)
                    "
                  />
                  <InputText
                    v-else-if="itemField.type === 'text' || itemField.type === 'string' || !itemField.type"
                    :id="`emp-${option}-${field.key}-${idx}-${itemField.key}`"
                    v-model="item[itemField.key]"
                    :placeholder="itemField.label"
                    fluid
                  />
                  <div v-else-if="itemField.type === 'toggle'" class="emp-repeater-toggle">
                    <ToggleSwitch
                      :input-id="`emp-${option}-${field.key}-${idx}-${itemField.key}`"
                      v-model="item[itemField.key]"
                    />
                    <label :for="`emp-${option}-${field.key}-${idx}-${itemField.key}`">
                      {{ itemField.label }}
                    </label>
                  </div>
                </template>
                <Button
                  icon="pi pi-trash"
                  text
                  rounded
                  size="small"
                  severity="danger"
                  aria-label="Hapus baris"
                  @click="removeRepeaterRow(field, idx)"
                />
              </div>
              <div class="emp-repeater-actions">
                <Button
                  :label="field.addLabel || 'Tambah baris'"
                  icon="pi pi-plus"
                  size="small"
                  severity="secondary"
                  outlined
                  @click="addRepeaterRow(field)"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" @click="showForm = false" />
        <Button label="Simpan" icon="pi pi-check" size="small" :loading="saving" @click="saveForm" />
      </template>
    </AppModalDialog>

    <EprocMasterChildPane
      v-if="child && childParent"
      v-model:visible="showChild"
      :module-id="moduleId"
      :child="child"
      :parent-pk="pk"
      :parent-row="childParent"
      @changed="onChildChanged"
    />
  </div>
</template>

<style scoped>
.emp-form-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
  gap: 0.85rem 1rem;
}

.emp-form-grid--inline {
  grid-template-columns: 1fr;
  gap: 0.75rem;
}

.emp-field {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.emp-field--full {
  grid-column: 1 / -1;
}

.emp-field--inline {
  flex-direction: row;
  align-items: flex-start;
  gap: 0.75rem 1rem;
}

.emp-field--inline > label {
  flex: 0 0 7.5rem;
  padding-top: 0.55rem;
  line-height: 1.2;
}

.emp-field--inline > :not(label) {
  flex: 1 1 auto;
  min-width: 0;
  width: 100%;
}

.emp-field label {
  font-weight: 600;
  font-size: 0.8rem;
}

.emp-req {
  color: var(--p-red-500, #ef4444);
}

.emp-repeater {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.emp-repeater-actions {
  display: flex;
  justify-content: flex-end;
}

.emp-repeater-row {
  display: grid;
  grid-template-columns: minmax(10rem, 1fr) auto auto;
  gap: 0.55rem;
  align-items: center;
}

.emp-repeater-row :deep(.p-autocomplete) {
  width: 100%;
}

.emp-repeater-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  white-space: nowrap;
}

.emp-repeater-toggle label {
  font-weight: 500;
  font-size: 0.8rem;
}
</style>
