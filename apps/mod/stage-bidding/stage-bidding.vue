<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, reactive, ref } from 'vue';
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import DatePicker from 'primevue/datepicker';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Select from 'primevue/select';
import Tag from 'primevue/tag';
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useListSummaryToggle } from '@/composables/useListSummaryToggle';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import './stage-bidding.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'stage-bidding';

// Dispatcher API + RBAC + toast + formatter + auth modul
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const auth = useAuthStore();
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError, formatDate, formatCurrency } = useUtils();
/** Paginasi tabel dari Konfigurasi Tampilan. */
const { first, limit, rowsPerPageOptions } = useFwTablePagination();
/** Toggle kartu ringkasan — default tersembunyi. */
const { showSummary, summaryToggleLabel, summaryToggleIcon, toggleSummary } = useListSummaryToggle();

// ============================================================
// HEADER MODUL (metadata fw_modules dari boot)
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

/** Baris fw_modules untuk layar ini. */
const fwModule = computed(() => findAuthModuleById(auth.modules, MODULE_ID));
/** Judul / subjudul dari metadata modul. */
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'E-Bidding');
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
// LOCAL STATE
// ============================================================
/** Error muat halaman. */
const pageError = ref('');
/** Sedang memuat list. */
const loading = ref(false);
/** Mode tampilan: list | detail. */
const viewMode = ref('list');
/** Area kerja: ronde e-Bidding atau Reverse Auction. */
const workArea = ref('ronde');
/** Baris ronde (data_list). */
const rondeRows = ref([]);
/** Total ronde. */
const rondeTotal = ref(0);
/** Keyword pencarian + yang diterapkan ke API. */
const keyword = ref('');
const appliedKeyword = ref('');
/** Ringkasan data_list. */
const summary = ref(null);
/** Filter tahap terpilih. */
const filterTahapId = ref(null);
/** Opsi tahap picklist. */
const tahapOptions = ref([]);
/** Opsi tahap reverse_auction. */
const lelangTahapOptions = ref([]);
/** Tahap lelang terpilih. */
const lelangTahapId = ref(null);
/** Payload leaderboard. */
const lelangState = ref(null);
/** Form konfigurasi lelang. */
const lelangForm = reactive({
  lelang_harga_pembuka: null,
  lelang_harga_reserve: null,
  lelang_penurunan_tipe: 'nominal',
  lelang_penurunan_minimal: 1,
  lelang_mulai: null,
  lelang_selesai_terjadwal: null,
  lelang_perpanjangan_menit: 5,
  lelang_mode_visibilitas: 'rank_saja',
  lelang_format: 'english',
});
/** Form bid vendor. */
const bidForm = reactive({ lelang_bid_harga: null });
/** Opsi tipe ronde. */
const tipeOptions = ref([]);
/** Ronde terpilih (detail). */
const selectedRonde = ref(null);
/** List ronde pada tahap detail. */
const tahapRondeRows = ref([]);
/** Submission list. */
const submissionRows = ref([]);
/** Loading aksi detail. */
const detailLoading = ref(false);
/** Dialog konfigurasi ronde. */
const showRondeForm = ref(false);
/** Dialog filter peserta. */
const showPesertaForm = ref(false);
/** Dialog submit vendor. */
const showSubmitForm = ref(false);
/** Saving flag. */
const saving = ref(false);

/** Form konfigurasi ronde. */
const rondeForm = reactive({
  bidding_ronde_id: null,
  paket_tahap_id: null,
  bidding_ronde_urutan: 1,
  bidding_ronde_label: '',
  bidding_tipe_ronde_id: null,
  bidding_ronde_wajib_dokumen: false,
  bidding_ronde_wajib_harga: false,
  bidding_ronde_ceiling_otomatis: false,
  bidding_ronde_wajib_perbaikan_harga: false,
  bidding_ronde_mulai: null,
  bidding_ronde_selesai: null,
});

/** Form peserta. */
const pesertaForm = reactive({
  vendor_id: '',
  status: 'included',
});

/** Form submit vendor. */
const submitForm = reactive({
  harga: null,
  tkdn: null,
  dokumen_jenis: '',
  dokumen_url: '',
});

/** Role vendor own-data dari summary. */
const isVendorRole = computed(() => summary.value?.role === 'vendor');

/** Counts KPI. */
const counts = computed(() => summary.value?.counts ?? { draft: 0, ongoing: 0, closed: 0, total: 0 });

/** Halaman aktif / jendela nomor paginasi. */
const currentPage = computed(() => Math.floor(first.value / limit.value) + 1);
const pageCount = computed(() => Math.max(1, Math.ceil(rondeTotal.value / limit.value)));
const pageNumbers = computed(() => {
  const size = Math.min(5, pageCount.value);
  let start = Math.max(1, currentPage.value - 2);
  if (start + size - 1 > pageCount.value) start = pageCount.value - size + 1;
  return Array.from({ length: size }, (_, i) => start + i);
});
const rangeText = computed(() =>
  rondeTotal.value === 0
    ? '0'
    : `${first.value + 1}–${Math.min(first.value + limit.value, rondeTotal.value)}`,
);
/** Opsi baris per halaman. */
const rowsOptions = computed(() => [5, 10, ...rowsPerPageOptions.filter((n) => n >= 25 && n <= 100)]);

/** Nomor urut baris (lintas halaman). */
function rowNo(index) {
  return first.value + index + 1;
}

/** Pindah halaman bernomor. */
function goPage(p) {
  if (p < 1 || p > pageCount.value) return;
  first.value = (p - 1) * limit.value;
  loadList();
}

/** Ubah baris per halaman. */
function onRowsChange() {
  first.value = 0;
  loadList();
}

