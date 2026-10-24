<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import DatePicker from 'primevue/datepicker';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useListSummaryToggle } from '@/composables/useListSummaryToggle';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import RefStatusTag from './components/RefStatusTag.vue';
import { REQUIREMENT_LABEL, TERM_TYPE_LABEL } from './components/paymentStatus.js';
import {
  validateDecideForSave,
  validateInvoiceForSave,
  validateRequirementForSave,
  validateSyncForSave,
  validateTermForSave,
} from './form-rules';
import './contract-payment.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'contract-payment';

/** Dispatcher API, hak akses, dan umpan balik layar. */
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { formatUserFacingError, formatDate, formatRupiah } = useUtils();

/** Kartu ringkasan daftar, tersembunyi sampai diminta. */
const { showSummary, summaryToggleLabel, summaryToggleIcon, toggleSummary } = useListSummaryToggle();

/** Konteks tab, biasanya contract_id dari hub pelaksanaan. */
const props = defineProps({
  payload: { type: Object, default: null },
});

// ============================================================
// STATE
// ============================================================
/** Error muat halaman. */
const pageError = ref('');
/** Sedang memuat termin. */
const loading = ref(false);
/** Sedang memuat pembayaran. */
const payLoading = ref(false);
/** Sedang menyimpan. */
const saving = ref(false);
/** Baris termin. */
const rows = ref([]);
/** Total termin sesuai filter. */
const total = ref(0);
/** Halaman daftar. */
const page = ref(1);
/** Baris per halaman. */
const limit = ref(20);
/** Kata kunci yang diketik. */
const keyword = ref('');
/** Kata kunci yang sudah dipakai query. */
const appliedKeyword = ref('');
/** Filter status termin; kosong = semua. */
const filterStatus = ref('');
/** Kontrak dari tab hub. */
const contractId = ref('');
/** Judul kontrak dari payload tab. */
const contractTitle = ref('');
/** Urutan kolom yang diminta server. */
const sortField = ref('');
/** Arah urutan asc/desc. */
const sortOrder = ref('');
/** Ringkasan uang dan tagihan kontrak. */
const summary = ref({});
/** Termin yang sedang dikelola. */
const selected = ref(null);
/** Transaksi pembayaran kontrak ini. */
const payments = ref([]);
/** Dialog termin. */
const showTerm = ref(false);
/** Pesan galat dialog termin. */
const termError = ref('');
/** Dialog syarat. */
const showReq = ref(false);
/** Pesan galat dialog syarat. */
const reqError = ref('');
/** Pesan galat tagihan, keputusan, atau sinkron. */
const panelError = ref('');

/** Form termin. */
const termForm = reactive({
  contract_payment_term_id: '',
  urutan: null,
  tipe: 'term',
  nilai: null,
  persen: null,
  jatuh_tempo: null,
  status: 'scheduled',
  reconcile: false,
});

/** Form syarat pencairan. */
const reqForm = reactive({
  payment_term_requirement_id: '',
  tipe: 'manual',
  status: 'pending',
  catatan: '',
});

/** Form tagihan. */
const invoiceForm = reactive({
  payment_request_id: '',
  nomor: '',
  tanggal: null,
  klaim: null,
});

/** Form keputusan keuangan. */
const decideForm = reactive({
  payment_request_id: '',
  decision: 'approve',
  approved_amount: null,
  catatan: '',
  override: false,
});

/** Form sinkron pembayaran. */
const syncForm = reactive({
  payment_request_id: '',
  external_transaction_id: '',
  paid_amount: null,
  paid_at: null,
  status: 'paid',
});

/** Pilihan status termin pada filter. */
const statusOptions = [
  { label: 'Terjadwal', value: 'scheduled' },
  { label: 'Siap ditagih', value: 'eligible' },
  { label: 'Tertagih', value: 'invoiced' },
  { label: 'Dibayar sebagian', value: 'partially_paid' },
  { label: 'Lunas', value: 'paid' },
  { label: 'Ditahan', value: 'on_hold' },
];

/** Status yang boleh dipilih saat menyusun jadwal. */
const editableStatusOptions = [
  { label: 'Terjadwal', value: 'scheduled' },
  { label: 'Siap ditagih', value: 'eligible' },
  { label: 'Ditahan', value: 'on_hold' },
];

/** Jenis termin. */
const typeOptions = [
  { label: 'Termin', value: 'term' },
  { label: 'Uang muka', value: 'advance' },
  { label: 'Retensi', value: 'retention' },
  { label: 'Lainnya', value: 'other' },
];

