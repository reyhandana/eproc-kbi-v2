<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import DatePicker from 'primevue/datepicker';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import ContractDetailView from './components/ContractDetailView.vue';
import ContractListView from './components/ContractListView.vue';
import { DOCUMENT_TYPE_LABEL, PAYMENT_METHOD_LABEL, PROGRESS_METHOD_LABEL, TYPE_LABEL } from './components/contractStatus.js';
import './contract.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'contract';

/** Payload tab: contract_id + focus_at dari dashboard membuka detail. */
const props = defineProps({
  payload: { type: Object, default: null },
});

/** Dispatcher API + RBAC + konfirmasi + formatter. */
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError, formatRupiah } = useUtils();
const auth = useAuthStore();

// ============================================================
// HEADER MODUL
// ============================================================
/** Cari node modul di pohon boot. */
function findAuthModuleById(nodes, moduleId) {
  const id = String(moduleId ?? '').trim();
  if (!id || !Array.isArray(nodes)) return null;
  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue;
    if (String(node.module_id ?? '') === id) return node;
    const found = findAuthModuleById(node.children, moduleId);
    if (found) return found;
  }
  return null;
}

/** Baris fw_modules untuk layar ini. */
const fwModule = computed(() => findAuthModuleById(auth.modules, MODULE_ID));
/** Judul header = name modul. */
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Pelaksanaan Kontrak');
/** Subjudul = description. */
const moduleSubtitle = computed(() => String(fwModule.value?.description ?? '').trim());
/** Grup menu: segmen nama pada fw_modules.menu. */
const breadcrumbGroup = computed(() => {
  const head = String(fwModule.value?.menu ?? '').split('/')[0];
  const parts = head.split(';');
  return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});
/** Breadcrumb terakhir. */
const breadcrumbCurrent = computed(() => moduleTitle.value);

// ============================================================
// STATE
// ============================================================
/** Layar aktif: list | detail. */
const currentView = ref('list');
/** Detail kontrak aktif. */
const detail = ref(null);
/** Error muat halaman. */
const pageError = ref('');
/** Spinner muat detail. */
const bootLoading = ref(false);
/** Ref daftar agar bisa dimuat ulang. */
const listRef = ref(null);
/** Daftar perlu sinkron setelah mutasi. */
const listDirty = ref(false);
/** Aktor penyedia (sembunyikan filter vendor). */
const vendorScope = ref(false);
/** Sedang menyimpan / mengaktifkan. */
const saving = ref(false);
/** Dialog ubah meta. */
const showMeta = ref(false);
/** Dialog meta dokumen. */
const showDoc = ref(false);
/** Dialog ajukan addendum. */
const showAmd = ref(false);
/** Galat di dalam dialog. */
const metaError = ref('');
/** Galat simpan dokumen. */
const docError = ref('');
/** Galat simpan addendum. */
const amdError = ref('');
/** Pilihan unit untuk dialog. */
const unitOptions = ref([]);
/** Isian dialog meta. */
const form = reactive({
  contract_id: '',
  contract_title: '',
  contract_type: '',
  owner_unit_id: '',
  progress_method: '',
  payment_method: '',
  contract_mulai: null,
  contract_selesai: null,
  contract_garansi_mulai: null,
  contract_garansi_selesai: null,
  contract_mata_uang: '',
  contract_pajak_catatan: '',
  unit_nama: '',
});
/** Isian meta dokumen (tautan, jenis, versi). */
const docForm = reactive({
  contract_id: '',
  contract_document_id: '',
  contract_document_tipe: '',
  contract_document_nama: '',
  contract_document_url: '',
  contract_document_versi: null,
  contract_document_final: false,
});
/** Isian ajuan addendum. Delta 0 berarti hanya mengubah tanggal. */
const amdForm = reactive({
  alasan: '',
  efektif: null,
  delta: null,
  url: '',
  selesai: null,
});

