<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useApi } from '@/composables/useApi';
import { useListSummaryToggle } from '@/composables/useListSummaryToggle';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import PaymentListView from './components/PaymentListView.vue';
import RequirementDialog from './components/RequirementDialog.vue';
import TermDialog from './components/TermDialog.vue';
import TermWorkDialog from './components/TermWorkDialog.vue';
import { REQUIREMENT_LABEL } from './components/paymentStatus.js';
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
const { formatUserFacingError } = useUtils();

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
/** Dialog syarat, tagihan, dan bayar. */
const showWork = ref(false);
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
      showWork.value = false;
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

/** Buka dialog syarat dan tagihan untuk satu termin. */
function openWork(row) {
  selected.value = row;
  showWork.value = true;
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
    showWork.value = false;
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
    <PaymentListView
      v-model:filter-status="filterStatus"
      v-model:keyword="keyword"
      v-model:limit="limit"
      :page-error="pageError"
      :contract-title="contractTitle"
      :summary="summary"
      :show-summary="showSummary"
      :summary-toggle-label="summaryToggleLabel"
      :summary-toggle-icon="summaryToggleIcon"
      :can-edit="canEdit"
      :active-contract-id="activeContractId"
      :status-options="statusOptions"
      :rows="rows"
      :loading="loading"
      :applied-keyword="appliedKeyword"
      :limit-options="limitOptions"
      :row-range="rowRange"
      :page="page"
      :page-count="pageCount"
      :page-window="pageWindow"
      @toggle-summary="toggleSummary"
      @open-create="openCreate"
      @apply="applyKeyword"
      @reload="reload"
      @sort="onSort"
      @open-work="openWork"
      @edit="openEdit"
      @go-page="goPage"
    />
    <TermWorkDialog
      v-model:visible="showWork"
      :selected="selected"
      :panel-error="panelError"
      :requirements="requirements"
      :invoices="invoices"
      :decidable-invoices="decidableInvoices"
      :approved-invoices="approvedInvoices"
      :visible-payments="visiblePayments"
      :pay-loading="payLoading"
      :unmet-requirements="unmetRequirements"
      :unmet-requirement-text="unmetRequirementText"
      :applied-keyword="appliedKeyword"
      :can-requirement="canRequirement"
      :can-submit="canSubmit"
      :can-decide="canDecide"
      :can-sync="canSync"
      :saving="saving"
      :invoice-form="invoiceForm"
      :decide-form="decideForm"
      :sync-form="syncForm"
      :decision-options="decisionOptions"
      :payment-status-options="paymentStatusOptions"
      @add-requirement="openRequirement"
      @submit-invoice="submitInvoice"
      @reuse-invoice="reuseInvoice"
      @save-decision="saveDecision"
      @save-sync="saveSync"
    />
    <TermDialog
      v-model:visible="showTerm"
      :form="termForm"
      :error="termError"
      :saving="saving"
      :type-options="typeOptions"
      :status-options="editableStatusOptions"
      @save="saveTerm"
    />
    <RequirementDialog
      v-model:visible="showReq"
      :form="reqForm"
      :error="reqError"
      :saving="saving"
      :type-options="requirementOptions"
      :status-options="requirementStatusOptions"
      @save="saveRequirement"
    />
  </div>
</template>