/** Jenis syarat. Ketergantungan ketat ke BAST belum diberlakukan. */
const requirementOptions = [
  { label: 'Manual', value: 'manual' },
  { label: 'Milestone', value: 'milestone' },
  { label: 'Progres', value: 'progress' },
  { label: 'BAST', value: 'bast' },
  { label: 'Dokumen', value: 'document' },
];

/** Status syarat yang dicatat secara longgar. */
const requirementStatusOptions = [
  { label: 'Belum', value: 'pending' },
  { label: 'Terpenuhi', value: 'met' },
  { label: 'Terverifikasi', value: 'verified' },
  { label: 'Dikecualikan', value: 'waived' },
];

/** Keputusan tagihan. */
const decisionOptions = [
  { label: 'Setujui', value: 'approve' },
  { label: 'Minta revisi', value: 'revision' },
  { label: 'Tolak', value: 'reject' },
  { label: 'Batalkan', value: 'cancel' },
];

/** Status yang dikirim sistem keuangan. */
const paymentStatusOptions = [
  { label: 'Menunggu', value: 'pending' },
  { label: 'Diproses', value: 'processing' },
  { label: 'Lunas', value: 'paid' },
  { label: 'Gagal', value: 'failed' },
  { label: 'Dibatalkan', value: 'reversed' },
];

/** Pilihan jumlah baris. */
const limitOptions = [10, 20, 50];

// ============================================================
// COMPUTED
// ============================================================
/** Boleh mengatur termin dan syarat. */
const canEdit = computed(() => can('term_upsert'));
/** Boleh menambah syarat. */
const canRequirement = computed(() => can('requirement_upsert'));
/** Boleh mengajukan tagihan. */
const canSubmit = computed(() => can('invoice_submit'));
/** Boleh memutuskan tagihan. */
const canDecide = computed(() => can('invoice_decide'));
/** Boleh mencatat sinkron pembayaran. */
const canSync = computed(() => can('payment_sync'));
/** Kontrak aktif untuk form: tab hub atau baris terpilih. */
const activeContractId = computed(() => contractId.value || selected.value?.contract_id || '');
/** Jumlah halaman. */
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / limit.value) || 1));
/** Rentang baris yang sedang tampil. */
const rowRange = computed(() => {
  if (!total.value) return '0 dari 0';
  const start = (page.value - 1) * limit.value + 1;
  const end = Math.min(page.value * limit.value, total.value);
  return `${start}–${end} dari ${total.value}`;
});
/** Nomor halaman yang ditampilkan, jendela lima. */
const pageWindow = computed(() => {
  const start = Math.max(1, page.value - 2);
  const end = Math.min(pageCount.value, start + 4);
  const pages = [];
  for (let n = Math.max(1, end - 4); n <= end; n += 1) pages.push(n);
  return pages;
});
/** Rupiah ringkas atau strip. */
const moneyText = computed(() => (value) => (value == null || value === '' ? '—' : formatRupiah(Number(value))));
/** Syarat milik termin terpilih. */
const requirements = computed(() => selected.value?.requirements ?? []);
/** Syarat yang belum terpenuhi pada termin terpilih. */
const unmetRequirements = computed(() => requirements.value.filter((row) => row.requirement_met === false));
/** Nama syarat yang masih menghalangi persetujuan. */
const unmetRequirementText = computed(() => unmetRequirements.value
  .map((row) => requirementLabel(row.payment_term_requirement_tipe))
  .join(', '));
/** Tagihan kontrak, disaring ke termin terpilih bila ada. */
const invoices = computed(() => {
  const list = summary.value?.invoices ?? [];
  if (!selected.value?.contract_payment_term_id) return list;
  return list.filter((row) => row.contract_payment_term_id === selected.value.contract_payment_term_id);
});
/** Tagihan yang masih bisa diputuskan. */
const decidableInvoices = computed(() => invoices.value.filter((row) => row.payment_request_status === 'submitted' || row.payment_request_status === 'under_review'));
/** Tagihan yang sudah disetujui dan boleh disinkronkan. */
const approvedInvoices = computed(() => invoices.value.filter((row) => row.payment_request_status === 'approved'));
/** Pembayaran pada termin terpilih. */
const visiblePayments = computed(() => {
  if (!selected.value?.contract_payment_term_id) return payments.value;
  return payments.value.filter((row) => row.contract_payment_term_id === selected.value.contract_payment_term_id);
});