/** Subjudul detail: kode · judul · urutan. */
const detailPaketDesc = computed(() => {
  const r = selectedRonde.value;
  if (!r) return '—';
  const kode = r.paket_kode ? String(r.paket_kode) : '';
  const judul = r.paket_judul ? String(r.paket_judul) : '—';
  const tahun = r.tahun_anggaran ? ` · ${r.tahun_anggaran}` : '';
  const head = kode ? `${kode} · ${judul}${tahun}` : `${judul}${tahun}`;
  return `${head} · Urutan ${r.bidding_ronde_urutan || '—'}`;
});

/** Severity Tag status ronde. */
const statusSeverity = {
  draft: 'secondary',
  ongoing: 'warn',
  closed: 'success',
};

/** Opsi status peserta. */
const pesertaStatusOptions = [
  { label: 'Included', value: 'included' },
  { label: 'Excluded', value: 'excluded' },
  { label: 'Withdrawn', value: 'withdrawn' },
];

/** Payload list: array langsung atau legacy terbungkus. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Label status ronde. */
function statusLabel(status) {
  const map = { draft: 'Draf', ongoing: 'Berjalan', closed: 'Ditutup' };
  return map[status] || status || '—';
}

/** Format tanggal singkat (DM3Y); kosong/invalid → em dash. */
function tgl(v, fmt = 'DM3Y') {
  if (v == null || v === '') return '—';
  const s = formatDate(v, fmt);
  if (!s || s === 'invalid date') return '—';
  return s;
}

/** Rentang dua tanggal (default dengan jam untuk jendela ronde). */
function tglRange(a, b, fmt = 'DM3Y_JAM') {
  const x = tgl(a, fmt);
  const y = tgl(b, fmt);
  if (x === '—' && y === '—') return '—';
  if (x === '—') return y;
  if (y === '—') return x;
  return `${x} – ${y}`;
}

/** Alias singkat untuk satu tanggal (daftar submission, dll.). */
function dt(val) {
  return tgl(val, 'DM3Y_JAM');
}

/** Format uang. */
function money(val) {
  if (val === null || val === undefined || val === '') return '—';
  try {
    return formatCurrency(Number(val));
  } catch {
    return String(val);
  }
}

/** Muat picklist tahap + tipe. */
async function loadPicklists() {
  try {
    if (can('bidding_paket_tahap_picklist')) {
      const res = await module(MODULE_ID, 'bidding', 'paket_tahap_picklist', {});
      tahapOptions.value = unwrapList(res.result).map((t) => ({
        label: `${t.paket_kode ? `${t.paket_kode} · ` : ''}${t.paket_judul || 'Paket'} — ${t.tahap_nama || 'E-Bidding'} (${statusLabel(t.paket_tahap_status)})`,
        value: t.paket_tahap_id,
      }));
      const lelangRes = await module(MODULE_ID, 'bidding', 'paket_tahap_picklist', {
        tahap_kode: 'reverse_auction',
      });
      lelangTahapOptions.value = unwrapList(lelangRes.result).map((t) => ({
        label: `${t.paket_kode ? `${t.paket_kode} · ` : ''}${t.paket_judul || 'Paket'} — ${t.tahap_nama || 'Lelang'} (${statusLabel(t.paket_tahap_status)})`,
        value: t.paket_tahap_id,
      }));
    }
  } catch {
    tahapOptions.value = [];
  }
  try {
    if (can('bidding_tipe_ronde_picklist')) {
      const res = await module(MODULE_ID, 'bidding_tipe_ronde', 'picklist', {});
      tipeOptions.value = unwrapList(res.result).map((t) => ({
        label: `${t.bidding_tipe_ronde_nama} (${t.bidding_tipe_ronde_kode})`,
        value: t.bidding_tipe_ronde_id,
      }));
    }
  } catch {
    tipeOptions.value = [];
  }
}

