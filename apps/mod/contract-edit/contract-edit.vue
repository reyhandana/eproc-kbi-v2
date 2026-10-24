<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import DatePicker from 'primevue/datepicker';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useContractView } from '@/composables/useContractView';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import { canUpdateContractMetaStatus, mapLegacyContractStatus } from '../_shared/eprocContractHelpers.ts';
import {
  PAYMENT_METHOD_LABEL,
  PROGRESS_METHOD_LABEL,
  STATUS_ICON,
  STATUS_TONE,
  TYPE_LABEL,
  statusLabel,
} from './components/contractStatus.js';
import { evaluateForm, validateForSave } from './form-rules.ts';
import './contract-edit.css';

// ============================================================
// PROPS
// ============================================================
/** Payload tab: mode edit + contract_id dari daftar atau profil. */
const props = defineProps({
  payload: { type: Object, default: null },
});

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'contract-edit';

/** Dispatcher API + RBAC + toast + formatter + tab + pembuka profil. */
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { formatUserFacingError, formatRupiah } = useUtils();
const modulesStore = useModulesStore();
const { openContractView } = useContractView(MODULE_ID);

// ============================================================
// STATE
// ============================================================
/** Sedang memuat header kontrak. */
const loading = ref(false);
/** Sedang menyimpan meta. */
const saving = ref(false);
/** Error muat halaman. */
const pageError = ref('');
/** Galat simpan di halaman. */
const saveError = ref('');
/** Header hasil contract_get. */
const detail = ref(null);
/** Bagian kelengkapan yang dibuka untuk melihat isian kosong. */
const openSection = reactive({});
/** Pilihan unit organisasi. */
const unitOptions = ref([]);
/** Pilihan penanggung jawab. */
const picOptions = ref([]);
/** Isian form setup. Nilai hanya dibaca; diisi dari penutupan atau addendum. */
const form = reactive({
  contract_id: '',
  contract_nomor: '',
  contract_title: '',
  contract_type: '',
  owner_unit_id: '',
  unit_nama: '',
  pic_user_id: '',
  pic_nama: '',
  progress_method: '',
  payment_method: '',
  nilai: null,
  nilai_awal: null,
  contract_mulai: null,
  contract_selesai: null,
  contract_garansi_mulai: null,
  contract_garansi_selesai: null,
  contract_mata_uang: '',
  contract_pajak_catatan: '',
});

/** Opsi jenis dan metode (nilai kanonik). */
const typeOptions = Object.entries(TYPE_LABEL).map(([value, label]) => ({ value, label }));
const progressOptions = Object.entries(PROGRESS_METHOD_LABEL).map(([value, label]) => ({ value, label }));
const paymentOptions = Object.entries(PAYMENT_METHOD_LABEL).map(([value, label]) => ({ value, label }));