// ============================================================
// HELPERS
// ============================================================
/** Payload result: array langsung atau legacy terbungkus. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Ubah DatePicker menjadi tanggal kalender. */
function toIsoDate(value) {
  if (!value) return '';
  if (typeof value === 'string') return value.slice(0, 10);
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** DatePicker dari nilai server. */
function asDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Label jenis termin. */
function typeLabel(value) {
  return TERM_TYPE_LABEL[value] || value || '—';
}

/** Label jenis syarat. */
function requirementLabel(value) {
  return REQUIREMENT_LABEL[value] || value || '—';
}

// ============================================================
// LOAD
// ============================================================
/** Muat daftar termin dan ringkasan. */
async function loadTerms() {
  loading.value = true;
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'term', 'list', {
      page: page.value,
      limit: limit.value,
      keyword: keyword.value || undefined,
      status: filterStatus.value || undefined,
      contract_id: contractId.value || undefined,
      sort_field: sortField.value || undefined,
      sort_order: sortOrder.value || undefined,
    });
    rows.value = unwrapList(res.result);
    total.value = Number(res.total ?? 0);
    summary.value = res.summary ?? {};
    appliedKeyword.value = keyword.value.trim();
    const currentId = selected.value?.contract_payment_term_id;
    selected.value = rows.value.find((row) => row.contract_payment_term_id === currentId) ?? selected.value;
    if (selected.value && !rows.value.some((row) => row.contract_payment_term_id === selected.value.contract_payment_term_id)) {
      selected.value = null;
    }
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    rows.value = [];
    total.value = 0;
  } finally {
    loading.value = false;
  }
}

/** Muat transaksi pembayaran kontrak yang sedang dibuka. */
async function loadPayments() {
  const id = activeContractId.value;
  if (!id || !can('payment_list')) {
    payments.value = [];
    return;
  }
  payLoading.value = true;
  try {
    const res = await module(MODULE_ID, 'payment', 'list', {
      contract_id: id,
      page: 1,
      limit: 50,
    });
    payments.value = unwrapList(res.result);
  } catch (e) {
    panelError.value = formatUserFacingError(e);
    payments.value = [];
  } finally {
    payLoading.value = false;
  }
}

/** Muat ulang termin dan pembayaran. */
async function reload() {
  await loadTerms();
  await loadPayments();
}

/** Terapkan kata kunci. */
function applyKeyword() {
  page.value = 1;
  loadTerms();
}

/** Urutan dari DataTable dikirim ke server. */
function onSort(event) {
  sortField.value = event.sortField || '';
  sortOrder.value = event.sortOrder === -1 ? 'desc' : event.sortOrder === 1 ? 'asc' : '';
  page.value = 1;
  loadTerms();
}

/** Pindah halaman. */
function goPage(next) {
  page.value = next;
  loadTerms();
}

// ============================================================
// ACTIONS
// ============================================================
/** Buka dialog termin baru. */
function openCreate() {
  termError.value = '';
  Object.assign(termForm, {
    contract_payment_term_id: '',
    urutan: (rows.value.length || 0) + 1,
    tipe: 'term',
    nilai: null,
    persen: null,
    jatuh_tempo: null,
    status: 'scheduled',
    reconcile: false,
  });
  showTerm.value = true;
}

/** Buka dialog ubah termin yang masih bisa diubah. */
function openEdit(row) {
  termError.value = '';
  Object.assign(termForm, {
    contract_payment_term_id: row.contract_payment_term_id,
    urutan: row.contract_payment_term_urutan,
    tipe: row.contract_payment_term_tipe,
    nilai: row.contract_payment_term_nilai,
    persen: row.contract_payment_term_persen,
    jatuh_tempo: asDate(row.contract_payment_term_jatuh_tempo),
    status: row.contract_payment_term_status,
    reconcile: false,
  });
  showTerm.value = true;
}

