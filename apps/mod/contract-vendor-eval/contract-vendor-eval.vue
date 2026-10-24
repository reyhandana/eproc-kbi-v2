<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, reactive, ref } from 'vue';
import Button from 'primevue/button';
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
import { KIND_LABEL } from './components/evalStatus.js';
import { previewReviewTotal, validateReviewForSave } from './form-rules';
import './contract-vendor-eval.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'contract-vendor-eval';

/** Dispatcher API, hak akses, dan umpan balik layar. */
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { formatUserFacingError, formatDate } = useUtils();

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
/** Sedang memuat daftar. */
const loading = ref(false);
/** Sedang menyimpan. */
const saving = ref(false);
/** Baris penilaian. */
const rows = ref([]);
/** Total sesuai filter status. */
const total = ref(0);
/** Halaman daftar. */
const page = ref(1);
/** Baris per halaman. */
const limit = ref(20);
/** Kata kunci yang diketik. */
const keyword = ref('');
/** Kata kunci yang sudah dipakai query. */
const appliedKeyword = ref('');
/** Filter status; kosong = semua. */
const filterStatus = ref('');
/** Filter jenis; kosong = semua. */
const filterJenis = ref('');
/** Kontrak dari tab hub. */
const contractId = ref('');
/** Judul kontrak dari payload tab. */
const contractTitle = ref('');
/** Urutan kolom yang diminta server. */
const sortField = ref('created_at');
/** Arah urutan asc/desc. */
const sortOrder = ref('desc');
/** Ringkasan hitungan status. */
const summary = ref({});
/** Indikator aktif organisasi. */
const criteria = ref([]);
/** Dialog isian indikator. */
const showForm = ref(false);
/** Pesan galat di dalam dialog. */
const formError = ref('');
/** Rekap penyedia pada baris yang dipilih. */
const vendorSummary = ref(null);

/** Form penilaian. */
const form = reactive({
  vendor_performance_review_id: '',
  contract_id: '',
  review_jenis: 'final',
  periode_mulai: null,
  periode_selesai: null,
  score_scale: '0-100',
  nilai_lulus: 70,
  catatan: '',
  bukti: '',
  revision_reason: '',
  status: 'draft',
  scores: [],
});

/** Pilihan status daftar. */
const statusOptions = [
  { label: 'Draf', value: 'draft' },
  { label: 'Diajukan', value: 'submitted' },
  { label: 'Ditinjau', value: 'under_review' },
  { label: 'Disetujui', value: 'approved' },
  { label: 'Final', value: 'finalized' },
];

/** Pilihan jenis penilaian. */
const kindOptions = [
  { label: 'Per tonggak', value: 'milestone' },
  { label: 'Berkala', value: 'periodic' },
  { label: 'Final', value: 'final' },
];

/** Pilihan skala nilai. */
const scaleOptions = [
  { label: '0–100', value: '0-100' },
  { label: '1–5', value: '1-5' },
];

/** Pilihan jumlah baris. */
const limitOptions = [10, 20, 50];

// ============================================================
// COMPUTED
// ============================================================
/** Boleh mengisi dan mengajukan. */
const canEdit = computed(() => can('review_upsert'));
/** Boleh mengajukan draf. */
const canSubmit = computed(() => can('review_submit'));
/** Boleh meninjau atau menyetujui. */
const canApprove = computed(() => can('review_approve'));
/** Boleh mengunci final. */
const canFinalize = computed(() => can('review_finalize'));
/** Hitungan kartu ringkasan. */
const counts = computed(() => summary.value.status_counts ?? {});
/** Jumlah halaman. */
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / limit.value) || 1));
/** Rentang baris yang sedang tampil. */
const rowRange = computed(() => {
  if (!total.value) return '0 dari 0';
  const start = (page.value - 1) * limit.value + 1;
  const end = Math.min(page.value * limit.value, total.value);
  return `${start}–${end} dari ${total.value}`;
});
/** Nomor halaman pada jendela lima. */
const pageButtons = computed(() => {
  const start = Math.max(1, Math.min(page.value - 2, pageCount.value - 4));
  const end = Math.min(pageCount.value, start + 4);
  return Array.from({ length: end - start + 1 }, (_, index) => start + index);
});
/** Total berbobot yang sedang diisi. */
const liveTotal = computed(() => previewReviewTotal(form));
/** Indikator yang nilainya sudah terisi. */
const filledCount = computed(() => form.scores.filter((row) => row.nilai != null && row.nilai !== '').length);
/** Batas atas isian sesuai skala. */
const scoreMax = computed(() => (form.score_scale === '1-5' ? 5 : 100));
/** Batas bawah isian sesuai skala. */
const scoreMin = computed(() => (form.score_scale === '1-5' ? 1 : 0));

