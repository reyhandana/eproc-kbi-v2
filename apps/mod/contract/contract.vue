<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import DatePicker from 'primevue/datepicker';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useContractView } from '@/composables/useContractView';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import ContractListView from './components/ContractListView.vue';
import { PAYMENT_METHOD_LABEL, PROGRESS_METHOD_LABEL, TYPE_LABEL } from './components/contractStatus.js';
import './contract.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'contract';

/** Payload tab: contract_id + focus_at dari dashboard membuka profil. */
const props = defineProps({
  payload: { type: Object, default: null },
});

/** Dispatcher API + RBAC + konfirmasi + formatter + pembuka profil. */
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError } = useUtils();
const auth = useAuthStore();
const { openContractView } = useContractView(MODULE_ID);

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
/** Error muat halaman. */
const pageError = ref('');
/** Ref daftar agar bisa dimuat ulang. */
const listRef = ref(null);
/** Aktor penyedia (sembunyikan filter vendor). */
const vendorScope = ref(false);
/** Sedang menyimpan / mengaktifkan. */
const saving = ref(false);
/** Dialog ubah meta dari daftar (form penuh ada di contract-edit nanti). */
const showMeta = ref(false);
/** Galat di dalam dialog. */
const metaError = ref('');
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

/** Opsi jenis / metode (nilai kanonik). */
const typeOptions = Object.entries(TYPE_LABEL).map(([value, label]) => ({ value, label }));
const progressOptions = Object.entries(PROGRESS_METHOD_LABEL).map(([value, label]) => ({ value, label }));
const paymentOptions = Object.entries(PAYMENT_METHOD_LABEL).map(([value, label]) => ({ value, label }));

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
/** Payload picklist: array langsung atau bungkus lama. */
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

/** Date picker menjadi YYYY-MM-DD. */
function toIsoDate(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Isi dialog dari baris daftar. */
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

/** Buka dialog ubah meta dari baris daftar. */
function openMeta(row) {
  fillForm(row);
  metaError.value = '';
  showMeta.value = true;
}

/** Simpan meta lalu segarkan daftar. */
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
    await listRef.value?.reload?.();
  } catch (e) {
    metaError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Aktifkan kontrak dari daftar setelah konfirmasi. */
async function handleActivate(row) {
  const nama = row?.contract_title || row?.contract_nomor || 'kontrak ini';
  const ok = await confirm('Aktifkan kontrak?', `"${nama}" akan berstatus aktif.`, 'Ya, aktifkan');
  if (!ok) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'contract', 'activate', { contract_id: row.contract_id });
    toast.success(res.message || 'Kontrak diaktifkan.');
    await listRef.value?.reload?.();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Muat ulang daftar bila profil menyimpan kontrak. */
function onContractSaved() {
  void listRef.value?.reload?.();
}

// ============================================================
// LIFECYCLE
// ============================================================
/** Deep-link dashboard memakai focus_at agar kontrak yang sama bisa dibuka ulang. */
watch(
  () => props.payload?.focus_at,
  () => {
    const id = String(props.payload?.contract_id ?? '').trim();
    if (!id) return;
    openContractView({
      contract_id: id,
      contract_title: props.payload?.title || props.payload?.contract_title,
      contract_nomor: props.payload?.contract_nomor,
    });
  },
  { immediate: true },
);

onMounted(() => {
  void loadBoot();
  window.addEventListener('fw:contract-saved', onContractSaved);
});

onUnmounted(() => window.removeEventListener('fw:contract-saved', onContractSaved));
</script>

<template>
  <div class="module-contract">
    <AppPageAlert v-if="pageError" class="mb-2">{{ pageError }}</AppPageAlert>

    <ContractListView
      ref="listRef"
      :module-id="MODULE_ID"
      :module-title="moduleTitle"
      :module-subtitle="moduleSubtitle"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      :vendor-scope="vendorScope"
      @view="openContractView"
      @edit="openMeta"
      @activate="handleActivate"
      @error="pageError = $event"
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
  </div>
</template>