/** Simpan termin. */
async function saveTerm() {
  termError.value = validateTermForSave(termForm) || '';
  if (termError.value) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'term', 'upsert', {
      contract_id: activeContractId.value,
      contract_payment_term_id: termForm.contract_payment_term_id || undefined,
      urutan: termForm.urutan,
      tipe: termForm.tipe,
      nilai: termForm.nilai,
      persen: termForm.persen,
      jatuh_tempo: toIsoDate(termForm.jatuh_tempo) || undefined,
      status: termForm.status,
      reconcile: termForm.reconcile,
    });
    toast.success(res.message || 'Termin berhasil disimpan.');
    showTerm.value = false;
    await reload();
  } catch (e) {
    termError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Buka dialog syarat baru. */
function openRequirement() {
  reqError.value = '';
  Object.assign(reqForm, {
    payment_term_requirement_id: '',
    tipe: 'manual',
    status: 'pending',
    catatan: '',
  });
  showReq.value = true;
}

/** Simpan syarat pencairan. */
async function saveRequirement() {
  reqError.value = validateRequirementForSave(reqForm) || '';
  if (reqError.value) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'requirement', 'upsert', {
      contract_payment_term_id: selected.value?.contract_payment_term_id,
      payment_term_requirement_id: reqForm.payment_term_requirement_id || undefined,
      tipe: reqForm.tipe,
      status: reqForm.status,
      catatan: reqForm.catatan,
    });
    toast.success(res.message || 'Syarat pencairan berhasil disimpan.');
    showReq.value = false;
    await reload();
  } catch (e) {
    reqError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Ajukan tagihan pada termin terpilih. */
async function submitInvoice() {
  const tanggal = toIsoDate(invoiceForm.tanggal);
  panelError.value = validateInvoiceForSave({ ...invoiceForm, tanggal }) || '';
  if (panelError.value) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'invoice', 'submit', {
      contract_id: activeContractId.value,
      contract_payment_term_id: selected.value?.contract_payment_term_id,
      payment_request_id: invoiceForm.payment_request_id || undefined,
      nomor: invoiceForm.nomor,
      tanggal,
      klaim: invoiceForm.klaim,
    });
    toast.success(res.message || 'Tagihan berhasil diajukan.');
    invoiceForm.nomor = '';
    invoiceForm.tanggal = null;
    invoiceForm.klaim = null;
    invoiceForm.payment_request_id = '';
    await reload();
  } catch (e) {
    panelError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Isi ulang form dari tagihan yang diminta diperbaiki. */
function reuseInvoice(row) {
  invoiceForm.payment_request_id = row.payment_request_id;
  invoiceForm.nomor = row.payment_request_nomor || '';
  invoiceForm.tanggal = asDate(row.payment_request_tanggal);
  invoiceForm.klaim = row.payment_request_klaim == null ? null : Number(row.payment_request_klaim);
  decideForm.payment_request_id = row.payment_request_id;
  decideForm.approved_amount = row.payment_request_klaim == null ? null : Number(row.payment_request_klaim);
}

/** Simpan keputusan keuangan. */
async function saveDecision() {
  const requestId = decideForm.payment_request_id || (decidableInvoices.value.length === 1 ? decidableInvoices.value[0].payment_request_id : '');
  const invoice = decidableInvoices.value.find((row) => row.payment_request_id === requestId);
  if (!requestId || !invoice) {
    panelError.value = 'Pilih tagihan yang akan diputuskan.';
    return;
  }
  panelError.value = validateDecideForSave({
    decision: decideForm.decision,
    approved_amount: decideForm.approved_amount,
    klaim: invoice.payment_request_klaim,
    override: decideForm.decision === 'approve' && decideForm.override,
    catatan: decideForm.catatan,
  }) || '';
  if (panelError.value) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'invoice', 'decide', {
      payment_request_id: requestId,
      decision: decideForm.decision,
      approved_amount: decideForm.approved_amount,
      catatan: decideForm.catatan,
      override: decideForm.decision === 'approve' && decideForm.override ? true : undefined,
    });
    toast.success(res.message || 'Keputusan tagihan berhasil disimpan.');
    await reload();
  } catch (e) {
    panelError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Catat pembayaran dari ID transaksi eksternal. */
async function saveSync() {
  const requestId = syncForm.payment_request_id || (approvedInvoices.value.length === 1 ? approvedInvoices.value[0].payment_request_id : '');
  if (!requestId) {
    panelError.value = 'Pilih tagihan yang sudah disetujui.';
    return;
  }
  panelError.value = validateSyncForSave(syncForm) || '';
  if (panelError.value) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'payment', 'sync', {
      payment_request_id: requestId,
      external_transaction_id: syncForm.external_transaction_id,
      paid_amount: syncForm.paid_amount,
      paid_at: syncForm.paid_at ? new Date(syncForm.paid_at).toISOString() : undefined,
      status: syncForm.status,
    });
    toast.success(res.message || 'Pembayaran berhasil disinkronkan.');
    syncForm.external_transaction_id = '';
    syncForm.paid_amount = null;
    syncForm.paid_at = null;
    await reload();
  } catch (e) {
    panelError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

// ============================================================
// WATCH & LIFECYCLE
// ============================================================
/** Ringkasan uang mengikuti kontrak baris yang dipilih bila daftar lintas kontrak. */
watch(selected, async (row) => {
  const id = row?.contract_id;
  if (!id || (contractId.value && contractId.value === id)) return;
  try {
    const res = await module(MODULE_ID, 'term', 'list', { contract_id: id, page: 1, limit: 1 });
    summary.value = { ...(summary.value ?? {}), ...(res.summary ?? {}) };
    await loadPayments();
  } catch (e) {
    panelError.value = formatUserFacingError(e);
  }
});

/** Ganti kontrak dari tab hub. */
watch(
  () => props.payload,
  (payload) => {
    contractId.value = String(payload?.contract_id ?? '');
    contractTitle.value = String(payload?.title ?? '');
    selected.value = null;
    page.value = 1;
    reload();
  },
);

/** Muat pertama kali, termasuk bila dibuka tanpa kontrak. */
onMounted(() => {
  contractId.value = String(props.payload?.contract_id ?? '');
  contractTitle.value = String(props.payload?.title ?? '');
  reload();
});
</script>

<template>
  <div class="module-contract-payment">
    <div class="cpm-page">
      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

      <nav class="cpm-crumbs" aria-label="Breadcrumb">
        <span>Contract Management</span>
        <i class="pi pi-angle-right" aria-hidden="true"></i>
        <strong>Termin & Pembayaran</strong>
      </nav>

      <header class="cpm-head">
        <div>
          <h1 class="cpm-title">Termin & Pembayaran</h1>
          <p class="cpm-sub">
            {{ contractTitle || 'Jadwal termin, tagihan, dan status bayar' }}
            <template v-if="summary.current_value != null"> · Nilai berjalan {{ moneyText(summary.current_value) }}</template>
          </p>
        </div>
        <div class="cpm-actions">
          <Button
            :label="summaryToggleLabel"
            :icon="summaryToggleIcon"
            severity="secondary"
            outlined
            size="small"
            @click="toggleSummary"
          />
          <Button
            v-if="canEdit"
            label="Tambah termin"
            icon="pi pi-plus"
            size="small"
            :disabled="!activeContractId"
            @click="openCreate"
          />
        </div>
      </header>

      <section v-if="showSummary" class="cpm-summary" aria-label="Ringkasan pembayaran">
        <article class="cpm-stat">
          <span class="cpm-stat-icon cpm-stat-icon--info"><i class="pi pi-wallet" aria-hidden="true"></i></span>
          <div>
            <div class="cpm-stat-label">Tertagih</div>
            <div class="cpm-stat-value">{{ moneyText(summary.nilai_tertagih) }}</div>
          </div>
        </article>
        <article class="cpm-stat">
          <span class="cpm-stat-icon cpm-stat-icon--warn"><i class="pi pi-check" aria-hidden="true"></i></span>
          <div>
            <div class="cpm-stat-label">Disetujui</div>
            <div class="cpm-stat-value">{{ moneyText(summary.nilai_disetujui) }}</div>
          </div>
        </article>
        <article class="cpm-stat">
          <span class="cpm-stat-icon cpm-stat-icon--ok"><i class="pi pi-check-circle" aria-hidden="true"></i></span>
          <div>
            <div class="cpm-stat-label">Dibayar</div>
            <div class="cpm-stat-value">{{ moneyText(summary.nilai_dibayar) }}</div>
          </div>
        </article>
        <article class="cpm-stat">
          <span class="cpm-stat-icon cpm-stat-icon--danger"><i class="pi pi-exclamation-circle" aria-hidden="true"></i></span>
          <div>
            <div class="cpm-stat-label">Sisa kewajiban</div>
            <div class="cpm-stat-value">{{ moneyText(summary.outstanding) }}</div>
          </div>
        </article>
      </section>

      <section class="cpm-card">
        <div class="cpm-filters">
          <div class="cpm-field">
            <label for="cpm-status">Status</label>
            <Select
              v-model="filterStatus"
              input-id="cpm-status"
              :options="statusOptions"
              option-label="label"
              option-value="value"
              placeholder="Semua status"
              show-clear
              size="small"
              @change="applyKeyword"
            />
          </div>
          <div class="cpm-field cpm-grow">
            <label for="cpm-keyword">Cari</label>
            <IconField>
              <InputIcon class="pi pi-search" />
              <InputText
                id="cpm-keyword"
                v-model="keyword"
                placeholder="Nomor atau judul kontrak"
                size="small"
                class="w-full"
                @keyup.enter="applyKeyword"
              />
            </IconField>
          </div>
          <Button icon="pi pi-refresh" severity="secondary" outlined size="small" aria-label="Muat ulang" @click="reload" />
        </div>
      </section>

      <div class="cpm-work">
        <section class="cpm-card">
          <h2>Jadwal termin</h2>
          <div class="cpm-table-scroll">
            <DataTable
              v-model:selection="selected"
              :value="rows"
              data-key="contract_payment_term_id"
              selection-mode="single"
              lazy
              removable-sort
              :loading="loading"
              size="small"
              @sort="onSort"
            >
              <Column field="urutan" header="Urutan" sortable style="width: 5rem">
                <template #body="{ data }">{{ data.contract_payment_term_urutan }}</template>
              </Column>
              <Column header="Kontrak">
                <template #body="{ data }">
                  <div><AppHighlightText :text="data.contract_nomor || '—'" :keyword="appliedKeyword" /></div>
                  <div class="cpm-muted">{{ typeLabel(data.contract_payment_term_tipe) }}</div>
                </template>
              </Column>
              <Column field="nilai" header="Nilai" sortable>
                <template #body="{ data }">
                  <div>{{ moneyText(data.contract_payment_term_nilai) }}</div>
                  <div v-if="data.contract_payment_term_persen != null" class="cpm-muted">{{ data.contract_payment_term_persen }}%</div>
                </template>
              </Column>
              <Column field="jatuh_tempo" header="Jatuh tempo" sortable>
                <template #body="{ data }">{{ data.contract_payment_term_jatuh_tempo ? formatDate(data.contract_payment_term_jatuh_tempo, 'DM3Y') : '—' }}</template>
              </Column>
              <Column field="status" header="Status" sortable>
                <template #body="{ data }"><RefStatusTag :status="data.contract_payment_term_status" kind="term" /></template>
              </Column>
              <Column header="Aksi" style="width: 4rem">
                <template #body="{ data }">
                  <Button
                    v-if="canEdit && ['scheduled', 'eligible', 'on_hold'].includes(data.contract_payment_term_status)"
                    icon="pi pi-pencil"
                    text
                    rounded
                    size="small"
                    aria-label="Ubah termin"
                    @click="openEdit(data)"
                  />
                </template>
              </Column>
              <template #empty>Belum ada jadwal termin.</template>
            </DataTable>
          </div>
          <footer class="cpm-foot">
            <span class="cpm-muted">{{ rowRange }}</span>
            <div class="cpm-pages">
              <Select v-model="limit" :options="limitOptions" size="small" aria-label="Baris per halaman" @change="applyKeyword" />
              <Button icon="pi pi-angle-left" text rounded size="small" aria-label="Halaman sebelumnya" :disabled="page <= 1" @click="goPage(page - 1)" />
              <Button
                v-for="n in pageWindow"
                :key="n"
                :label="String(n)"
                size="small"
                :outlined="n !== page"
                @click="goPage(n)"
              />
              <Button icon="pi pi-angle-right" text rounded size="small" aria-label="Halaman berikutnya" :disabled="page >= pageCount" @click="goPage(page + 1)" />
            </div>
          </footer>
        </section>

        <section class="cpm-card">
          <h2>Syarat, tagihan, dan bayar</h2>
          <p v-if="!selected" class="cpm-muted">Pilih satu termin untuk mengelola syarat dan tagihan.</p>
          <template v-else>
            <Message severity="info" :closable="false" size="small">
              Syarat yang belum terpenuhi menghalangi persetujuan tagihan. Pengecualian memerlukan catatan.
            </Message>
            <Message v-if="panelError" severity="error" :closable="false" size="small">{{ panelError }}</Message>

            <h3 class="cpm-sub">Syarat pencairan</h3>
            <ul class="cpm-stack">
              <li v-for="req in requirements" :key="req.payment_term_requirement_id">
                <div class="cpm-req-line">
                  <strong>{{ requirementLabel(req.payment_term_requirement_tipe) }}</strong>
                  <span
                    class="cpm-status-tag"
                    :class="req.requirement_met ? 'cpm-status-tag--active' : 'cpm-status-tag--warn'"
                  >
                    <i :class="req.requirement_met ? 'pi pi-check' : 'pi pi-exclamation-triangle'" aria-hidden="true" />
                    {{ req.requirement_met ? 'Terpenuhi' : 'Belum terpenuhi' }}
                  </span>
                </div>
                <div class="cpm-muted">{{ req.requirement_label || 'Status syarat belum diketahui' }}</div>
                <div v-if="req.payment_term_requirement_catatan" class="cpm-muted">{{ req.payment_term_requirement_catatan }}</div>
              </li>
              <li v-if="!requirements.length" class="cpm-muted">Belum ada syarat.</li>
            </ul>
            <Button v-if="canRequirement" label="Tambah syarat" icon="pi pi-plus" size="small" outlined @click="openRequirement" />

            <h3 class="cpm-sub">Tagihan</h3>
            <ul class="cpm-stack">
              <li v-for="inv in invoices" :key="inv.payment_request_id">
                <div>
                  <AppHighlightText :text="inv.payment_request_nomor || 'Tanpa nomor'" :keyword="appliedKeyword" />
                  <RefStatusTag :status="inv.payment_request_status" kind="invoice" />
                </div>
                <div class="cpm-muted">{{ moneyText(inv.payment_request_klaim) }}<template v-if="inv.payment_request_disetujui != null"> · disetujui {{ moneyText(inv.payment_request_disetujui) }}</template></div>
                <Button
                  v-if="canSubmit && inv.payment_request_status === 'revision_required'"
                  label="Ajukan ulang"
                  size="small"
                  text
                  @click="reuseInvoice(inv)"
                />
              </li>
              <li v-if="!invoices.length" class="cpm-muted">Belum ada tagihan pada termin ini.</li>
            </ul>

            <div v-if="canSubmit" class="cpm-stack">
              <div class="cpm-field">
                <label for="cpm-nomor">Nomor tagihan <span class="cpm-req">*</span></label>
                <InputText id="cpm-nomor" v-model="invoiceForm.nomor" size="small" />
              </div>
              <div class="cpm-field">
                <label for="cpm-tgl">Tanggal <span class="cpm-req">*</span></label>
                <DatePicker id="cpm-tgl" v-model="invoiceForm.tanggal" date-format="dd MM yy" show-icon size="small" class="w-full" />
              </div>
              <div class="cpm-field">
                <label for="cpm-klaim">Nilai tagihan <span class="cpm-req">*</span></label>
                <InputNumber id="cpm-klaim" v-model="invoiceForm.klaim" mode="currency" currency="IDR" locale="id-ID" size="small" class="w-full" />
              </div>
              <Button label="Ajukan tagihan" icon="pi pi-send" size="small" :loading="saving" @click="submitInvoice" />
            </div>

            <div v-if="canDecide && decidableInvoices.length" class="cpm-stack">
              <h3 class="cpm-sub">Keputusan keuangan</h3>
              <div class="cpm-field">
                <label for="cpm-inv">Tagihan</label>
                <Select
                  v-model="decideForm.payment_request_id"
                  input-id="cpm-inv"
                  :options="decidableInvoices"
                  option-label="payment_request_nomor"
                  option-value="payment_request_id"
                  placeholder="Pilih tagihan"
                  size="small"
                />
              </div>
              <div class="cpm-field">
                <label for="cpm-decision">Keputusan</label>
                <Select v-model="decideForm.decision" input-id="cpm-decision" :options="decisionOptions" option-label="label" option-value="value" size="small" />
              </div>
              <div v-if="decideForm.decision === 'approve'" class="cpm-field">
                <label for="cpm-approved">Nilai disetujui <span class="cpm-req">*</span></label>
                <InputNumber id="cpm-approved" v-model="decideForm.approved_amount" mode="currency" currency="IDR" locale="id-ID" size="small" class="w-full" />
              </div>
              <div v-if="decideForm.decision === 'approve' && unmetRequirements.length" class="cpm-field">
                <Message severity="warn" :closable="false" size="small">
                  Syarat berikut belum terpenuhi: {{ unmetRequirementText }}. Centang pengecualian dan isi catatan bila tetap disetujui.
                </Message>
                <div class="cpm-req-line">
                  <Checkbox v-model="decideForm.override" input-id="cpm-override" binary />
                  <label for="cpm-override">Setujui dengan pengecualian</label>
                </div>
              </div>
              <div class="cpm-field">
                <label for="cpm-catatan">Catatan <span v-if="decideForm.override" class="cpm-req">*</span></label>
                <Textarea id="cpm-catatan" v-model="decideForm.catatan" rows="2" auto-resize />
              </div>
              <Button label="Simpan keputusan" size="small" :loading="saving" @click="saveDecision" />
            </div>

            <div v-if="canSync" class="cpm-stack">
              <h3 class="cpm-sub">Sinkron pembayaran</h3>
              <div class="cpm-field">
                <label for="cpm-approved-inv">Tagihan disetujui</label>
                <Select
                  v-model="syncForm.payment_request_id"
                  input-id="cpm-approved-inv"
                  :options="approvedInvoices"
                  option-label="payment_request_nomor"
                  option-value="payment_request_id"
                  placeholder="Pilih tagihan disetujui"
                  size="small"
                  :disabled="!approvedInvoices.length"
                />
              </div>
              <div class="cpm-field">
                <label for="cpm-ext">ID transaksi eksternal <span class="cpm-req">*</span></label>
                <InputText id="cpm-ext" v-model="syncForm.external_transaction_id" size="small" />
              </div>
              <div class="cpm-field">
                <label for="cpm-paid">Jumlah dibayar <span class="cpm-req">*</span></label>
                <InputNumber id="cpm-paid" v-model="syncForm.paid_amount" mode="currency" currency="IDR" locale="id-ID" size="small" class="w-full" />
              </div>
              <div class="cpm-field">
                <label for="cpm-paid-at">Dibayar pada</label>
                <DatePicker id="cpm-paid-at" v-model="syncForm.paid_at" show-time date-format="dd MM yy" show-icon size="small" class="w-full" />
              </div>
              <div class="cpm-field">
                <label for="cpm-pay-status">Status bayar</label>
                <Select v-model="syncForm.status" input-id="cpm-pay-status" :options="paymentStatusOptions" option-label="label" option-value="value" size="small" />
              </div>
              <Button label="Simpan sinkron" icon="pi pi-sync" size="small" :loading="saving" :disabled="!approvedInvoices.length" @click="saveSync" />
            </div>

            <h3 class="cpm-sub">Riwayat bayar</h3>
            <ul class="cpm-stack">
              <li v-for="pay in visiblePayments" :key="pay.payment_transaction_id">
                <div>{{ pay.external_transaction_id }} · {{ moneyText(pay.payment_transaction_nilai) }}</div>
                <RefStatusTag :status="pay.payment_transaction_status" kind="payment" />
              </li>
              <li v-if="!payLoading && !visiblePayments.length" class="cpm-muted">Belum ada pembayaran tercatat.</li>
            </ul>
          </template>
        </section>
      </div>
    </div>

    <AppModalDialog
      v-model:visible="showTerm"
      dialog-class="cpm-dialog"
      variant="primary"
      icon="pi pi-wallet"
      :title="termForm.contract_payment_term_id ? 'Ubah termin' : 'Tambah termin'"
      subtitle="Uang muka, retensi, dan jenis lain tidak dijumlahkan ke nilai berjalan."
      size="form"
    >
      <div class="cpm-stack">
        <Message v-if="termError" severity="error" :closable="false" size="small">{{ termError }}</Message>
        <div class="cpm-grid">
          <div class="cpm-field">
            <label for="cpm-urutan">Urutan <span class="cpm-req">*</span></label>
            <InputNumber id="cpm-urutan" v-model="termForm.urutan" :min="1" :use-grouping="false" size="small" class="w-full" />
          </div>
          <div class="cpm-field">
            <label for="cpm-tipe">Jenis</label>
            <Select v-model="termForm.tipe" input-id="cpm-tipe" :options="typeOptions" option-label="label" option-value="value" size="small" />
          </div>
          <div class="cpm-field">
            <label for="cpm-nilai">Nilai</label>
            <InputNumber id="cpm-nilai" v-model="termForm.nilai" mode="currency" currency="IDR" locale="id-ID" size="small" class="w-full" />
          </div>
          <div class="cpm-field">
            <label for="cpm-persen">Persen</label>
            <InputNumber id="cpm-persen" v-model="termForm.persen" :min="0" :max="100" suffix=" %" size="small" class="w-full" />
          </div>
          <div class="cpm-field">
            <label for="cpm-due">Jatuh tempo</label>
            <DatePicker id="cpm-due" v-model="termForm.jatuh_tempo" date-format="dd MM yy" show-icon size="small" class="w-full" />
          </div>
          <div class="cpm-field">
            <label for="cpm-term-status">Status jadwal</label>
            <Select v-model="termForm.status" input-id="cpm-term-status" :options="editableStatusOptions" option-label="label" option-value="value" size="small" />
          </div>
        </div>
        <div class="cpm-actions">
          <Checkbox v-model="termForm.reconcile" input-id="cpm-reconcile" binary />
          <label for="cpm-reconcile">Samakan total termin dengan nilai berjalan</label>
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" @click="showTerm = false" />
        <Button label="Simpan" size="small" :loading="saving" @click="saveTerm" />
      </template>
    </AppModalDialog>

    <AppModalDialog
      v-model:visible="showReq"
      dialog-class="cpm-dialog"
      variant="primary"
      icon="pi pi-list-check"
      title="Syarat pencairan"
      subtitle="Pada tahap ini syarat belum mengunci persetujuan tagihan."
      size="md"
    >
      <div class="cpm-stack">
        <Message v-if="reqError" severity="error" :closable="false" size="small">{{ reqError }}</Message>
        <div class="cpm-field">
          <label for="cpm-req-tipe">Jenis <span class="cpm-req">*</span></label>
          <Select v-model="reqForm.tipe" input-id="cpm-req-tipe" :options="requirementOptions" option-label="label" option-value="value" size="small" />
        </div>
        <div class="cpm-field">
          <label for="cpm-req-status">Status</label>
          <Select v-model="reqForm.status" input-id="cpm-req-status" :options="requirementStatusOptions" option-label="label" option-value="value" size="small" />
        </div>
        <div class="cpm-field">
          <label for="cpm-req-note">Catatan</label>
          <Textarea id="cpm-req-note" v-model="reqForm.catatan" rows="3" auto-resize />
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" @click="showReq = false" />
        <Button label="Simpan" size="small" :loading="saving" @click="saveRequirement" />
      </template>
    </AppModalDialog>
  </div>
</template>