// ============================================================
// COMPUTED
// ============================================================
/** Status kanonik untuk badge dan kunci ubah. */
const status = computed(() => {
  try {
    return mapLegacyContractStatus(detail.value?.contract_status);
  } catch {
    return String(detail.value?.contract_status ?? '');
  }
});
/** Meta boleh diubah bila hak dan status mengizinkan. */
const editable = computed(() => can('contract_update_meta') && canUpdateContractMetaStatus(status.value));
/** Judul header form. */
const formTitle = computed(() => (detail.value ? 'Ubah data kontrak' : 'Setup kontrak'));
/** Subjudul: nomor kontrak bila sudah ada. */
const formSubtitle = computed(() => {
  const nomor = String(form.contract_nomor || '').trim();
  return nomor ? `Nomor ${nomor}` : 'Lengkapi informasi pelaksanaan sebelum kembali ke profil.';
});
/** Nilai form untuk aturan kelengkapan. */
const ruleValues = computed(() => ({
  contract_title: form.contract_title,
  contract_type: form.contract_type,
  owner_unit_id: form.owner_unit_id,
  progress_method: form.progress_method,
  payment_method: form.payment_method,
  pic_user_id: form.pic_user_id,
  nilai: Number(form.nilai) > 0 ? form.nilai : form.nilai_awal,
  contract_mulai: form.contract_mulai,
  contract_selesai: form.contract_selesai,
  contract_garansi_mulai: form.contract_garansi_mulai,
  contract_garansi_selesai: form.contract_garansi_selesai,
  contract_mata_uang: form.contract_mata_uang,
}));
/** Persen dan checklist bagian. */
const completeness = computed(() => evaluateForm(ruleValues.value));
/** Unit: daftar master plus unit yang sedang terpasang. */
const unitSelect = computed(() => {
  const opts = unitOptions.value.slice();
  if (form.owner_unit_id && !opts.some((opt) => opt.value === form.owner_unit_id)) {
    opts.unshift({ label: form.unit_nama || 'Unit saat ini', value: form.owner_unit_id });
  }
  return opts;
});
/** PIC: hasil cari plus nama yang sedang terpasang. */
const picSelect = computed(() => {
  const opts = picOptions.value.slice();
  if (form.pic_user_id && !opts.some((opt) => opt.value === form.pic_user_id)) {
    opts.unshift({ label: form.pic_nama || 'Penanggung jawab saat ini', value: form.pic_user_id });
  }
  return opts;
});
/** Baris ringkasan live di panel kanan. */
const summaryRows = computed(() => [
  { icon: 'pi pi-file', label: 'Judul', value: form.contract_title },
  { icon: 'pi pi-tag', label: 'Jenis', value: TYPE_LABEL[form.contract_type] || '' },
  { icon: 'pi pi-building', label: 'Unit', value: unitSelect.value.find((opt) => opt.value === form.owner_unit_id)?.label || form.unit_nama },
  { icon: 'pi pi-chart-line', label: 'Progres', value: PROGRESS_METHOD_LABEL[form.progress_method] || '' },
  { icon: 'pi pi-wallet', label: 'Bayar', value: PAYMENT_METHOD_LABEL[form.payment_method] || '' },
  { icon: 'pi pi-user', label: 'PIC', value: picSelect.value.find((opt) => opt.value === form.pic_user_id)?.label || form.pic_nama },
  { icon: 'pi pi-money-bill', label: 'Nilai', value: form.nilai == null ? '' : formatRupiah(Number(form.nilai)) },
]);

// ============================================================
// HELPERS
// ============================================================
/** Payload list: array langsung atau bungkus lama. */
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

/** Label pengguna pada pilihan PIC. */
function picLabel(row) {
  const nama = String(row?.nama ?? '').trim();
  const username = String(row?.username ?? '').trim();
  if (nama && username) return `${nama} (${username})`;
  return nama || username || String(row?.user_id ?? '');
}

/** Isi form dari header kontrak. */
function applyDetail(row) {
  detail.value = row;
  form.contract_id = String(row?.contract_id ?? '');
  form.contract_nomor = row?.contract_nomor ?? '';
  form.contract_title = row?.contract_title ?? '';
  form.contract_type = row?.contract_type ?? '';
  form.owner_unit_id = row?.owner_unit_id ?? '';
  form.unit_nama = row?.unit_nama ?? '';
  form.pic_user_id = row?.pic_user_id ?? '';
  form.pic_nama = row?.pic_nama ?? '';
  form.progress_method = row?.progress_method ?? '';
  form.payment_method = row?.payment_method ?? '';
  const berjalan = row?.current_value ?? row?.contract_nilai;
  const awal = row?.initial_value ?? row?.contract_nilai;
  form.nilai = berjalan == null || berjalan === '' ? null : Number(berjalan);
  form.nilai_awal = awal == null || awal === '' ? null : Number(awal);
  form.contract_mulai = parseIsoDate(row?.contract_mulai);
  form.contract_selesai = parseIsoDate(row?.contract_selesai);
  form.contract_garansi_mulai = parseIsoDate(row?.contract_garansi_mulai);
  form.contract_garansi_selesai = parseIsoDate(row?.contract_garansi_selesai);
  form.contract_mata_uang = row?.contract_mata_uang ?? '';
  form.contract_pajak_catatan = row?.contract_pajak_catatan ?? '';
}

/** Tutup tab form ini. */
function closeWizard() {
  const tabId = modulesStore.activeTab;
  if (tabId) modulesStore.closeTab(tabId);
}

/**
 * Beri tahu daftar agar memuat ulang.
 * Bila open_detail dan daftar menanggapinya, daftar yang membuka profil (cegah tab ganda).
 */