/** Muat ringkasan + list. */
async function boot() {
  pageError.value = '';
  loading.value = true;
  try {
    await loadPicklists();
    await loadList();
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Terapkan baris lelang ke form. */
function applyLelangForm(row) {
  if (!row) return;
  lelangForm.lelang_harga_pembuka = row.lelang_harga_pembuka != null ? Number(row.lelang_harga_pembuka) : null;
  lelangForm.lelang_harga_reserve = row.lelang_harga_reserve != null ? Number(row.lelang_harga_reserve) : null;
  lelangForm.lelang_penurunan_tipe = row.lelang_penurunan_tipe || 'nominal';
  lelangForm.lelang_penurunan_minimal = row.lelang_penurunan_minimal != null ? Number(row.lelang_penurunan_minimal) : 1;
  lelangForm.lelang_mulai = row.lelang_mulai ? new Date(row.lelang_mulai) : null;
  lelangForm.lelang_selesai_terjadwal = row.lelang_selesai_terjadwal
    ? new Date(row.lelang_selesai_terjadwal)
    : null;
  lelangForm.lelang_perpanjangan_menit = Number(row.lelang_perpanjangan_menit ?? 5);
  lelangForm.lelang_mode_visibilitas = row.lelang_mode_visibilitas || 'rank_saja';
  lelangForm.lelang_format = row.lelang_format || 'english';
}

/** Muat leaderboard lelang (polling ringan). */
async function loadLelang() {
  if (!lelangTahapId.value || !can('lelang_leaderboard')) {
    lelangState.value = null;
    return;
  }
  const res = await module(MODULE_ID, 'lelang', 'leaderboard', {
    paket_tahap_id: lelangTahapId.value,
  });
  const data = res.result ?? res;
  lelangState.value = data;
  if (data?.lelang) applyLelangForm(data.lelang);
}

/** Simpan konfigurasi lelang. */
async function saveLelang() {
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'lelang', 'konfigurasi', {
      paket_tahap_id: lelangTahapId.value,
      ...lelangForm,
      lelang_mulai: lelangForm.lelang_mulai ? new Date(lelangForm.lelang_mulai).toISOString() : null,
      lelang_selesai_terjadwal: lelangForm.lelang_selesai_terjadwal
        ? new Date(lelangForm.lelang_selesai_terjadwal).toISOString()
        : null,
    });
    toast.success(res?.message || 'Konfigurasi lelang disimpan.');
    await loadLelang();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Buka lelang. */
async function openLelang() {
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'lelang', 'buka', { paket_tahap_id: lelangTahapId.value });
    toast.success(res?.message || 'Lelang dibuka.');
    await loadLelang();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Tutup lelang. */
async function closeLelang() {
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'lelang', 'tutup', { paket_tahap_id: lelangTahapId.value });
    toast.success(res?.message || 'Lelang ditutup.');
    await loadLelang();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Submit bid vendor. */
async function submitBid() {
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'lelang_bid', 'submit', {
      paket_tahap_id: lelangTahapId.value,
      lelang_bid_harga: bidForm.lelang_bid_harga,
    });
    toast.success(res?.message || 'Bid tercatat.');
    bidForm.lelang_bid_harga = null;
    await loadLelang();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Muat data_list. */
async function loadList() {
  loading.value = true;
  pageError.value = '';
  appliedKeyword.value = keyword.value.trim();
  try {
    const page = Math.floor(first.value / limit.value) + 1;
    const res = await module(MODULE_ID, 'data', 'list', {
      page,
      limit: limit.value,
      keyword: appliedKeyword.value || undefined,
      paket_tahap_id: filterTahapId.value || undefined,
    });
    // data_list: result = rows; summary di root (normalizeModuleHandlerResult)
    summary.value = res?.summary ?? res?.result?.summary ?? summary.value;
    if (Array.isArray(res?.result)) {
      rondeRows.value = res.result;
    } else {
      rondeRows.value = unwrapList(res?.result);
    }
    rondeTotal.value = Number(res?.total ?? rondeRows.value.length);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    rondeRows.value = [];
    rondeTotal.value = 0;
  } finally {
    loading.value = false;
  }
}

/** Terapkan filter / cari (reset ke halaman 1). */
function applyFilters() {
  first.value = 0;
  loadList();
}

/** Enter di kotak cari. */
function onSearchKeydown(e) {
  if (e.key === 'Enter') applyFilters();
}

/** Hapus kata kunci. */
function clearKeyword() {
  keyword.value = '';
  applyFilters();
}

/** Buka detail ronde / tahap. */
async function openDetail(row) {
  selectedRonde.value = row;
  viewMode.value = 'detail';
  await refreshDetail();
}

/** Kembali ke list. */
function backToList() {
  viewMode.value = 'list';
  selectedRonde.value = null;
  tahapRondeRows.value = [];
  submissionRows.value = [];
  loadList();
}

/** Muat ronde tahap + submission. */
async function refreshDetail() {
  if (!selectedRonde.value?.paket_tahap_id) return;
  detailLoading.value = true;
  try {
    const res = await module(MODULE_ID, 'bidding_ronde', 'list', {
      paket_tahap_id: selectedRonde.value.paket_tahap_id,
    });
    tahapRondeRows.value = unwrapList(res.result);
    const focusId = selectedRonde.value.bidding_ronde_id;
    const found = tahapRondeRows.value.find((r) => r.bidding_ronde_id === focusId);
    if (found) selectedRonde.value = found;
    await loadSubmissions();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    detailLoading.value = false;
  }
}

/** Muat submission ronde terpilih. */
async function loadSubmissions() {
  if (!selectedRonde.value?.bidding_ronde_id || !can('bidding_submission_list')) {
    submissionRows.value = [];
    return;
  }
  try {
    const res = await module(MODULE_ID, 'bidding_submission', 'list', {
      bidding_ronde_id: selectedRonde.value.bidding_ronde_id,
    });
    submissionRows.value = unwrapList(res.result);
  } catch (e) {
    toast.error(formatUserFacingError(e));
    submissionRows.value = [];
  }
}

/** Reset form ronde. */
function resetRondeForm(base = {}) {
  rondeForm.bidding_ronde_id = base.bidding_ronde_id || null;
  rondeForm.paket_tahap_id = base.paket_tahap_id || filterTahapId.value || selectedRonde.value?.paket_tahap_id || null;
  rondeForm.bidding_ronde_urutan = Number(base.bidding_ronde_urutan || tahapRondeRows.value.length + 1 || 1);
  rondeForm.bidding_ronde_label = base.bidding_ronde_label || '';
  rondeForm.bidding_tipe_ronde_id = base.bidding_tipe_ronde_id || null;
  rondeForm.bidding_ronde_wajib_dokumen = Boolean(base.bidding_ronde_wajib_dokumen);
  rondeForm.bidding_ronde_wajib_harga = Boolean(base.bidding_ronde_wajib_harga);
  rondeForm.bidding_ronde_ceiling_otomatis = Boolean(base.bidding_ronde_ceiling_otomatis);
  rondeForm.bidding_ronde_wajib_perbaikan_harga = Boolean(base.bidding_ronde_wajib_perbaikan_harga);
  rondeForm.bidding_ronde_mulai = base.bidding_ronde_mulai ? new Date(base.bidding_ronde_mulai) : null;
  rondeForm.bidding_ronde_selesai = base.bidding_ronde_selesai ? new Date(base.bidding_ronde_selesai) : null;
}

/** Buka form tambah ronde. */
function openCreateRonde() {
  resetRondeForm({});
  showRondeForm.value = true;
}

/** Buka form edit ronde draft. */
function openEditRonde(row) {
  resetRondeForm(row);
  showRondeForm.value = true;
}

/** Simpan konfigurasi ronde. */
async function saveRonde() {
  if (!rondeForm.paket_tahap_id || !rondeForm.bidding_ronde_label || !rondeForm.bidding_tipe_ronde_id) {
    toast.warning('Lengkapi tahap, label, dan tipe ronde.');
    return;
  }
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'bidding_ronde', 'konfigurasi', {
      bidding_ronde_id: rondeForm.bidding_ronde_id || undefined,
      paket_tahap_id: rondeForm.paket_tahap_id,
      bidding_ronde_urutan: rondeForm.bidding_ronde_urutan,
      bidding_ronde_label: rondeForm.bidding_ronde_label,
      bidding_tipe_ronde_id: rondeForm.bidding_tipe_ronde_id,
      bidding_ronde_wajib_dokumen: rondeForm.bidding_ronde_wajib_dokumen,
      bidding_ronde_wajib_harga: rondeForm.bidding_ronde_wajib_harga,
      bidding_ronde_ceiling_otomatis: rondeForm.bidding_ronde_ceiling_otomatis,
      bidding_ronde_wajib_perbaikan_harga: rondeForm.bidding_ronde_wajib_perbaikan_harga,
      bidding_ronde_mulai: rondeForm.bidding_ronde_mulai
        ? rondeForm.bidding_ronde_mulai.toISOString()
        : null,
      bidding_ronde_selesai: rondeForm.bidding_ronde_selesai
        ? rondeForm.bidding_ronde_selesai.toISOString()
        : null,
    });
    toast.success(res?.message || 'Ronde disimpan.');
    showRondeForm.value = false;
    if (viewMode.value === 'detail') {
      const row = res?.result?.result ?? res?.result;
      if (row?.bidding_ronde_id) selectedRonde.value = { ...selectedRonde.value, ...row };
      await refreshDetail();
    } else {
      await loadList();
    }
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Buka ronde. */
async function bukaRonde(row) {
  const ok = await confirm({
    title: 'Buka ronde?',
    text: `Ronde "${row.bidding_ronde_label}" akan berstatus berjalan.`,
  });
  if (!ok) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'bidding_ronde', 'buka', {
      bidding_ronde_id: row.bidding_ronde_id,
    });
    toast.success(res?.message || 'Ronde dibuka.');
    selectedRonde.value = { ...row, ...(res?.result?.result ?? res?.result ?? {}) };
    await refreshDetail();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Tutup ronde. */
async function tutupRonde(row) {
  const ok = await confirm({
    title: 'Tutup ronde?',
    text: `Ronde "${row.bidding_ronde_label}" akan ditutup. Submission siap di-unseal.`,
  });
  if (!ok) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'bidding_ronde', 'tutup', {
      bidding_ronde_id: row.bidding_ronde_id,
    });
    toast.success(res?.message || 'Ronde ditutup.');
    selectedRonde.value = { ...row, ...(res?.result?.result ?? res?.result ?? {}) };
    await refreshDetail();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Buka form peserta. */
function openPesertaForm(row) {
  selectedRonde.value = row;
  pesertaForm.vendor_id = '';
  pesertaForm.status = 'included';
  showPesertaForm.value = true;
}

/** Simpan filter peserta. */
async function savePeserta() {
  if (!pesertaForm.vendor_id || !selectedRonde.value?.bidding_ronde_id) {
    toast.warning('vendor_id wajib.');
    return;
  }
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'bidding_ronde_peserta', 'filter', {
      bidding_ronde_id: selectedRonde.value.bidding_ronde_id,
      vendor_id: pesertaForm.vendor_id.trim(),
      status: pesertaForm.status,
    });
    toast.success(res?.message || 'Peserta disimpan.');
    showPesertaForm.value = false;
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Unseal submission. */
async function unsealSubmissions() {
  if (!selectedRonde.value?.bidding_ronde_id) return;
  const ok = await confirm({
    title: 'Buka (unseal) submission?',
    text: 'Harga/TKDN yang disegel akan ditampilkan untuk panitia.',
  });
  if (!ok) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'bidding_submission', 'buka', {
      bidding_ronde_id: selectedRonde.value.bidding_ronde_id,
    });
    toast.success(res?.message || 'Submission dibuka.');
    await loadSubmissions();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Buka form submit vendor. */
function openSubmitForm(row) {
  selectedRonde.value = row;
  submitForm.harga = null;
  submitForm.tkdn = null;
  submitForm.dokumen_jenis = '';
  submitForm.dokumen_url = '';
  showSubmitForm.value = true;
}

/** Kirim submission vendor. */
async function saveSubmit() {
  if (!selectedRonde.value?.bidding_ronde_id) return;
  saving.value = true;
  try {
    const dokumen = [];
    if (submitForm.dokumen_jenis && submitForm.dokumen_url) {
      dokumen.push({ jenis: submitForm.dokumen_jenis, url: submitForm.dokumen_url });
    }
    const res = await module(MODULE_ID, 'bidding_submission', 'submit', {
      bidding_ronde_id: selectedRonde.value.bidding_ronde_id,
      harga: submitForm.harga,
      tkdn: submitForm.tkdn,
      dokumen,
    });
    toast.success(res?.message || 'Penawaran terkirim.');
    showSubmitForm.value = false;
    await refreshDetail();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

onMounted(boot);
</script>

<template>
  <div class="module-stage-bidding fw-dialog-host">
    <AppPageAlert v-if="pageError" class="mb-2">{{ pageError }}</AppPageAlert>

    <!-- ── LIST ── -->
    <div v-show="viewMode === 'list'" class="pl-page">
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
          <h1 class="pl-title">{{ workArea === 'lelang' ? 'Reverse Auction' : moduleTitle }}</h1>
          <p v-if="workArea === 'lelang'" class="pl-subtitle">
            Kompetisi harga live dengan leaderboard sesuai visibilitas.
          </p>
          <p v-else-if="moduleSubtitle" class="pl-subtitle">{{ moduleSubtitle }}</p>
        </div>
        <div class="pl-head-actions flex flex-wrap align-items-center gap-2">
          <Button
            v-if="workArea === 'ronde'"
            :icon="summaryToggleIcon"
            severity="secondary"
            outlined
            size="small"
            :aria-label="summaryToggleLabel"
            :aria-pressed="showSummary"
            @click="toggleSummary"
          />
          <Button
            :label="workArea === 'lelang' ? 'Ke ronde' : 'Ke lelang'"
            icon="pi pi-sync"
            severity="secondary"
            outlined
            size="small"
            @click="workArea = workArea === 'lelang' ? 'ronde' : 'lelang'"
          />
          <Button
            icon="pi pi-refresh"
            severity="secondary"
            outlined
            size="small"
            aria-label="Muat ulang"
            :loading="loading"
            @click="workArea === 'lelang' ? loadLelang() : loadList()"
          />
          <Button
            v-if="can('bidding_ronde_konfigurasi') && !isVendorRole && workArea === 'ronde'"
            label="Tambah ronde"
            icon="pi pi-plus"
            size="small"
            class="pl-add"
            @click="openCreateRonde"
          />
        </div>
      </header>

      <!-- Lelang (area kerja sekunder) -->
      <template v-if="workArea === 'lelang'">
        <section class="pl-filters">
          <div class="pl-filter" style="min-width: 18rem; flex: 1">
            <label for="eb-lelang-tahap">Tahap Reverse Auction</label>
            <Select
              id="eb-lelang-tahap"
              v-model="lelangTahapId"
              :options="lelangTahapOptions"
              option-label="label"
              option-value="value"
              placeholder="Pilih tahap"
              show-clear
              size="small"
              class="w-full"
              @change="loadLelang"
            />
          </div>
        </section>
        <Message v-if="!lelangTahapId" severity="info" :closable="false">
          Pilih tahap Reverse Auction pada paket. Tahap ini terpisah dari ronde e-Bidding.
        </Message>
        <section v-if="lelangTahapId" class="pl-table-card">
          <p class="pl-sub" style="padding: 0.75rem 1rem 0">
            Status: {{ lelangState?.lelang?.lelang_status || 'belum dikonfigurasi' }}
            · Rank saya: {{ lelangState?.view?.rank_saya ?? '—' }}
          </p>
          <div v-if="can('lelang_konfigurasi') && !isVendorRole" class="eb-form-grid" style="padding: 0.75rem 1rem">
            <div class="eb-field">
              <label>Harga pembuka</label>
              <InputNumber v-model="lelangForm.lelang_harga_pembuka" :min="0" fluid size="small" />
            </div>
            <div class="eb-field">
              <label>Penurunan minimal</label>
              <InputNumber v-model="lelangForm.lelang_penurunan_minimal" :min="0" fluid size="small" />
            </div>
            <div class="eb-field">
              <label>Tipe penurunan</label>
              <Select
                v-model="lelangForm.lelang_penurunan_tipe"
                :options="[{ label: 'Nominal', value: 'nominal' }, { label: 'Persentase', value: 'persentase' }]"
                option-label="label"
                option-value="value"
                size="small"
                fluid
              />
            </div>
            <div class="eb-field">
              <label>Visibilitas</label>
              <Select
                v-model="lelangForm.lelang_mode_visibilitas"
                :options="[
                  { label: 'Harga penuh', value: 'harga_penuh' },
                  { label: 'Rank saja', value: 'rank_saja' },
                  { label: 'Anonim', value: 'anonim' },
                ]"
                option-label="label"
                option-value="value"
                size="small"
                fluid
              />
            </div>
            <div class="eb-field">
              <label>Mulai</label>
              <DatePicker v-model="lelangForm.lelang_mulai" show-time hour-format="24" fluid size="small" />
            </div>
            <div class="eb-field">
              <label>Selesai</label>
              <DatePicker v-model="lelangForm.lelang_selesai_terjadwal" show-time hour-format="24" fluid size="small" />
            </div>
            <div class="eb-field">
              <label>Anti-sniping (menit)</label>
              <InputNumber v-model="lelangForm.lelang_perpanjangan_menit" :min="0" fluid size="small" />
            </div>
            <div class="eb-field flex gap-2 align-items-end">
              <Button label="Simpan" size="small" :loading="saving" @click="saveLelang" />
              <Button
                v-if="lelangState?.lelang?.lelang_status === 'scheduled'"
                label="Buka"
                size="small"
                severity="success"
                @click="openLelang"
              />
              <Button
                v-if="lelangState?.lelang?.lelang_status === 'ongoing'"
                label="Tutup"
                size="small"
                severity="danger"
                @click="closeLelang"
              />
            </div>
          </div>
          <div v-if="isVendorRole && lelangState?.lelang?.lelang_status === 'ongoing'" class="eb-toolbar" style="padding: 0 1rem 0.75rem">
            <InputNumber v-model="bidForm.lelang_bid_harga" :min="0" placeholder="Harga bid" size="small" />
            <Button label="Kirim bid" size="small" :loading="saving" @click="submitBid" />
          </div>
          <div class="pl-table-scroll">
            <DataTable :value="lelangState?.view?.bids || []" class="pl-table" scrollable>
              <template #empty>
                <div class="pl-empty">
                  <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
                  <p>Belum ada bid.</p>
                </div>
              </template>
              <Column field="lelang_bid_rank" header="Rank" style="width: 5rem" />
              <Column field="vendor_id" header="Penyedia" />
              <Column header="Harga">
                <template #body="{ data }">{{ money(data.lelang_bid_harga) }}</template>
              </Column>
            </DataTable>
          </div>
        </section>
      </template>

      <!-- Ronde e-Bidding -->
      <template v-else>
        <section v-if="showSummary" class="pl-kpis" aria-label="Ringkasan">
          <article class="pl-kpi">
            <span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-list" aria-hidden="true"></i></span>
            <div><span class="pl-kpi-label">Total</span><strong class="pl-kpi-value">{{ counts.total }}</strong></div>
          </article>
          <article class="pl-kpi">
            <span class="pl-kpi-icon pl-kpi-icon--orange"><i class="pi pi-file-edit" aria-hidden="true"></i></span>
            <div><span class="pl-kpi-label">Draf</span><strong class="pl-kpi-value">{{ counts.draft }}</strong></div>
          </article>
          <article class="pl-kpi">
            <span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-play-circle" aria-hidden="true"></i></span>
            <div><span class="pl-kpi-label">Berjalan</span><strong class="pl-kpi-value">{{ counts.ongoing }}</strong></div>
          </article>
          <article class="pl-kpi">
            <span class="pl-kpi-icon pl-kpi-icon--green"><i class="pi pi-check-circle" aria-hidden="true"></i></span>
            <div><span class="pl-kpi-label">Ditutup</span><strong class="pl-kpi-value">{{ counts.closed }}</strong></div>
          </article>
        </section>

        <section class="pl-filters">
          <div v-if="!isVendorRole && tahapOptions.length" class="pl-filter">
            <label for="eb-f-tahap">Tahap</label>
            <Select
              id="eb-f-tahap"
              v-model="filterTahapId"
              :options="tahapOptions"
              option-label="label"
              option-value="value"
              placeholder="Semua tahap"
              show-clear
              size="small"
              class="w-full"
              @change="applyFilters"
            />
          </div>
          <div class="pl-search">
            <i class="pi pi-search" aria-hidden="true"></i>
            <input
              v-model="keyword"
              type="text"
              placeholder="Cari label / paket…"
              aria-label="Cari label atau paket"
              @keydown="onSearchKeydown"
            />
            <button v-if="keyword" type="button" class="pl-search-clear" aria-label="Hapus kata kunci" @click="clearKeyword">
              <i class="pi pi-times" aria-hidden="true"></i>
            </button>
          </div>
        </section>

        <section class="pl-table-card">
          <div class="pl-table-scroll">
            <DataTable
              :value="rondeRows"
              :loading="loading"
              data-key="bidding_ronde_id"
              lazy
              class="pl-table"
              scrollable
              scroll-height="flex"
            >
              <template #empty>
                <div class="pl-empty">
                  <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
                  <p>Belum ada data ronde bidding.</p>
                </div>
              </template>
              <Column header="No" style="width: 3.25rem" header-class="text-center" body-class="text-center">
                <template #body="{ index }">
                  <span class="pl-row-no">{{ rowNo(index) }}</span>
                </template>
              </Column>
              <Column header="Label" style="min-width: 10rem">
                <template #body="{ data }">
                  <button type="button" class="pl-link" @click="openDetail(data)">
                    {{ data.bidding_ronde_label || '—' }}
                  </button>
                  <span class="pl-sub">Urutan {{ data.bidding_ronde_urutan || '—' }}</span>
                </template>
              </Column>
              <Column header="Paket" style="min-width: 15rem">
                <template #body="{ data }">
                  <div class="pl-paket-cell">
                    <button type="button" class="pl-link" @click="openDetail(data)">
                      {{ data.paket_judul || '—' }}
                    </button>
                    <span class="pl-sub">
                      {{ data.paket_kode || '—' }}
                      <template v-if="data.tahun_anggaran"> · {{ data.tahun_anggaran }}</template>
                    </span>
                  </div>
                </template>
              </Column>
              <Column header="Tipe" style="min-width: 9rem">
                <template #body="{ data }">
                  {{ data.bidding_tipe_ronde_nama || data.bidding_tipe_ronde_kode || '—' }}
                </template>
              </Column>
              <Column header="Status" style="min-width: 8rem">
                <template #body="{ data }">
                  <Tag
                    :value="statusLabel(data.bidding_ronde_status)"
                    :severity="statusSeverity[data.bidding_ronde_status] || 'secondary'"
                  />
                </template>
              </Column>
              <Column header="Jadwal" style="min-width: 14rem">
                <template #body="{ data }">
                  {{ tglRange(data.bidding_ronde_mulai, data.bidding_ronde_selesai) }}
                </template>
              </Column>
              <Column header="Aksi" style="width: 8rem">
                <template #body="{ data }">
                  <div class="pl-actions">
                    <button type="button" class="pl-icon-btn" aria-label="Lihat detail" @click="openDetail(data)">
                      <i class="pi pi-eye" aria-hidden="true"></i>
                    </button>
                    <button
                      v-if="isVendorRole && data.bidding_ronde_status === 'ongoing' && can('bidding_submission_submit')"
                      type="button"
                      class="pl-icon-btn"
                      aria-label="Kirim penawaran"
                      @click="openSubmitForm(data)"
                    >
                      <i class="pi pi-send" aria-hidden="true"></i>
                    </button>
                  </div>
                </template>
              </Column>
            </DataTable>
          </div>
          <footer class="pl-pager">
            <div class="pl-pager-left">
              <span>Baris per halaman</span>
              <Select v-model="limit" :options="rowsOptions" size="small" class="pl-pager-select" aria-label="Baris per halaman" @change="onRowsChange" />
              <span>{{ rangeText }} dari <strong>{{ rondeTotal }}</strong> ronde</span>
            </div>
            <nav class="pl-pager-right" aria-label="Navigasi halaman">
              <button type="button" class="pl-page-btn" :disabled="currentPage <= 1" aria-label="Halaman sebelumnya" @click="goPage(currentPage - 1)">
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
              <button type="button" class="pl-page-btn" :disabled="currentPage >= pageCount" aria-label="Halaman berikutnya" @click="goPage(currentPage + 1)">
                <i class="pi pi-angle-right" aria-hidden="true"></i>
              </button>
            </nav>
          </footer>
        </section>
      </template>
    </div>

    <!-- ── DETAIL ── -->
    <div v-if="viewMode === 'detail'" class="pl-page">
      <nav class="pl-crumbs" aria-label="Breadcrumb">
        <i class="pi pi-home" aria-hidden="true"></i>
        <template v-if="breadcrumbGroup">
          <i class="pi pi-angle-right" aria-hidden="true"></i>
          <span>{{ breadcrumbGroup }}</span>
        </template>
        <span class="pl-crumbs-sep">/</span>
        <button type="button" class="pl-crumb-link" @click="backToList">{{ breadcrumbCurrent }}</button>
        <span class="pl-crumbs-sep">/</span>
        <strong>Detail</strong>
      </nav>

      <section class="pl-d-card pl-d-hero">
        <div class="pl-d-hero-main">
          <span class="pl-d-hero-icon" aria-hidden="true"><i class="pi pi-bolt"></i></span>
          <div class="min-w-0">
            <h1 class="pl-d-title">{{ selectedRonde?.bidding_ronde_label || 'Detail ronde' }}</h1>
            <p class="pl-d-kode">{{ detailPaketDesc }}</p>
            <div class="pl-d-sub flex align-items-center gap-2 flex-wrap">
              <Tag
                :value="statusLabel(selectedRonde?.bidding_ronde_status)"
                :severity="statusSeverity[selectedRonde?.bidding_ronde_status] || 'secondary'"
              />
              <span>{{ selectedRonde?.bidding_tipe_ronde_nama || '—' }}</span>
            </div>
          </div>
        </div>
        <div class="pl-d-hero-side">
          <div class="pl-d-actions">
            <Button label="Kembali" icon="pi pi-arrow-left" severity="secondary" outlined size="small" @click="backToList" />
            <Button
              v-if="can('bidding_ronde_konfigurasi') && !isVendorRole"
              label="Tambah ronde"
              icon="pi pi-plus"
              size="small"
              @click="openCreateRonde"
            />
          </div>
        </div>
      </section>

      <p class="pl-sub" style="margin: 0">
        Jendela: {{ tglRange(selectedRonde?.bidding_ronde_mulai, selectedRonde?.bidding_ronde_selesai) }}
      </p>

      <Message v-if="isVendorRole" severity="info" :closable="false">
        Kirim penawaran pada ronde yang sedang berjalan. Harga disegel sampai panitia membuka submission.
      </Message>

      <section class="pl-table-card">
        <h3 class="eb-section-title" style="padding: 0.75rem 1rem 0; margin: 0">Ronde pada tahap</h3>
        <div class="pl-table-scroll">
          <DataTable :value="tahapRondeRows" :loading="detailLoading" data-key="bidding_ronde_id" class="pl-table" scrollable>
            <Column field="bidding_ronde_urutan" header="No" style="width: 3.25rem" header-class="text-center" body-class="text-center" />
            <Column field="bidding_ronde_label" header="Label" />
            <Column header="Status">
              <template #body="{ data }">
                <Tag
                  :value="statusLabel(data.bidding_ronde_status)"
                  :severity="statusSeverity[data.bidding_ronde_status] || 'secondary'"
                />
              </template>
            </Column>
            <Column header="Flag">
              <template #body="{ data }">
                <span v-if="data.bidding_ronde_wajib_dokumen">Dok </span>
                <span v-if="data.bidding_ronde_wajib_harga">Harga </span>
                <span v-if="data.bidding_ronde_ceiling_otomatis">Ceiling </span>
                <span v-if="data.bidding_ronde_wajib_perbaikan_harga">Perbaikan</span>
                <span v-if="!data.bidding_ronde_wajib_dokumen && !data.bidding_ronde_wajib_harga">—</span>
              </template>
            </Column>
            <Column header="Aksi" style="min-width: 12rem">
              <template #body="{ data }">
                <div class="pl-actions">
                  <button
                    v-if="!isVendorRole && data.bidding_ronde_status === 'draft' && can('bidding_ronde_konfigurasi')"
                    type="button"
                    class="pl-icon-btn"
                    aria-label="Ubah"
                    @click="openEditRonde(data)"
                  >
                    <i class="pi pi-pencil" aria-hidden="true"></i>
                  </button>
                  <button
                    v-if="!isVendorRole && data.bidding_ronde_status === 'draft' && can('bidding_ronde_buka')"
                    type="button"
                    class="pl-icon-btn"
                    aria-label="Buka"
                    @click="bukaRonde(data)"
                  >
                    <i class="pi pi-play" aria-hidden="true"></i>
                  </button>
                  <button
                    v-if="!isVendorRole && data.bidding_ronde_status === 'ongoing' && can('bidding_ronde_tutup')"
                    type="button"
                    class="pl-icon-btn"
                    aria-label="Tutup"
                    @click="tutupRonde(data)"
                  >
                    <i class="pi pi-stop" aria-hidden="true"></i>
                  </button>
                  <button
                    v-if="!isVendorRole && can('bidding_ronde_peserta_filter') && data.bidding_ronde_status !== 'closed'"
                    type="button"
                    class="pl-icon-btn"
                    aria-label="Peserta"
                    @click="openPesertaForm(data)"
                  >
                    <i class="pi pi-users" aria-hidden="true"></i>
                  </button>
                  <button
                    v-if="isVendorRole && data.bidding_ronde_status === 'ongoing' && can('bidding_submission_submit')"
                    type="button"
                    class="pl-icon-btn"
                    aria-label="Submit"
                    @click="openSubmitForm(data)"
                  >
                    <i class="pi pi-send" aria-hidden="true"></i>
                  </button>
                  <button
                    type="button"
                    class="pl-icon-btn"
                    aria-label="Pilih"
                    @click="selectedRonde = data; loadSubmissions()"
                  >
                    <i class="pi pi-eye" aria-hidden="true"></i>
                  </button>
                </div>
              </template>
            </Column>
          </DataTable>
        </div>
      </section>

      <section class="pl-table-card">
        <div class="flex align-items-center justify-content-between" style="padding: 0.75rem 1rem 0">
          <h3 class="eb-section-title" style="margin: 0">Submission</h3>
          <Button
            v-if="!isVendorRole && selectedRonde?.bidding_ronde_status === 'closed' && can('bidding_submission_buka')"
            label="Unseal"
            icon="pi pi-lock-open"
            size="small"
            :loading="saving"
            @click="unsealSubmissions"
          />
        </div>
        <div class="pl-table-scroll">
          <DataTable :value="submissionRows" data-key="bidding_submission_id" class="pl-table" scrollable>
            <template #empty>
              <div class="pl-empty">
                <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
                <p>Belum ada submission.</p>
              </div>
            </template>
            <Column field="vendor_nama" header="Penyedia">
              <template #body="{ data }">{{ data.vendor_nama || data.vendor_id || '—' }}</template>
            </Column>
            <Column header="Harga">
              <template #body="{ data }">
                {{ data.bidding_submission_disegel && !isVendorRole ? '••••' : money(data.bidding_submission_harga) }}
              </template>
            </Column>
            <Column header="TKDN">
              <template #body="{ data }">
                {{ data.bidding_submission_disegel && !isVendorRole ? '••••' : (data.bidding_submission_tkdn ?? '—') }}
              </template>
            </Column>
            <Column header="Disegel">
              <template #body="{ data }">
                <Tag :value="data.bidding_submission_disegel ? 'Ya' : 'Tidak'" :severity="data.bidding_submission_disegel ? 'warn' : 'success'" />
              </template>
            </Column>
            <Column header="Dikirim">
              <template #body="{ data }">{{ dt(data.bidding_submission_dikirim_pada) }}</template>
            </Column>
          </DataTable>
        </div>
      </section>
    </div>

    <!-- Modal konfigurasi ronde -->
    <AppModalDialog
      v-model:visible="showRondeForm"
      variant="primary"
      icon="pi pi-cog"
      :title="rondeForm.bidding_ronde_id ? 'Ubah ronde' : 'Tambah ronde'"
      subtitle="Konfigurasi data-driven — bukan enum hardcoded"
      size="form"
      maximizable
    >
      <div class="eb-form-grid">
        <div class="eb-field eb-field-full">
          <label>Tahap e-Bidding</label>
          <Select
            v-model="rondeForm.paket_tahap_id"
            :options="tahapOptions"
            option-label="label"
            option-value="value"
            placeholder="Pilih tahap"
            :disabled="Boolean(rondeForm.bidding_ronde_id)"
          />
        </div>
        <div class="eb-field">
          <label>Urutan</label>
          <InputNumber v-model="rondeForm.bidding_ronde_urutan" :min="1" show-buttons />
        </div>
        <div class="eb-field">
          <label>Tipe ronde</label>
          <Select
            v-model="rondeForm.bidding_tipe_ronde_id"
            :options="tipeOptions"
            option-label="label"
            option-value="value"
            placeholder="Pilih tipe"
          />
        </div>
        <div class="eb-field eb-field-full">
          <label>Label</label>
          <InputText v-model="rondeForm.bidding_ronde_label" placeholder="Mis. RFI / RFP / RFQ / BAFO" />
        </div>
        <div class="eb-field">
          <label>Mulai</label>
          <DatePicker v-model="rondeForm.bidding_ronde_mulai" show-time hour-format="24" fluid />
        </div>
        <div class="eb-field">
          <label>Selesai</label>
          <DatePicker v-model="rondeForm.bidding_ronde_selesai" show-time hour-format="24" fluid />
        </div>
        <div class="eb-field">
          <label class="flex align-items-center gap-2">
            <Checkbox v-model="rondeForm.bidding_ronde_wajib_dokumen" :binary="true" />
            Wajib dokumen
          </label>
        </div>
        <div class="eb-field">
          <label class="flex align-items-center gap-2">
            <Checkbox v-model="rondeForm.bidding_ronde_wajib_harga" :binary="true" />
            Wajib harga
          </label>
        </div>
        <div class="eb-field">
          <label class="flex align-items-center gap-2">
            <Checkbox v-model="rondeForm.bidding_ronde_ceiling_otomatis" :binary="true" />
            Ceiling otomatis
          </label>
        </div>
        <div class="eb-field">
          <label class="flex align-items-center gap-2">
            <Checkbox v-model="rondeForm.bidding_ronde_wajib_perbaikan_harga" :binary="true" />
            Wajib perbaikan harga
          </label>
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showRondeForm = false" />
        <Button label="Simpan" icon="pi pi-check" :loading="saving" @click="saveRonde" />
      </template>
    </AppModalDialog>

    <!-- Modal peserta -->
    <AppModalDialog
      v-model:visible="showPesertaForm"
      variant="info"
      icon="pi pi-users"
      title="Filter peserta"
      subtitle="Include / exclude / withdrawn per vendor"
      size="md"
    >
      <div class="eb-form-grid">
        <div class="eb-field eb-field-full">
          <label>Vendor ID (UUID)</label>
          <InputText v-model="pesertaForm.vendor_id" placeholder="UUID vendor" />
        </div>
        <div class="eb-field eb-field-full">
          <label>Status</label>
          <Select
            v-model="pesertaForm.status"
            :options="pesertaStatusOptions"
            option-label="label"
            option-value="value"
          />
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showPesertaForm = false" />
        <Button label="Simpan" icon="pi pi-check" :loading="saving" @click="savePeserta" />
      </template>
    </AppModalDialog>

    <!-- Modal submit vendor -->
    <AppModalDialog
      v-model:visible="showSubmitForm"
      variant="primary"
      icon="pi pi-send"
      title="Kirim penawaran"
      subtitle="Harga disegel sampai ronde ditutup dan di-unseal"
      size="form"
    >
      <div class="eb-form-grid">
        <div class="eb-field">
          <label>Harga</label>
          <InputNumber v-model="submitForm.harga" mode="currency" currency="IDR" locale="id-ID" :min="0" />
        </div>
        <div class="eb-field">
          <label>TKDN (%)</label>
          <InputNumber v-model="submitForm.tkdn" :min="0" :max="100" suffix=" %" />
        </div>
        <div class="eb-field">
          <label>Jenis dokumen</label>
          <InputText v-model="submitForm.dokumen_jenis" placeholder="Mis. teknis" />
        </div>
        <div class="eb-field">
          <label>URL dokumen</label>
          <Textarea v-model="submitForm.dokumen_url" rows="2" auto-resize />
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showSubmitForm = false" />
        <Button label="Kirim" icon="pi pi-send" :loading="saving" @click="saveSubmit" />
      </template>
    </AppModalDialog>
  </div>
</template>
