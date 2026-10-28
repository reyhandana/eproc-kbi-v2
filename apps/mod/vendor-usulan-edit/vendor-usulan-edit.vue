<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, reactive, ref } from 'vue';
import Button from 'primevue/button';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import MultiSelect from 'primevue/multiselect';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import { useActorWorkContext } from '@/composables/useActorWorkContext';
import { useApi } from '@/composables/useApi';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import { EPROC_KATEGORI_OPTIONS } from '../_shared/eprocKategoriOptions.ts';
import { evaluateForm, validateForSave } from './form-rules.ts';
import './vendor-usulan-edit.css';

// ============================================================
// PROPS
// ============================================================
const props = defineProps({
  /** Payload tab: mode, vendor_id, title, from_module_id, user_jabatan_id. */
  payload: { type: Object, default: () => ({}) },
});

// ============================================================
// CONSTANTS
// ============================================================
/** ID modul form. */
const MODULE_ID = 'vendor-usulan-edit';
/** Opsi tipe. */
const TIPE_OPTIONS = [
  { label: 'Badan usaha', value: 'badan' },
  { label: 'Perorangan', value: 'perorangan' },
];
/** Opsi kategori. */
const KATEGORI_OPTIONS = [...EPROC_KATEGORI_OPTIONS];

// ============================================================
// COMPOSABLES
// ============================================================
const { module } = useApi();
/** Konteks jabatan (dari payload tab atau daftar penempatan). */
const { withWorkContext, loadJabatanOptions, setActiveUserJabatanId, workContextError } =
  useActorWorkContext(MODULE_ID);
/** API dengan user_jabatan_id. */
function api(option, action, data = {}) {
  return module(MODULE_ID, option, action, withWorkContext(data));
}
/** Siapkan jabatan dari payload atau daftar penempatan. */
async function ensureWorkContext() {
  const fromPayload = String(props.payload?.user_jabatan_id ?? '').trim();
  if (fromPayload) {
    setActiveUserJabatanId(fromPayload);
    return true;
  }
  return loadJabatanOptions();
}
const toast = useToast();
const { formatUserFacingError } = useUtils();
const modulesStore = useModulesStore();

// ============================================================
// STATE
// ============================================================
/** Mode create|edit. */
const mode = computed(() => (props.payload?.vendor_id || props.payload?.mode === 'edit' ? 'edit' : 'create'));
/** PK. */
const vendorId = ref(String(props.payload?.vendor_id ?? '').trim());
/** Loading. */
const loading = ref(false);
/** Saving. */
const saving = ref(false);
/** Error form. */
const formError = ref('');
/** Isian form. */
const form = reactive({
  vendor_tipe: 'badan',
  vendor_nama: '',
  vendor_npwp: '',
  vendor_email: '',
  vendor_telp: '',
  vendor_alamat: '',
  vendor_kategori: [],
  vendor_pic_nama: '',
  vendor_pic_telp: '',
  vendor_pic_email: '',
  vendor_usulan_justifikasi: '',
});

/** Judul header. */
const title = computed(() =>
  mode.value === 'edit' ? 'Ubah Usulan Vendor' : String(props.payload?.title ?? 'Usulan Vendor'),
);
/** Ringkasan kelengkapan form. */
const completeness = computed(() => evaluateForm(form));

// ============================================================
// HANDLERS
// ============================================================
/** Isi form dari baris. */
function fillForm(row) {
  form.vendor_tipe = String(row.vendor_tipe ?? 'badan');
  form.vendor_nama = String(row.vendor_nama ?? '');
  form.vendor_npwp = String(row.vendor_npwp ?? '');
  form.vendor_email = String(row.vendor_email ?? '');
  form.vendor_telp = String(row.vendor_telp ?? '');
  form.vendor_alamat = String(row.vendor_alamat ?? '');
  form.vendor_kategori = Array.isArray(row.vendor_kategori) ? [...row.vendor_kategori] : [];
  form.vendor_pic_nama = String(row.vendor_pic_nama ?? '');
  form.vendor_pic_telp = String(row.vendor_pic_telp ?? '');
  form.vendor_pic_email = String(row.vendor_pic_email ?? '');
  form.vendor_usulan_justifikasi = String(row.vendor_usulan_justifikasi ?? '');
}