/** Opsi jenis / metode (nilai kanonik). */
const typeOptions = Object.entries(TYPE_LABEL).map(([value, label]) => ({ value, label }));
const progressOptions = Object.entries(PROGRESS_METHOD_LABEL).map(([value, label]) => ({ value, label }));
const paymentOptions = Object.entries(PAYMENT_METHOD_LABEL).map(([value, label]) => ({ value, label }));
/** Pilihan jenis dokumen. */
const documentTypeOptions = Object.entries(DOCUMENT_TYPE_LABEL).map(([value, label]) => ({ value, label }));

/** Unit dialog: daftar master plus unit yang sedang terpasang. */
const unitSelect = computed(() => {
  const opts = unitOptions.value.slice();
  if (form.owner_unit_id && !opts.some((opt) => opt.value === form.owner_unit_id)) {
    opts.unshift({ label: form.unit_nama || 'Unit saat ini', value: form.owner_unit_id });
  }
  return opts;
});

// ============================================================
// HELPERS
// ============================================================
/** Payload list/picklist: array langsung atau bungkus lama. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Tanggal tersimpan menjadi Date lokal (tanpa geser zona). */
function parseIsoDate(value) {
  const text = String(value ?? '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const [year, month, day] = text.split('-').map(Number);
  return new Date(year, month - 1, day);
}

/** Rupiah ringkas untuk pratinjau dialog. */
function moneyText(value) {
  return value == null || value === '' || Number.isNaN(Number(value)) ? '—' : formatRupiah(Number(value));
}

/** Date picker menjadi YYYY-MM-DD. */
function toIsoDate(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Isi dialog dari baris daftar atau detail. */
function fillForm(row) {
  form.contract_id = String(row?.contract_id ?? '');
  form.contract_title = row?.contract_title ?? '';
  form.contract_type = row?.contract_type ?? '';
  form.owner_unit_id = row?.owner_unit_id ?? '';
  form.progress_method = row?.progress_method ?? '';
  form.payment_method = row?.payment_method ?? '';
  form.contract_mulai = parseIsoDate(row?.contract_mulai);
  form.contract_selesai = parseIsoDate(row?.contract_selesai);
  form.contract_garansi_mulai = parseIsoDate(row?.contract_garansi_mulai);
  form.contract_garansi_selesai = parseIsoDate(row?.contract_garansi_selesai);
  form.contract_mata_uang = row?.contract_mata_uang ?? '';
  form.contract_pajak_catatan = row?.contract_pajak_catatan ?? '';
  form.unit_nama = row?.unit_nama ?? '';
}

// ============================================================
// MUAT DATA
// ============================================================
/** Lingkup vendor + pilihan unit untuk dialog. */
async function loadBoot() {
  try {
    const boot = await module(MODULE_ID, 'data', 'list', {});
    vendorScope.value = Boolean(boot.result?.vendor_scope);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  }
  if (!can('contract_unit_picklist')) return;
  try {
    const res = await module(MODULE_ID, 'contract', 'unit_picklist', {});
    unitOptions.value = unwrapList(res.result).map((row) => ({
      label: row.organisasi_nama,
      value: row.organisasi_id,
    }));
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Muat detail satu kontrak, plus daftar addendum bila diizinkan. */
async function loadDetail(id) {
  const res = await module(MODULE_ID, 'contract', 'get', { contract_id: id });
  const row = res?.result ?? null;
  if (row && can('amendment_list')) {
    try {
      const listed = await module(MODULE_ID, 'amendment', 'list', { contract_id: id });
      row.addendum = unwrapList(listed.result);
    } catch {
      row.addendum = [];
    }
  }
  detail.value = row;
}

/** Kembali ke daftar; muat ulang bila ada perubahan. */
async function goList(opts = {}) {
  currentView.value = 'list';
  detail.value = null;
  pageError.value = '';
  if (opts.refresh || listDirty.value) {
    listDirty.value = false;
    await listRef.value?.reload?.();
  }
}

/** Buka detail. */
async function goDetail(row) {
  bootLoading.value = true;
  pageError.value = '';
  try {
    await loadDetail(row.contract_id);
    currentView.value = 'detail';
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    bootLoading.value = false;
  }
}

/** Buka dialog ubah meta. */
function openMeta(row) {
  fillForm(row);
  metaError.value = '';
  showMeta.value = true;
}

/** Simpan meta lalu segarkan detail/daftar. */
async function saveMeta() {
  saving.value = true;
  metaError.value = '';
  try {
    const res = await module(MODULE_ID, 'contract', 'update_meta', {
      contract_id: form.contract_id,
      contract_title: form.contract_title || null,
      contract_type: form.contract_type || null,
      owner_unit_id: form.owner_unit_id || null,
      progress_method: form.progress_method || null,
      payment_method: form.payment_method || null,
      contract_mulai: toIsoDate(form.contract_mulai),
      contract_selesai: toIsoDate(form.contract_selesai),
      contract_garansi_mulai: toIsoDate(form.contract_garansi_mulai),
      contract_garansi_selesai: toIsoDate(form.contract_garansi_selesai),
      contract_mata_uang: form.contract_mata_uang || null,
      contract_pajak_catatan: form.contract_pajak_catatan || null,
    });
    toast.success(res.message || 'Data kontrak disimpan.');
    showMeta.value = false;
    listDirty.value = true;
    if (currentView.value === 'detail') await loadDetail(form.contract_id);
    else await goList({ refresh: true });
  } catch (e) {
    metaError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Pratinjau nilai berjalan bila addendum ini disetujui. */
const previewNilai = computed(() => {
  const base = Number(detail.value?.current_value ?? detail.value?.contract_nilai ?? 0);
  const delta = Number(amdForm.delta ?? 0);
  if (!Number.isFinite(base) || !Number.isFinite(delta)) return null;
  return base + delta;
});

/** Buka dialog ajuan addendum. */
function openAmendment() {
  amdForm.alasan = '';
  amdForm.efektif = null;
  amdForm.delta = null;
  amdForm.url = '';
  amdForm.selesai = null;
  amdError.value = '';
  showAmd.value = true;
}

/** Ajukan addendum lalu muat ulang detail. Nilai berjalan belum berubah. */
async function saveAmendment() {
  if (!detail.value?.contract_id) return;
  if (!String(amdForm.alasan ?? '').trim() || !amdForm.efektif || amdForm.delta == null) {
    amdError.value = 'Alasan, tanggal efektif, dan perubahan nilai wajib diisi. Isi 0 bila hanya mengubah tanggal.';
    return;
  }
  saving.value = true;
  amdError.value = '';
  try {
    const res = await module(MODULE_ID, 'amendment', 'submit', {
      contract_id: detail.value.contract_id,
      reason: String(amdForm.alasan).trim(),
      effective_date: toIsoDate(amdForm.efektif),
      value_delta: amdForm.delta,
      document_url: String(amdForm.url ?? '').trim() || null,
      end_date: toIsoDate(amdForm.selesai),
    });
    toast.success(res.message || 'Addendum diajukan.');
    showAmd.value = false;
    listDirty.value = true;
    await loadDetail(detail.value.contract_id);
  } catch (e) {
    amdError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Setujui atau tolak addendum yang menunggu. */
async function decideAmendment(item, keputusan) {
  if (!detail.value?.contract_id || !item?.contract_amendment_id) return;
  /** Setujui mengubah nilai berjalan; tolak hanya menutup ajuan. */
  const setuju = keputusan === 'approve';
  const ok = await confirm(
    setuju ? 'Setujui addendum?' : 'Tolak addendum?',
    setuju
      ? 'Nilai berjalan akan berubah. Nilai awal serta riwayat pembayaran dan progres tetap tersimpan.'
      : 'Addendum ini tidak mengubah nilai kontrak.',
    setuju ? 'Ya, setujui' : 'Ya, tolak',
  );
  if (!ok) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'amendment', 'approve', {
      contract_id: detail.value.contract_id,
      contract_amendment_id: item.contract_amendment_id,
      keputusan,
    });
    toast.success(res.message || (setuju ? 'Addendum disetujui.' : 'Addendum ditolak.'));
    listDirty.value = true;
    await loadDetail(detail.value.contract_id);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Buka dialog dokumen baru. */
function openDocument() {
  docForm.contract_id = String(detail.value?.contract_id ?? '');
  docForm.contract_document_id = '';
  docForm.contract_document_tipe = '';
  docForm.contract_document_nama = '';
  docForm.contract_document_url = '';
  docForm.contract_document_versi = null;
  docForm.contract_document_final = false;
  docError.value = '';
  showDoc.value = true;
}

/** Buka dialog ubah dokumen yang belum final. */
function openDocumentEdit(doc) {
  docForm.contract_id = String(detail.value?.contract_id ?? '');
  docForm.contract_document_id = String(doc?.contract_document_id ?? '');
  docForm.contract_document_tipe = doc?.contract_document_tipe ?? '';
  docForm.contract_document_nama = doc?.contract_document_nama ?? '';
  docForm.contract_document_url = doc?.contract_document_url ?? '';
  docForm.contract_document_versi = doc?.contract_document_versi == null ? null : Number(doc.contract_document_versi);
  docForm.contract_document_final = Boolean(doc?.contract_document_final);
  docError.value = '';
  showDoc.value = true;
}

/** Simpan meta dokumen lalu muat ulang detail. */
async function saveDocument() {
  if (!docForm.contract_document_tipe || !String(docForm.contract_document_url ?? '').trim()) {
    docError.value = 'Jenis dan tautan dokumen wajib diisi.';
    return;
  }
  saving.value = true;
  docError.value = '';
  try {
    const res = await module(MODULE_ID, 'document', 'upsert', {
      contract_id: docForm.contract_id,
      contract_document_id: docForm.contract_document_id || undefined,
      contract_document_tipe: docForm.contract_document_tipe,
      contract_document_nama: docForm.contract_document_nama || null,
      contract_document_url: String(docForm.contract_document_url).trim(),
      contract_document_versi: docForm.contract_document_versi,
      contract_document_final: vendorScope.value ? false : docForm.contract_document_final,
    });
    toast.success(res.message || 'Dokumen berhasil disimpan.');
    showDoc.value = false;
    await loadDetail(docForm.contract_id);
  } catch (e) {
    docError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Aktifkan kontrak setelah konfirmasi. */
async function handleActivate(row) {
  const nama = row?.contract_title || row?.contract_nomor || 'kontrak ini';
  const ok = await confirm('Aktifkan kontrak?', `"${nama}" akan berstatus aktif.`, 'Ya, aktifkan');
  if (!ok) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'contract', 'activate', { contract_id: row.contract_id });
    toast.success(res.message || 'Kontrak diaktifkan.');
    listDirty.value = true;
    if (currentView.value === 'detail') await loadDetail(row.contract_id);
    else await goList({ refresh: true });
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

// ============================================================
// LIFECYCLE
// ============================================================
/** Deep-link dashboard memakai focus_at agar kontrak yang sama bisa dibuka ulang. */
watch(
  () => props.payload?.focus_at,
  () => {
    const id = String(props.payload?.contract_id ?? '').trim();
    if (id) void goDetail({ contract_id: id });
  },
  { immediate: true },
);

onMounted(() => {
  void loadBoot();
});
</script>

<template>
  <div class="module-contract">
    <AppPageAlert v-if="pageError" class="mb-2">{{ pageError }}</AppPageAlert>
    <div v-if="bootLoading" class="ct-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>

    <ContractListView
      v-show="currentView === 'list'"
      ref="listRef"
      :module-id="MODULE_ID"
      :module-title="moduleTitle"
      :module-subtitle="moduleSubtitle"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      :vendor-scope="vendorScope"
      @view="goDetail"
      @edit="openMeta"
      @activate="handleActivate"
      @error="pageError = $event"
    />

    <ContractDetailView
      v-if="currentView === 'detail' && detail"
      :module-id="MODULE_ID"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      :row="detail"
      :busy="saving"
      @back="goList()"
      @edit="openMeta(detail)"
      @activate="handleActivate(detail)"
      @add-document="openDocument"
      @edit-document="openDocumentEdit"
      @add-amendment="openAmendment"
      @decide-amendment="decideAmendment"
    />

    <AppModalDialog
      v-model:visible="showMeta"
      variant="primary"
      icon="pi pi-pencil"
      title="Ubah data kontrak"
      subtitle="Judul, jenis, unit, metode, dan periode"
      dialog-class="ct-dialog"
      width="min(52rem, 96vw)"
    >
      <Message v-if="metaError" severity="error" :closable="false" class="mb-3">{{ metaError }}</Message>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div class="md:col-span-2">
          <label class="ct-label" for="ct-title">Judul</label>
          <InputText id="ct-title" v-model="form.contract_title" class="w-full" size="small" maxlength="255" />
        </div>
        <div>
          <label class="ct-label" for="ct-type">Jenis</label>
          <Select id="ct-type" v-model="form.contract_type" :options="typeOptions" option-label="label" option-value="value" show-clear placeholder="Pilih jenis" size="small" class="w-full" />
        </div>
        <div>
          <label class="ct-label" for="ct-unit">Unit</label>
          <Select id="ct-unit" v-model="form.owner_unit_id" :options="unitSelect" option-label="label" option-value="value" filter show-clear placeholder="Pilih unit" size="small" class="w-full" />
        </div>
        <div>
          <label class="ct-label" for="ct-progress">Metode progres</label>
          <Select id="ct-progress" v-model="form.progress_method" :options="progressOptions" option-label="label" option-value="value" show-clear placeholder="Pilih metode" size="small" class="w-full" />
        </div>
        <div>
          <label class="ct-label" for="ct-pay">Metode pembayaran</label>
          <Select id="ct-pay" v-model="form.payment_method" :options="paymentOptions" option-label="label" option-value="value" show-clear placeholder="Pilih metode" size="small" class="w-full" />
        </div>
        <div>
          <label class="ct-label" for="ct-mulai">Tanggal mulai</label>
          <DatePicker id="ct-mulai" v-model="form.contract_mulai" date-format="dd MM yy" show-icon size="small" class="w-full" />
        </div>
        <div>
          <label class="ct-label" for="ct-selesai">Tanggal selesai</label>
          <DatePicker id="ct-selesai" v-model="form.contract_selesai" date-format="dd MM yy" show-icon size="small" class="w-full" />
        </div>
        <div>
          <label class="ct-label" for="ct-g1">Garansi mulai</label>
          <DatePicker id="ct-g1" v-model="form.contract_garansi_mulai" date-format="dd MM yy" show-icon size="small" class="w-full" />
        </div>
        <div>
          <label class="ct-label" for="ct-g2">Garansi selesai</label>
          <DatePicker id="ct-g2" v-model="form.contract_garansi_selesai" date-format="dd MM yy" show-icon size="small" class="w-full" />
        </div>
        <div>
          <label class="ct-label" for="ct-ccy">Mata uang</label>
          <InputText id="ct-ccy" v-model="form.contract_mata_uang" class="w-full" size="small" maxlength="3" />
        </div>
        <div class="md:col-span-2">
          <label class="ct-label" for="ct-pajak">Catatan pajak</label>
          <Textarea id="ct-pajak" v-model="form.contract_pajak_catatan" rows="3" class="w-full" auto-resize />
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showMeta = false" />
        <Button label="Simpan" icon="pi pi-check" :loading="saving" @click="saveMeta" />
      </template>
    </AppModalDialog>

    <AppModalDialog
      v-model:visible="showDoc"
      variant="primary"
      icon="pi pi-paperclip"
      :title="docForm.contract_document_id ? 'Ubah dokumen' : 'Tambah dokumen'"
      subtitle="Tautan berkas, jenis, dan nomor versi"
      dialog-class="ct-dialog"
      width="min(36rem, 96vw)"
    >
      <Message v-if="docError" severity="error" :closable="false" class="mb-3">{{ docError }}</Message>
      <div class="grid grid-cols-1 gap-3">
        <div>
          <label class="ct-label" for="ct-doc-tipe">Jenis <span class="ct-req">*</span></label>
          <Select
            id="ct-doc-tipe"
            v-model="docForm.contract_document_tipe"
            :options="documentTypeOptions"
            option-label="label"
            option-value="value"
            placeholder="Pilih jenis"
            size="small"
            class="w-full"
          />
        </div>
        <div>
          <label class="ct-label" for="ct-doc-nama">Nama</label>
          <InputText id="ct-doc-nama" v-model="docForm.contract_document_nama" class="w-full" size="small" maxlength="255" />
        </div>
        <div>
          <label class="ct-label" for="ct-doc-url">Tautan <span class="ct-req">*</span></label>
          <InputText id="ct-doc-url" v-model="docForm.contract_document_url" class="w-full" size="small" placeholder="https://" />
        </div>
        <div>
          <label class="ct-label" for="ct-doc-versi">Versi</label>
          <InputNumber
            id="ct-doc-versi"
            v-model="docForm.contract_document_versi"
            :min="1"
            :max="999"
            :use-grouping="false"
            placeholder="Otomatis"
            size="small"
            class="w-full"
          />
        </div>
        <div v-if="!vendorScope" class="flex items-center gap-2">
          <Checkbox v-model="docForm.contract_document_final" binary input-id="ct-doc-final" />
          <label for="ct-doc-final">Tandai sebagai dokumen final</label>
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showDoc = false" />
        <Button label="Simpan" icon="pi pi-check" :loading="saving" @click="saveDocument" />
      </template>
    </AppModalDialog>

    <AppModalDialog
      v-model:visible="showAmd"
      variant="primary"
      icon="pi pi-file-edit"
      title="Ajukan addendum"
      subtitle="Perubahan nilai atau tanggal. Persetujuan hanya menggeser nilai berjalan."
      dialog-class="ct-dialog"
      width="min(36rem, 96vw)"
    >
      <Message v-if="amdError" severity="error" :closable="false" class="mb-3">{{ amdError }}</Message>
      <Message severity="info" :closable="false" class="mb-3">
        Nilai awal tetap {{ moneyText(detail?.initial_value ?? detail?.contract_nilai) }}.
        Bila disetujui, nilai berjalan menjadi {{ moneyText(previewNilai) }}.
      </Message>
      <div class="grid grid-cols-1 gap-3">
        <div>
          <label class="ct-label" for="ct-amd-alasan">Alasan <span class="ct-req">*</span></label>
          <Textarea id="ct-amd-alasan" v-model="amdForm.alasan" rows="3" class="w-full" auto-resize maxlength="4000" />
        </div>
        <div>
          <label class="ct-label" for="ct-amd-efektif">Tanggal efektif <span class="ct-req">*</span></label>
          <DatePicker id="ct-amd-efektif" v-model="amdForm.efektif" date-format="dd MM yy" show-icon size="small" class="w-full" />
        </div>
        <div>
          <label class="ct-label" for="ct-amd-delta">Perubahan nilai (Rp) <span class="ct-req">*</span></label>
          <InputNumber
            id="ct-amd-delta"
            v-model="amdForm.delta"
            mode="decimal"
            locale="id-ID"
            :min-fraction-digits="0"
            :max-fraction-digits="2"
            size="small"
            class="w-full"
          />
        </div>
        <div>
          <label class="ct-label" for="ct-amd-url">Tautan dokumen</label>
          <InputText id="ct-amd-url" v-model="amdForm.url" class="w-full" size="small" placeholder="https://" />
        </div>
        <div>
          <label class="ct-label" for="ct-amd-selesai">Tanggal selesai baru</label>
          <DatePicker id="ct-amd-selesai" v-model="amdForm.selesai" date-format="dd MM yy" show-icon size="small" class="w-full" />
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showAmd = false" />
        <Button label="Ajukan" icon="pi pi-send" :loading="saving" @click="saveAmendment" />
      </template>
    </AppModalDialog>
  </div>
</template>