// ============================================================
// HELPERS
// ============================================================
/** Payload result: array langsung atau legacy terbungkus. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Tanggal form menjadi YYYY-MM-DD lokal. */
function toIso(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${value.getFullYear()}-${month}-${day}`;
  }
  return String(value ?? '').trim().slice(0, 10);
}

/** Tanggal tampilan atau strip. */
function tgl(value) {
  return value ? formatDate(value, 'DMY') : '—';
}

/** Tanggal tersimpan menjadi Date lokal untuk DatePicker. */
function parseDay(value) {
  if (!value) return null;
  const [year, month, day] = String(value).slice(0, 10).split('-').map(Number);
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day);
}

/** Label jenis penilaian. */
function kindLabel(value) {
  return KIND_LABEL[value] || '—';
}

/** Kosongkan isian indikator dari katalog aktif. */
function blankScores() {
  return criteria.value.map((row) => ({
    criterion_id: row.vendor_performance_criterion_id,
    nama: row.criterion_nama,
    bobot: Number(row.criterion_bobot),
    nilai: null,
    catatan: '',
  }));
}

// ============================================================
// METHODS
// ============================================================
/** Muat daftar penilaian. */
async function load() {
  loading.value = true;
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'review', 'list', {
      page: page.value,
      limit: limit.value,
      keyword: appliedKeyword.value || undefined,
      review_status: filterStatus.value || undefined,
      review_jenis: filterJenis.value || undefined,
      contract_id: contractId.value || undefined,
      sort_field: sortField.value,
      sort_order: sortOrder.value,
    });
    rows.value = unwrapList(res.result);
    total.value = Number(res.total ?? 0);
    summary.value = res.summary ?? {};
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Muat indikator. Gagal diam-diam bila tabel belum ada; daftar yang menampilkan galat. */
async function loadCriteria() {
  try {
    const res = await module(MODULE_ID, 'criterion', 'list', {});
    criteria.value = unwrapList(res.result);
  } catch (e) {
    criteria.value = [];
    if (!pageError.value) pageError.value = formatUserFacingError(e);
  }
}

/** Terapkan kata kunci. */
function applyKeyword() {
  appliedKeyword.value = keyword.value.trim();
  page.value = 1;
  load();
}

/** Ganti filter daftar. */
function applyFilter() {
  page.value = 1;
  load();
}

/** Ganti jumlah baris. */
function changeLimit() {
  page.value = 1;
  load();
}

/** Urutan dari DataTable. */
function onSort(event) {
  sortField.value = event.sortField || 'created_at';
  sortOrder.value = event.sortOrder === -1 ? 'desc' : 'asc';
  page.value = 1;
  load();
}

/** Pindah halaman. */
function goPage(next) {
  page.value = next;
  load();
}

/** Buka form baru pada kontrak tab ini. */
function openCreate() {
  formError.value = '';
  form.vendor_performance_review_id = '';
  form.contract_id = contractId.value;
  form.review_jenis = 'final';
  form.periode_mulai = null;
  form.periode_selesai = null;
  form.score_scale = '0-100';
  form.nilai_lulus = 70;
  form.catatan = '';
  form.bukti = '';
  form.revision_reason = '';
  form.status = 'draft';
  form.scores = blankScores();
  showForm.value = true;
}

/** Buka draf atau revisi final. */
function openEdit(row) {
  formError.value = '';
  form.vendor_performance_review_id = row.vendor_performance_review_id;
  form.contract_id = row.contract_id;
  form.review_jenis = row.review_jenis || 'final';
  form.periode_mulai = parseDay(row.review_periode_mulai);
  form.periode_selesai = parseDay(row.review_periode_selesai);
  form.score_scale = row.score_scale || '0-100';
  form.nilai_lulus = row.nilai_lulus ?? 70;
  form.catatan = row.review_catatan || '';
  form.bukti = row.review_bukti || '';
  form.revision_reason = '';
  form.status = row.review_status;
  const saved = new Map((row.scores ?? []).map((score) => [score.vendor_performance_criterion_id, score]));
  const base = criteria.value.length
    ? criteria.value
    : (row.scores ?? []).map((score) => ({
      vendor_performance_criterion_id: score.vendor_performance_criterion_id,
      criterion_nama: score.criterion_nama,
      criterion_bobot: score.bobot,
    }));
  form.scores = base.map((item) => {
    const score = saved.get(item.vendor_performance_criterion_id);
    return {
      criterion_id: item.vendor_performance_criterion_id,
      nama: item.criterion_nama || score?.criterion_nama,
      bobot: Number(score?.bobot ?? item.criterion_bobot),
      nilai: score?.nilai ?? null,
      catatan: score?.catatan || '',
    };
  });
  showForm.value = true;
}

/** Simpan draf atau revisi. Tidak menonaktifkan penyedia. */
async function saveForm() {
  formError.value = '';
  const invalid = validateReviewForSave({
    ...form,
    periode_mulai: toIso(form.periode_mulai),
    periode_selesai: toIso(form.periode_selesai),
  });
  if (invalid) {
    formError.value = invalid;
    return;
  }
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'review', 'upsert', {
      vendor_performance_review_id: form.vendor_performance_review_id || undefined,
      contract_id: form.contract_id,
      review_jenis: form.review_jenis,
      periode_mulai: toIso(form.periode_mulai) || undefined,
      periode_selesai: toIso(form.periode_selesai) || undefined,
      score_scale: form.score_scale,
      nilai_lulus: form.nilai_lulus,
      catatan: form.catatan,
      bukti: form.bukti,
      revision_reason: form.revision_reason || undefined,
      scores: form.scores.map((row) => ({
        criterion_id: row.criterion_id,
        nilai: row.nilai,
        catatan: row.catatan,
      })),
    });
    toast.success(res.message || 'Penilaian disimpan.');
    showForm.value = false;
    await load();
  } catch (e) {
    formError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Jalankan ajuan, tinjau, setujui, atau kunci. */
async function runStep(row, action, extra = {}) {
  saving.value = true;
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'review', action, {
      vendor_performance_review_id: row.vendor_performance_review_id,
      ...extra,
    });
    toast.success(res.message || 'Status penilaian diperbarui.');
    await load();
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Rekap final penyedia pada baris ini. Nilai rendah tidak memblokir. */
async function loadVendorSummary(row) {
  vendorSummary.value = null;
  if (!row?.vendor_id || !can('vendor_score_summary')) return;
  try {
    const res = await module(MODULE_ID, 'vendor', 'score_summary', { vendor_id: row.vendor_id });
    vendorSummary.value = res.result ?? null;
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  }
}

// ============================================================
// LIFECYCLE
// ============================================================
/** Konteks kontrak dari hub, lalu indikator dan daftar. */
onMounted(async () => {
  contractId.value = String(props.payload?.contract_id ?? '');
  contractTitle.value = String(props.payload?.title ?? '');
  await loadCriteria();
  await load();
});
</script>

<template>
  <div class="module-contract-vendor-eval">
    <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
    <div class="cve-page">
      <nav class="cve-crumbs" aria-label="Breadcrumb">
        <span>Contract Management</span>
        <i class="pi pi-angle-right" aria-hidden="true"></i>
        <strong>Evaluasi</strong>
      </nav>

      <header class="cve-head">
        <div>
          <h1 class="cve-title">Evaluasi Kinerja Vendor</h1>
          <p class="cve-sub">{{ contractTitle || 'Nilai berbobot per kontrak. Penilaian final dikunci dan tidak menonaktifkan penyedia.' }}</p>
        </div>
        <div class="cve-actions">
          <Button
            :label="summaryToggleLabel"
            :icon="summaryToggleIcon"
            severity="secondary"
            outlined
            size="small"
            @click="toggleSummary"
          />
          <Button
            v-if="canEdit && contractId"
            label="Buat penilaian"
            icon="pi pi-plus"
            size="small"
            @click="openCreate"
          />
        </div>
      </header>

      <p v-if="!contractId" class="cve-hint">Buka dari detail kontrak untuk membuat penilaian baru. Daftar di bawah menampilkan penilaian dalam lingkup Anda.</p>

      <section v-if="showSummary" class="cve-kpis" aria-label="Ringkasan">
        <article class="cve-kpi">
          <span class="cve-kpi-icon cve-kpi-icon--blue"><i class="pi pi-file" aria-hidden="true"></i></span>
          <div><small>Draf</small><strong>{{ counts.draft ?? 0 }}</strong></div>
        </article>
        <article class="cve-kpi">
          <span class="cve-kpi-icon cve-kpi-icon--orange"><i class="pi pi-send" aria-hidden="true"></i></span>
          <div><small>Menunggu</small><strong>{{ (counts.submitted ?? 0) + (counts.under_review ?? 0) }}</strong></div>
        </article>
        <article class="cve-kpi">
          <span class="cve-kpi-icon cve-kpi-icon--green"><i class="pi pi-check" aria-hidden="true"></i></span>
          <div><small>Disetujui</small><strong>{{ counts.approved ?? 0 }}</strong></div>
        </article>
        <article class="cve-kpi">
          <span class="cve-kpi-icon cve-kpi-icon--blue"><i class="pi pi-lock" aria-hidden="true"></i></span>
          <div><small>Final</small><strong>{{ counts.finalized ?? 0 }}</strong></div>
        </article>
      </section>

      <section class="cve-card">
        <div class="cve-filters">
          <div class="cve-field">
            <label for="cve-jenis">Jenis</label>
            <Select
              id="cve-jenis"
              v-model="filterJenis"
              :options="kindOptions"
              option-label="label"
              option-value="value"
              placeholder="Semua jenis"
              show-clear
              size="small"
              @update:model-value="applyFilter"
            />
          </div>
          <div class="cve-field">
            <label for="cve-status">Status</label>
            <Select
              id="cve-status"
              v-model="filterStatus"
              :options="statusOptions"
              option-label="label"
              option-value="value"
              placeholder="Semua status"
              show-clear
              size="small"
              @update:model-value="applyFilter"
            />
          </div>
          <div class="cve-field" style="flex: 1">
            <label for="cve-q">Cari</label>
            <IconField>
              <InputIcon class="pi pi-search" />
              <InputText id="cve-q" v-model="keyword" size="small" placeholder="Nomor atau judul kontrak" @keyup.enter="applyKeyword" />
            </IconField>
          </div>
          <Button icon="pi pi-refresh" severity="secondary" outlined size="small" aria-label="Muat ulang" @click="load" />
        </div>
      </section>

      <section class="cve-card">
        <div class="cve-table-scroll">
          <DataTable
            :value="rows"
            :loading="loading"
            lazy
            removable-sort
            data-key="vendor_performance_review_id"
            size="small"
            :sort-field="sortField"
            :sort-order="sortOrder === 'desc' ? -1 : 1"
            @sort="onSort"
          >
            <Column field="jenis" header="Penilaian" sortable>
              <template #body="{ data }">
                <strong>{{ kindLabel(data.review_jenis) }}</strong>
                <div class="cve-muted">{{ data.contract_title || data.contract_nomor || 'Kontrak' }}</div>
              </template>
            </Column>
            <Column header="Penyedia">
              <template #body="{ data }">{{ data.vendor_nama || '—' }}</template>
            </Column>
            <Column field="periode" header="Periode" sortable>
              <template #body="{ data }">{{ tgl(data.review_periode_mulai) }} – {{ tgl(data.review_periode_selesai) }}</template>
            </Column>
            <Column field="total" header="Nilai" sortable>
              <template #body="{ data }">{{ data.total_score == null ? '—' : data.total_score }}</template>
            </Column>
            <Column field="status" header="Status" sortable>
              <template #body="{ data }"><RefStatusTag :status="data.review_status" /></template>
            </Column>
            <Column header="Aksi">
              <template #body="{ data }">
                <div class="cve-row-actions">
                  <Button
                    v-if="canEdit && (data.review_status === 'draft' || data.review_status === 'finalized')"
                    icon="pi pi-pencil"
                    severity="secondary"
                    text
                    size="small"
                    aria-label="Ubah penilaian"
                    @click="openEdit(data)"
                  />
                  <Button
                    v-if="canSubmit && data.review_status === 'draft'"
                    icon="pi pi-send"
                    text
                    size="small"
                    aria-label="Ajukan penilaian"
                    @click="runStep(data, 'submit')"
                  />
                  <Button
                    v-if="canApprove && data.review_status === 'submitted'"
                    icon="pi pi-eye"
                    text
                    size="small"
                    aria-label="Tandai ditinjau"
                    @click="runStep(data, 'approve', { mode: 'tinjau' })"
                  />
                  <Button
                    v-if="canApprove && (data.review_status === 'submitted' || data.review_status === 'under_review')"
                    icon="pi pi-check"
                    text
                    size="small"
                    aria-label="Setujui penilaian"
                    @click="runStep(data, 'approve', { mode: 'setujui' })"
                  />
                  <Button
                    v-if="canFinalize && data.review_status === 'approved'"
                    icon="pi pi-lock"
                    text
                    size="small"
                    aria-label="Kunci penilaian"
                    @click="runStep(data, 'finalize')"
                  />
                  <Button
                    v-if="can('vendor_score_summary')"
                    icon="pi pi-chart-bar"
                    severity="secondary"
                    text
                    size="small"
                    aria-label="Rekap penyedia"
                    @click="loadVendorSummary(data)"
                  />
                </div>
              </template>
            </Column>
            <template #empty>Belum ada penilaian pada saringan ini.</template>
          </DataTable>
        </div>
        <footer class="cve-pager">
          <div class="cve-actions">
            <label for="cve-limit">Baris per halaman</label>
            <Select id="cve-limit" v-model="limit" :options="limitOptions" size="small" @update:model-value="changeLimit" />
            <span class="cve-muted">{{ rowRange }}</span>
          </div>
          <div class="cve-actions">
            <Button icon="pi pi-angle-left" text size="small" aria-label="Halaman sebelumnya" :disabled="page <= 1" @click="goPage(page - 1)" />
            <Button
              v-for="n in pageButtons"
              :key="n"
              :label="String(n)"
              :outlined="n !== page"
              size="small"
              @click="goPage(n)"
            />
            <Button icon="pi pi-angle-right" text size="small" aria-label="Halaman berikutnya" :disabled="page >= pageCount" @click="goPage(page + 1)" />
          </div>
        </footer>
      </section>

      <section v-if="vendorSummary" class="cve-card">
        <h2 class="cve-title" style="font-size: 1rem">Rekap penyedia</h2>
        <p class="cve-hint">
          Rata-rata final {{ vendorSummary.average == null ? 'belum ada' : vendorSummary.average }}
          dari {{ vendorSummary.finalized_count }} penilaian.
          {{ vendorSummary.below_passing }} di bawah ambang.
          Penyedia tidak dinonaktifkan.
        </p>
      </section>
    </div>

    <AppModalDialog
      v-model:visible="showForm"
      variant="primary"
      icon="pi pi-star"
      :title="form.status === 'finalized' ? 'Revisi penilaian final' : (form.vendor_performance_review_id ? 'Ubah penilaian' : 'Buat penilaian')"
      subtitle="Nilai total adalah jumlah skor kali bobot. Bobot aktif harus 100 persen."
      width="min(66rem, 96vw)"
      dialog-class="cve-dialog"
    >
      <Message v-if="formError" severity="error" :closable="false">{{ formError }}</Message>
      <div class="cve-grid">
        <div class="cve-scores">
          <div class="cve-score">
            <div class="cve-field">
              <label for="cve-kind">Jenis <span class="cve-req">*</span></label>
              <Select id="cve-kind" v-model="form.review_jenis" :options="kindOptions" option-label="label" option-value="value" size="small" />
            </div>
            <div class="cve-field">
              <label for="cve-scale">Skala</label>
              <Select id="cve-scale" v-model="form.score_scale" :options="scaleOptions" option-label="label" option-value="value" size="small" />
            </div>
            <div class="cve-field">
              <label for="cve-lulus">Ambang lulus</label>
              <InputNumber id="cve-lulus" v-model="form.nilai_lulus" :min="0" :max="100" size="small" />
            </div>
          </div>
          <div class="cve-score">
            <div class="cve-field">
              <label for="cve-mulai">Periode mulai</label>
              <DatePicker id="cve-mulai" v-model="form.periode_mulai" date-format="dd MM yy" size="small" show-icon />
            </div>
            <div class="cve-field">
              <label for="cve-selesai">Periode selesai</label>
              <DatePicker id="cve-selesai" v-model="form.periode_selesai" date-format="dd MM yy" size="small" show-icon />
            </div>
          </div>
          <article v-for="(row, index) in form.scores" :key="row.criterion_id" class="cve-score">
            <div class="cve-field">
              <label>Indikator <span class="cve-req">*</span></label>
              <strong>{{ row.nama }}</strong>
              <span class="cve-hint">Bobot {{ row.bobot }}%</span>
            </div>
            <div class="cve-field">
              <label :for="`cve-nilai-${index}`">Nilai</label>
              <InputNumber :id="`cve-nilai-${index}`" v-model="row.nilai" :min="scoreMin" :max="scoreMax" :max-fraction-digits="2" size="small" />
            </div>
            <div class="cve-field">
              <label :for="`cve-catatan-${index}`">Komentar</label>
              <InputText :id="`cve-catatan-${index}`" v-model="row.catatan" size="small" />
            </div>
          </article>
          <div class="cve-field">
            <label for="cve-bukti">Bukti atau catatan pendukung</label>
            <Textarea id="cve-bukti" v-model="form.bukti" rows="2" auto-resize />
          </div>
          <div v-if="form.status === 'finalized'" class="cve-field">
            <label for="cve-alasan">Alasan revisi <span class="cve-req">*</span></label>
            <Textarea id="cve-alasan" v-model="form.revision_reason" rows="2" auto-resize />
          </div>
        </div>
        <aside class="cve-side">
          <article class="cve-card">
            <h3>Ringkasan</h3>
            <p class="cve-total">{{ liveTotal == null ? '—' : liveTotal }}</p>
            <p class="cve-hint">Skala total 0–100. Ambang {{ form.nilai_lulus }}.</p>
          </article>
          <article class="cve-card">
            <h3>Kelengkapan</h3>
            <p class="cve-hint">{{ filledCount }}/{{ form.scores.length }} indikator terisi.</p>
            <p class="cve-hint">Nilai di bawah ambang tidak menonaktifkan penyedia.</p>
          </article>
        </aside>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" @click="showForm = false" />
        <Button label="Simpan" icon="pi pi-check" size="small" :loading="saving" @click="saveForm" />
      </template>
    </AppModalDialog>
  </div>
</template>