/** Muat usulan. */
async function loadRow() {
  if (!vendorId.value) return;
  loading.value = true;
  formError.value = '';
  try {
    const res = await api('usulan', 'get', { vendor_id: vendorId.value });
    const row = res.result?.result ?? res.result ?? res;
    fillForm(row);
  } catch (e) {
    formError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Tutup tab. */
function closeTab() {
  const tabId = modulesStore.activeTab;
  if (tabId) modulesStore.closeTab(tabId);
}

/** Payload simpan. */
function savePayload() {
  return {
    vendor_id: vendorId.value || undefined,
    vendor_tipe: form.vendor_tipe,
    vendor_nama: form.vendor_nama,
    vendor_npwp: form.vendor_npwp,
    vendor_email: form.vendor_email,
    vendor_telp: form.vendor_telp,
    vendor_alamat: form.vendor_alamat,
    vendor_kategori: form.vendor_kategori,
    vendor_pic_nama: form.vendor_pic_nama,
    vendor_pic_telp: form.vendor_pic_telp,
    vendor_pic_email: form.vendor_pic_email,
    vendor_usulan_justifikasi: form.vendor_usulan_justifikasi,
  };
}

/** Simpan draft (tetap di form). */
async function saveDraft() {
  const err = validateForSave(form, 'draft');
  if (err) {
    formError.value = err;
    return;
  }
  saving.value = true;
  formError.value = '';
  try {
    if (mode.value === 'create' && !vendorId.value) {
      const res = await api('usulan', 'insert', savePayload());
      const id = res.result?.vendor_id ?? res.result?.result?.vendor_id;
      if (id) vendorId.value = String(id);
      toast.success(res.message || 'Usulan disimpan.');
    } else {
      const res = await api('usulan', 'update', savePayload());
      toast.success(res.message || 'Usulan diperbarui.');
    }
    window.dispatchEvent(new CustomEvent('fw:vendor-usulan-saved', { detail: { pk: vendorId.value } }));
    if (vendorId.value) await loadRow();
  } catch (e) {
    formError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Simpan & tutup (validasi lengkap termasuk justifikasi). */
async function saveAndClose() {
  const err = validateForSave(form, 'lanjut');
  if (err) {
    formError.value = err;
    return;
  }
  saving.value = true;
  formError.value = '';
  try {
    if (mode.value === 'create' && !vendorId.value) {
      const res = await api('usulan', 'insert', savePayload());
      const id = res.result?.vendor_id ?? res.result?.result?.vendor_id;
      if (id) vendorId.value = String(id);
      toast.success(res.message || 'Usulan disimpan.');
    } else {
      const res = await api('usulan', 'update', savePayload());
      toast.success(res.message || 'Usulan diperbarui.');
    }
    window.dispatchEvent(new CustomEvent('fw:vendor-usulan-saved', { detail: { pk: vendorId.value } }));
    closeTab();
  } catch (e) {
    formError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

onMounted(async () => {
  const ok = await ensureWorkContext();
  if (!ok) {
    formError.value = workContextError.value || 'Konteks jabatan tidak tersedia.';
    return;
  }
  if (vendorId.value) void loadRow();
});
</script>

<template>
  <div class="module-vendor-usulan-edit">
    <header class="re-head">
      <span class="inline-flex align-items-center justify-content-center border-circle bg-primary-50 text-primary" style="width:2.5rem;height:2.5rem">
        <i class="pi pi-building" aria-hidden="true" />
      </span>
      <div class="min-w-0">
        <h1 class="m-0 text-xl font-bold">{{ title }}</h1>
        <p class="m-0 mt-1 text-sm text-color-secondary">
          Data ringkas dari unit. Kelengkapan dokumen dan akun dilengkapi kemudian.
        </p>
      </div>
    </header>

    <div class="re-body">
      <Message v-if="formError" severity="error" class="mb-3" :closable="false">{{ formError }}</Message>
      <div v-if="loading" class="text-center p-4 text-color-secondary">Memuat…</div>
      <template v-else>
        <aside class="re-side mb-3">
          <div class="text-sm text-color-secondary">Kelengkapan</div>
          <strong class="text-xl">{{ completeness.percent }}%</strong>
        </aside>
        <section class="re-card">
          <h2><i class="pi pi-id-card mr-2" aria-hidden="true" />Identitas</h2>
          <div class="re-grid">
            <div class="re-field">
              <label for="vu-tipe">Jenis <span class="req">*</span></label>
              <Select id="vu-tipe" v-model="form.vendor_tipe" :options="TIPE_OPTIONS" option-label="label" option-value="value" size="small" class="w-full" />
            </div>
            <div class="re-field">
              <label for="vu-nama">Nama penyedia <span class="req">*</span></label>
              <InputText id="vu-nama" v-model="form.vendor_nama" size="small" class="w-full" />
            </div>
            <div class="re-field">
              <label for="vu-npwp">NPWP</label>
              <InputText id="vu-npwp" v-model="form.vendor_npwp" size="small" class="w-full" placeholder="Opsional" />
            </div>
            <div class="re-field">
              <label for="vu-kat">Kategori</label>
              <MultiSelect
                id="vu-kat"
                v-model="form.vendor_kategori"
                :options="KATEGORI_OPTIONS"
                size="small"
                class="w-full"
                display="chip"
                placeholder="Pilih kategori"
              />
            </div>
            <div class="re-field">
              <label for="vu-email">Email</label>
              <InputText id="vu-email" v-model="form.vendor_email" size="small" class="w-full" />
            </div>
            <div class="re-field">
              <label for="vu-telp">Telepon</label>
              <InputText id="vu-telp" v-model="form.vendor_telp" size="small" class="w-full" />
            </div>
            <div class="re-field full">
              <label for="vu-alamat">Alamat</label>
              <Textarea id="vu-alamat" v-model="form.vendor_alamat" rows="3" class="w-full" auto-resize />
            </div>
          </div>
        </section>

        <section class="re-card">
          <h2><i class="pi pi-comment mr-2" aria-hidden="true" />Justifikasi</h2>
          <div class="re-grid">
            <div class="re-field full">
              <label for="vu-justifikasi">Alasan mengusulkan penyedia <span class="req">*</span></label>
              <Textarea
                id="vu-justifikasi"
                v-model="form.vendor_usulan_justifikasi"
                rows="4"
                class="w-full"
                auto-resize
                placeholder="Jelaskan mengapa unit mengusulkan penyedia ini (mis. pengalaman kerja sama, spesialisasi, rekomendasi)."
                maxlength="2000"
              />
              <div class="text-xs text-color-secondary mt-1">
                {{ String(form.vendor_usulan_justifikasi || '').length }}/2000 — wajib saat Simpan &amp; Tutup / ajukan.
              </div>
            </div>
          </div>
        </section>

        <section class="re-card">
          <h2><i class="pi pi-user mr-2" aria-hidden="true" />Kontak PIC (tanpa akun)</h2>
          <div class="re-grid">
            <div class="re-field">
              <label for="vu-pic-nama">Nama PIC</label>
              <InputText id="vu-pic-nama" v-model="form.vendor_pic_nama" size="small" class="w-full" />
            </div>
            <div class="re-field">
              <label for="vu-pic-telp">Telepon PIC</label>
              <InputText id="vu-pic-telp" v-model="form.vendor_pic_telp" size="small" class="w-full" />
            </div>
            <div class="re-field full">
              <label for="vu-pic-email">Email PIC</label>
              <InputText id="vu-pic-email" v-model="form.vendor_pic_email" size="small" class="w-full" />
            </div>
          </div>
        </section>
      </template>
    </div>

    <footer class="re-foot">
      <Button label="Batal" severity="secondary" outlined size="small" :disabled="saving" @click="closeTab" />
      <Button label="Simpan Draft" icon="pi pi-save" severity="secondary" size="small" :loading="saving" @click="saveDraft" />
      <Button label="Simpan &amp; Tutup" icon="pi pi-check" size="small" :loading="saving" @click="saveAndClose" />
    </footer>
  </div>
</template>