function notifySaved(openDetail) {
  const event = new CustomEvent('fw:contract-saved', {
    cancelable: true,
    detail: {
      contract_id: form.contract_id,
      contract_title: form.contract_title,
      open_detail: openDetail,
    },
  });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

/** Buka atau tutup rincian isian kosong satu bagian. */
function toggleSection(key) {
  openSection[key] = !openSection[key];
}

// ============================================================
// MUAT DATA
// ============================================================
/** Pilihan unit untuk isian pemilik. */
async function loadUnits() {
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

/** Pilihan PIC; kata kunci dari filter Select. */
async function loadPic(keyword = '') {
  if (!can('contract_pic_picklist')) return;
  try {
    const res = await module(MODULE_ID, 'contract', 'pic_picklist', {
      keyword,
      include_id: form.pic_user_id || undefined,
    });
    picOptions.value = unwrapList(res.result).map((row) => ({
      label: picLabel(row),
      value: row.user_id,
    }));
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Filter ketik pada pilihan PIC. */
function onPicFilter(event) {
  void loadPic(String(event?.value ?? ''));
}

/** Muat header kontrak yang sedang diubah. */
async function loadDetail(contractId) {
  const res = await module(MODULE_ID, 'contract', 'get', { contract_id: contractId });
  const row = res?.result?.result ?? res?.result;
  if (!row?.contract_id) {
    pageError.value = 'Kontrak tidak ditemukan.';
    detail.value = null;
    return;
  }
  applyDetail(row);
}

/** Boot form: picklist lalu header bila payload membawa id. */
async function boot() {
  pageError.value = '';
  saveError.value = '';
  const id = String(props.payload?.contract_id ?? '').trim();
  if (!id) {
    pageError.value = 'Buka form ini dari daftar atau profil kontrak.';
    detail.value = null;
    return;
  }
  loading.value = true;
  try {
    await Promise.all([loadUnits(), loadPic('')]);
    await loadDetail(id);
    if (form.pic_user_id) await loadPic('');
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

// ============================================================
// HANDLERS
// ============================================================
/** Simpan meta. Draf tetap di form; lanjutkan menutup tab dan membuka profil. */
async function handleSave(mode) {
  const message = validateForSave(ruleValues.value, mode);
  if (message) {
    saveError.value = message;
    toast.error(message);
    return;
  }
  if (!editable.value) {
    toast.error('Data kontrak tidak dapat diubah pada status ini.');
    return;
  }
  saving.value = true;
  saveError.value = '';
  try {
    const res = await module(MODULE_ID, 'contract', 'update_meta', {
      contract_id: form.contract_id,
      contract_title: form.contract_title || null,
      contract_type: form.contract_type || null,
      owner_unit_id: form.owner_unit_id || null,
      pic_user_id: form.pic_user_id || null,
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
    const claimed = notifySaved(mode === 'lanjut');
    if (mode === 'draft') {
      await loadDetail(form.contract_id);
      return;
    }
    const id = form.contract_id;
    const judul = form.contract_title;
    closeWizard();
    if (!claimed && id) openContractView({ contract_id: id, contract_title: judul });
  } catch (e) {
    saveError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

// ============================================================
// LIFECYCLE
// ============================================================
watch(
  () => props.payload?.contract_id,
  () => {
    void boot();
  },
  { immediate: true },
);
</script>

<template>
  <div class="module-contract-edit">
    <header class="re-head">
      <span class="re-head-icon"><i class="pi pi-pencil" aria-hidden="true"></i></span>
      <div class="min-w-0">
        <h1 class="re-title">{{ formTitle }}</h1>
        <p class="re-subtitle">{{ formSubtitle }}</p>
      </div>
      <span
        v-if="status"
        class="drc-status-tag re-head-status"
        :class="`drc-status-tag--${STATUS_TONE[status] || 'inactive'}`"
      >
        <i :class="STATUS_ICON[status] || 'pi pi-circle'" aria-hidden="true"></i>
        {{ statusLabel(status) }}
      </span>
    </header>

    <div class="re-body">
      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
      <div v-if="loading" class="ce-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>
      <Message v-else-if="detail && !editable" severity="info" :closable="false">
        Kontrak pada status ini tidak dapat diubah.
      </Message>

      <div v-if="detail && !loading" class="pld-grid">
        <div class="pld-main">
          <Message v-if="saveError" severity="error" :closable="false">{{ saveError }}</Message>

          <section class="pld-card">
            <h2 class="pld-card-title"><i class="pi pi-file" aria-hidden="true"></i>Informasi kontrak</h2>
            <div class="pld-fields pld-fields--2">
              <div class="pld-field">
                <label for="ce-nomor">Nomor</label>
                <InputText id="ce-nomor" :model-value="form.contract_nomor" size="small" class="w-full" disabled />
              </div>
              <div class="pld-field">
                <label for="ce-type">Jenis <span class="pld-req">*</span></label>
                <Select id="ce-type" v-model="form.contract_type" :options="typeOptions" option-label="label" option-value="value" placeholder="Pilih jenis" show-clear size="small" class="w-full" :disabled="!editable" />
              </div>
              <div class="pld-field pld-span-2">
                <label for="ce-judul">Judul <span class="pld-req">*</span></label>
                <InputText id="ce-judul" v-model="form.contract_title" size="small" class="w-full" maxlength="255" :disabled="!editable" />
              </div>
              <div class="pld-field pld-span-2">
                <label for="ce-unit">Unit <span class="pld-req">*</span></label>
                <Select id="ce-unit" v-model="form.owner_unit_id" :options="unitSelect" option-label="label" option-value="value" filter show-clear placeholder="Pilih unit" size="small" class="w-full" :disabled="!editable" />
              </div>
            </div>
          </section>

          <section class="pld-card">
            <h2 class="pld-card-title"><i class="pi pi-sliders-h" aria-hidden="true"></i>Metode pelaksanaan</h2>
            <div class="pld-fields pld-fields--2">
              <div class="pld-field">
                <label for="ce-progress">Metode progres <span class="pld-req">*</span></label>
                <Select id="ce-progress" v-model="form.progress_method" :options="progressOptions" option-label="label" option-value="value" placeholder="Pilih metode" show-clear size="small" class="w-full" :disabled="!editable" />
              </div>
              <div class="pld-field">
                <label for="ce-pay">Metode pembayaran <span class="pld-req">*</span></label>
                <Select id="ce-pay" v-model="form.payment_method" :options="paymentOptions" option-label="label" option-value="value" placeholder="Pilih metode" show-clear size="small" class="w-full" :disabled="!editable" />
              </div>
            </div>
          </section>

          <section class="pld-card">
            <h2 class="pld-card-title"><i class="pi pi-user" aria-hidden="true"></i>Penanggung jawab</h2>
            <div class="pld-fields">
              <div class="pld-field">
                <label for="ce-pic">PIC internal <span class="pld-req">*</span></label>
                <Select id="ce-pic" v-model="form.pic_user_id" :options="picSelect" option-label="label" option-value="value" filter show-clear placeholder="Pilih penanggung jawab" size="small" class="w-full" :disabled="!editable" @filter="onPicFilter" />
              </div>
            </div>
          </section>

          <section class="pld-card">
            <h2 class="pld-card-title"><i class="pi pi-wallet" aria-hidden="true"></i>Nilai</h2>
            <div class="pld-fields pld-fields--2">
              <div class="pld-field">
                <label for="ce-nilai">Nilai berjalan</label>
                <InputNumber id="ce-nilai" :model-value="form.nilai" mode="currency" currency="IDR" locale="id-ID" size="small" class="w-full" disabled />
                <span class="pld-hint">Diisi saat penutupan. Perubahan nilai lewat addendum pada profil.</span>
              </div>
              <div class="pld-field">
                <label for="ce-awal">Nilai awal</label>
                <InputNumber id="ce-awal" :model-value="form.nilai_awal" mode="currency" currency="IDR" locale="id-ID" size="small" class="w-full" disabled />
              </div>
              <div class="pld-field">
                <label for="ce-ccy">Mata uang</label>
                <InputText id="ce-ccy" v-model="form.contract_mata_uang" size="small" class="w-full" maxlength="3" :disabled="!editable" />
              </div>
              <div class="pld-field pld-span-2">
                <label for="ce-pajak">Catatan pajak</label>
                <Textarea id="ce-pajak" v-model="form.contract_pajak_catatan" rows="3" auto-resize class="w-full" :disabled="!editable" />
              </div>
            </div>
          </section>

          <section class="pld-card">
            <h2 class="pld-card-title"><i class="pi pi-calendar" aria-hidden="true"></i>Periode</h2>
            <div class="pld-fields pld-fields--2">
              <div class="pld-field">
                <label for="ce-mulai">Tanggal mulai <span class="pld-req">*</span></label>
                <DatePicker id="ce-mulai" v-model="form.contract_mulai" date-format="dd MM yy" show-icon size="small" class="w-full" :disabled="!editable" />
              </div>
              <div class="pld-field">
                <label for="ce-selesai">Tanggal selesai <span class="pld-req">*</span></label>
                <DatePicker id="ce-selesai" v-model="form.contract_selesai" date-format="dd MM yy" show-icon size="small" class="w-full" :disabled="!editable" />
              </div>
              <div class="pld-field">
                <label for="ce-g1">Garansi mulai</label>
                <DatePicker id="ce-g1" v-model="form.contract_garansi_mulai" date-format="dd MM yy" show-icon size="small" class="w-full" :disabled="!editable" />
              </div>
              <div class="pld-field">
                <label for="ce-g2">Garansi selesai</label>
                <DatePicker id="ce-g2" v-model="form.contract_garansi_selesai" date-format="dd MM yy" show-icon size="small" class="w-full" :disabled="!editable" />
              </div>
            </div>
          </section>
        </div>

        <aside class="pld-side">
          <section class="pld-card">
            <div class="pld-summary-head">
              <span class="pld-tile"><i class="pi pi-briefcase" aria-hidden="true"></i></span>
              <div>
                <h3 class="pld-summary-title">Ringkasan kontrak</h3>
                <p class="pld-summary-sub">Pastikan informasi sudah sesuai sebelum disimpan.</p>
              </div>
            </div>
            <dl class="pld-summary-list">
              <div v-for="row in summaryRows" :key="row.label" class="pld-summary-row">
                <dt><i :class="row.icon" aria-hidden="true"></i>{{ row.label }}</dt>
                <dd>{{ row.value || '—' }}</dd>
              </div>
            </dl>
          </section>

          <section class="pld-card">
            <div class="pld-progress-head">
              <h3>Kelengkapan Informasi</h3>
              <strong>{{ completeness.percent }}%</strong>
            </div>
            <div class="pld-bar" role="progressbar" :aria-valuenow="completeness.percent" aria-valuemin="0" aria-valuemax="100">
              <span :style="{ width: `${completeness.percent}%` }"></span>
            </div>
            <ul class="pld-checks">
              <li v-for="section in completeness.sections" :key="section.key">
                <button type="button" class="pld-check-row" :aria-expanded="Boolean(openSection[section.key])" @click="toggleSection(section.key)">
                  <span class="pld-check-dot" :class="{ 'pld-check-dot--ok': section.complete }">
                    <i :class="section.complete ? 'pi pi-check' : 'pi pi-minus'" aria-hidden="true"></i>
                  </span>
                  <span class="pld-check-name">{{ section.title }}</span>
                  <span class="pld-check-count">{{ section.filled }}/{{ section.total }}</span>
                  <i :class="openSection[section.key] ? 'pi pi-angle-up' : 'pi pi-angle-down'" aria-hidden="true"></i>
                </button>
                <p v-if="openSection[section.key]" class="pld-check-detail">
                  {{ section.missing.length ? `Belum diisi: ${section.missing.join(', ')}` : 'Semua isian sudah lengkap.' }}
                </p>
              </li>
            </ul>
            <div v-if="form.nilai == null || form.nilai <= 0" class="pld-doc-warn">
              <i class="pi pi-exclamation-triangle" aria-hidden="true"></i>
              <div>
                <strong>Nilai kontrak belum tersedia.</strong>
                <span>Nilai diisi saat penutupan pengadaan dan berubah lewat addendum.</span>
              </div>
            </div>
          </section>
        </aside>
      </div>
    </div>

    <footer class="re-footer">
      <Button label="Batal" severity="secondary" outlined size="small" @click="closeWizard" />
      <Button v-if="editable" label="Simpan Draft" icon="pi pi-file" outlined size="small" :loading="saving" :disabled="loading" @click="handleSave('draft')" />
      <Button v-if="editable" label="Simpan & Lanjutkan" icon="pi pi-arrow-right" size="small" :loading="saving" :disabled="loading" @click="handleSave('lanjut')" />
    </footer>
  </div>
</template>
