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
import InputGroup from 'primevue/inputgroup';
import InputGroupAddon from 'primevue/inputgroupaddon';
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
import {
  validateClaimForSave,
  validateResolveForSave,
  validateRetentionForSave,
  validateWarrantyForSave,
} from './form-rules';
import './contract-warranty.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'contract-warranty';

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
/** Sedang memuat daftar. */
const loading = ref(false);
/** Sedang menyimpan. */
const saving = ref(false);
/** Baris masa garansi. */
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
/** Filter status tampilan; kosong = semua. */
const filterStatus = ref('');
/** Kontrak dari tab hub. */
const contractId = ref('');
/** Judul kontrak dari payload tab. */
const contractTitle = ref('');
/** Urutan kolom yang diminta server. */
const sortField = ref('ends_at');
/** Arah urutan asc/desc. */
const sortOrder = ref('asc');
/** Ringkasan hitungan dan klaim baris terpilih. */
const summary = ref({});
/** ID masa garansi yang klaimnya sedang dibuka. */
const selectedId = ref('');
/** Baris terpilih, tetap tampil bila berada di halaman lain. */
const selectedRow = ref(null);
/** Dialog masa garansi. */
const showWarranty = ref(false);
/** Pesan galat dialog masa garansi. */
const warrantyError = ref('');
/** Dialog klaim. */
const showClaim = ref(false);
/** Pesan galat dialog klaim. */
const claimError = ref('');
/** Dialog tindak lanjut. */
const showResolve = ref(false);
/** Pesan galat dialog tindak lanjut. */
const resolveError = ref('');
/** Klaim yang sedang ditindaklanjuti. */
const resolveClaimId = ref('');
/** Dialog pelepasan retensi. */
const showRetention = ref(false);
/** Pesan galat dialog retensi. */
const retentionError = ref('');

/** Form masa garansi. */
const warrantyForm = reactive({
  contract_warranty_id: '',
  judul: '',
  starts_at: null,
  ends_at: null,
  sla_response_days: 3,
  sla_resolve_days: 14,
  retention_status: 'none',
  retention_amount: null,
  retention_note: '',
  retention_locked: false,
});

/** Form klaim. */
const claimForm = reactive({
  judul: '',
  uraian: '',
});

/** Form tindak lanjut klaim. */
const resolveForm = reactive({
  decision: 'in_progress',
  catatan: '',
});

/** Catatan pelepasan retensi. */
const retentionNote = ref('');

/** Pilihan status daftar. */
const statusOptions = [
  { label: 'Berjalan', value: 'active' },
  { label: 'Berakhir', value: 'expired' },
  { label: 'Ditutup', value: 'closed' },
];

/** Pilihan retensi pada form. */
const retentionOptions = [
  { label: 'Tidak ada', value: 'none' },
  { label: 'Ditahan', value: 'held' },
];

/** Pilihan keputusan klaim. */
const decisionOptions = [
  { label: 'Ditangani', value: 'in_progress' },
  { label: 'Selesai', value: 'resolved' },
  { label: 'Ditolak', value: 'rejected' },
];

/** Pilihan jumlah baris. */
const limitOptions = [10, 20, 50];

// ============================================================
// COMPUTED
// ============================================================
/** Boleh mencatat masa garansi. */
const canEdit = computed(() => can('warranty_upsert'));
/** Boleh mengajukan klaim. */
const canClaim = computed(() => can('claim_submit'));
/** Boleh menindaklanjuti klaim. */
const canResolve = computed(() => can('claim_resolve'));
/** Boleh melepas retensi. */
const canRelease = computed(() => can('retention_release'));
/** Baris yang sedang dipilih. */
const selected = computed(() => selectedRow.value);
/** Klaim pada baris terpilih. */
const claims = computed(() => summary.value.claims ?? []);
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
  const pages = pageCount.value;
  const start = Math.max(1, Math.min(page.value - 2, pages - 4));
  const end = Math.min(pages, start + 4);
  const list = [];
  for (let n = start; n <= end; n += 1) list.push(n);
  return list;
});

// ============================================================
// HELPERS
// ============================================================
/** Payload daftar menjadi array. */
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
  return value ? String(value).slice(0, 10) : '';
}

/** String tanggal menjadi Date lokal untuk pemilih. */
function fromIso(value) {
  const text = String(value ?? '').slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

/** Rupiah atau strip. */
function money(value) {
  return value == null || value === '' ? '—' : formatRupiah(Number(value));
}

/** Tanggal tampilan atau strip. */
function tgl(value) {
  return value ? formatDate(value, 'DMY') : '—';
}

// ============================================================
// METHODS
// ============================================================
/** Muat daftar dan klaim baris terpilih. */
async function load() {
  loading.value = true;
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'warranty', 'list', {
      contract_id: contractId.value || undefined,
      contract_warranty_id: selectedId.value || undefined,
      status: filterStatus.value || undefined,
      keyword: appliedKeyword.value || undefined,
      page: page.value,
      limit: limit.value,
      sort_field: sortField.value || undefined,
      sort_order: sortOrder.value || undefined,
    });
    rows.value = unwrapList(res.result);
    total.value = Number(res.total ?? 0);
    summary.value = res.summary ?? {};
    const fresh = rows.value.find((row) => row.contract_warranty_id === selectedId.value);
    if (fresh) selectedRow.value = fresh;
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Terapkan kata kunci. */
function applyKeyword() {
  appliedKeyword.value = keyword.value.trim();
  page.value = 1;
  load();
}

/** Kosongkan kata kunci. */
function clearKeyword() {
  keyword.value = '';
  applyKeyword();
}

/** Ganti halaman. */
function goPage(next) {
  page.value = next;
  load();
}

/** Ganti jumlah baris. */
function changeLimit() {
  page.value = 1;
  load();
}

/** Urutan dari DataTable. */
function onSort(event) {
  sortField.value = event.sortField || 'ends_at';
  sortOrder.value = event.sortOrder === -1 ? 'desc' : 'asc';
  page.value = 1;
  load();
}

/** Pilih baris agar klaimnya dimuat. */
function selectRow(row) {
  selectedRow.value = row ?? null;
  selectedId.value = row?.contract_warranty_id || '';
  load();
}

/** Buka form masa garansi baru. */
function openCreate() {
  warrantyError.value = '';
  Object.assign(warrantyForm, {
    contract_warranty_id: '',
    judul: '',
    starts_at: null,
    ends_at: null,
    sla_response_days: 3,
    sla_resolve_days: 14,
    retention_status: 'none',
    retention_amount: null,
    retention_note: '',
    retention_locked: false,
  });
  showWarranty.value = true;
}

/** Buka form ubah masa garansi. */
function openEdit(row) {
  warrantyError.value = '';
  Object.assign(warrantyForm, {
    contract_warranty_id: row.contract_warranty_id,
    judul: row.judul || '',
    starts_at: fromIso(row.starts_at),
    ends_at: fromIso(row.ends_at),
    sla_response_days: row.sla_response_days ?? 3,
    sla_resolve_days: row.sla_resolve_days ?? 14,
    retention_status: row.retention_status === 'released' ? 'held' : (row.retention_status || 'none'),
    retention_amount: row.retention_amount,
    retention_note: row.retention_note || '',
    retention_locked: row.retention_status === 'released',
  });
  showWarranty.value = true;
}

/** Simpan masa garansi. */
async function saveWarranty() {
  warrantyError.value = '';
  const invalid = validateWarrantyForSave({
    contract_id: contractId.value,
    judul: warrantyForm.judul,
    starts_at: warrantyForm.starts_at,
    ends_at: warrantyForm.ends_at,
    sla_response_days: warrantyForm.sla_response_days,
    sla_resolve_days: warrantyForm.sla_resolve_days,
    retention_status: warrantyForm.retention_locked ? 'held' : warrantyForm.retention_status,
    retention_amount: warrantyForm.retention_amount,
  });
  if (invalid) {
    warrantyError.value = invalid;
    return;
  }
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'warranty', 'upsert', {
      contract_id: contractId.value,
      contract_warranty_id: warrantyForm.contract_warranty_id || undefined,
      judul: warrantyForm.judul,
      starts_at: toIso(warrantyForm.starts_at),
      ends_at: toIso(warrantyForm.ends_at),
      sla_response_days: warrantyForm.sla_response_days,
      sla_resolve_days: warrantyForm.sla_resolve_days,
      retention_status: warrantyForm.retention_locked ? 'held' : warrantyForm.retention_status,
      retention_amount: warrantyForm.retention_status === 'held' || warrantyForm.retention_locked ? warrantyForm.retention_amount : null,
      retention_note: warrantyForm.retention_note,
    });
    toast.success(res.message || 'Masa garansi disimpan.');
    showWarranty.value = false;
    await load();
  } catch (e) {
    warrantyError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Buka form klaim pada baris terpilih. */
function openClaim() {
  claimError.value = '';
  claimForm.judul = '';
  claimForm.uraian = '';
  showClaim.value = true;
}

/** Simpan klaim. */
async function saveClaim() {
  claimError.value = '';
  const invalid = validateClaimForSave(claimForm);
  if (invalid) {
    claimError.value = invalid;
    return;
  }
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'claim', 'submit', {
      contract_warranty_id: selectedId.value,
      judul: claimForm.judul,
      uraian: claimForm.uraian,
    });
    toast.success(res.message || 'Klaim dicatat.');
    showClaim.value = false;
    await load();
  } catch (e) {
    claimError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Buka form tindak lanjut klaim. */
function openResolve(claim) {
  resolveError.value = '';
  resolveClaimId.value = claim.warranty_claim_id;
  resolveForm.decision = claim.status === 'submitted' ? 'in_progress' : 'resolved';
  resolveForm.catatan = '';
  showResolve.value = true;
}

/** Simpan tindak lanjut klaim. */
async function saveResolve() {
  resolveError.value = '';
  const invalid = validateResolveForSave(resolveForm);
  if (invalid) {
    resolveError.value = invalid;
    return;
  }
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'claim', 'resolve', {
      warranty_claim_id: resolveClaimId.value,
      decision: resolveForm.decision,
      catatan: resolveForm.catatan,
    });
    toast.success(res.message || 'Tindak lanjut disimpan.');
    showResolve.value = false;
    await load();
  } catch (e) {
    resolveError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Buka dialog pelepasan retensi. */
function openRetention() {
  retentionError.value = '';
  retentionNote.value = '';
  showRetention.value = true;
}

/** Simpan pelepasan retensi. */
async function saveRetention() {
  retentionError.value = '';
  const invalid = validateRetentionForSave({
    retention_status: selected.value?.retention_status,
    catatan: retentionNote.value,
  });
  if (invalid) {
    retentionError.value = invalid;
    return;
  }
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'retention', 'release', {
      contract_warranty_id: selectedId.value,
      catatan: retentionNote.value,
    });
    toast.success(res.message || 'Retensi dilepas.');
    showRetention.value = false;
    await load();
  } catch (e) {
    retentionError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

// ============================================================
// LIFECYCLE
// ============================================================
/** Isi konteks kontrak dari tab hub lalu muat daftar. */
onMounted(() => {
  contractId.value = String(props.payload?.contract_id ?? '');
  contractTitle.value = String(props.payload?.title ?? '');
  load();
});
</script>

<template>
  <div class="module-contract-warranty">
    <div class="cw-page">
      <AppPageAlert v-if="pageError" :message="pageError" />

      <nav class="cw-crumbs" aria-label="Breadcrumb">
        <span>Contract Management</span>
        <i class="pi pi-angle-right" aria-hidden="true"></i>
        <strong>Garansi</strong>
      </nav>

      <header class="cw-head">
        <div>
          <h1 class="cw-title">Garansi &amp; Pemeliharaan</h1>
          <p class="cw-sub">{{ contractTitle || 'Masa garansi, klaim kerusakan, dan pelepasan retensi.' }}</p>
        </div>
        <div class="cw-actions">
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
            label="Tambah masa garansi"
            icon="pi pi-plus"
            size="small"
            @click="openCreate"
          />
        </div>
      </header>

      <p v-if="!contractId" class="cw-hint">Buka dari detail kontrak untuk mencatat masa garansi baru. Daftar di bawah menampilkan yang ada dalam lingkup Anda.</p>

      <section v-if="showSummary" class="cw-kpis" aria-label="Ringkasan">
        <article class="cw-kpi">
          <span class="cw-kpi-icon cw-kpi-icon--blue"><i class="pi pi-shield" aria-hidden="true"></i></span>
          <div>
            <small>Berjalan</small>
            <strong>{{ counts.active ?? 0 }}</strong>
          </div>
        </article>
        <article class="cw-kpi">
          <span class="cw-kpi-icon cw-kpi-icon--green"><i class="pi pi-inbox" aria-hidden="true"></i></span>
          <div>
            <small>Klaim terbuka</small>
            <strong>{{ summary.open_claims ?? 0 }}</strong>
          </div>
        </article>
        <article class="cw-kpi">
          <span class="cw-kpi-icon cw-kpi-icon--green"><i class="pi pi-lock" aria-hidden="true"></i></span>
          <div>
            <small>Retensi ditahan</small>
            <strong>{{ summary.retention_held ?? 0 }}</strong>
          </div>
        </article>
        <article class="cw-kpi">
          <span class="cw-kpi-icon cw-kpi-icon--orange"><i class="pi pi-clock" aria-hidden="true"></i></span>
          <div>
            <small>Mendekati akhir</small>
            <strong>{{ summary.near_end ?? 0 }}</strong>
          </div>
        </article>
      </section>

      <section class="cw-card">
        <div class="cw-filters">
          <div class="cw-field">
            <label for="cw-status">Status</label>
            <Select
              id="cw-status"
              v-model="filterStatus"
              :options="statusOptions"
              option-label="label"
              option-value="value"
              placeholder="Semua status"
              show-clear
              size="small"
              class="w-full"
              @update:model-value="page = 1; load()"
            />
          </div>
          <div class="cw-field cw-grow">
            <label for="cw-keyword">Cari</label>
            <IconField>
              <InputIcon><i class="pi pi-search" aria-hidden="true"></i></InputIcon>
              <InputText
                id="cw-keyword"
                v-model="keyword"
                size="small"
                class="w-full"
                placeholder="Judul atau nomor kontrak"
                @keyup.enter="applyKeyword"
              />
            </IconField>
          </div>
          <Button v-if="keyword" icon="pi pi-times" severity="secondary" text size="small" aria-label="Hapus kata kunci" @click="clearKeyword" />
          <Button icon="pi pi-refresh" severity="secondary" outlined size="small" aria-label="Muat ulang" @click="load" />
        </div>
      </section>

      <section class="cw-card">
        <div class="cw-table-scroll">
          <DataTable
            :value="rows"
            data-key="contract_warranty_id"
            lazy
            removable-sort
            :loading="loading"
            size="small"
            :row-class="(row) => (row.contract_warranty_id === selectedId ? 'cw-row-on' : '')"
            @row-click="selectRow($event.data)"
            @sort="onSort"
          >
            <Column field="judul" header="Masa garansi" sortable>
              <template #body="{ data }">
                <button type="button" class="cw-link" @click.stop="selectRow(data)">
                  <AppHighlightText :text="data.judul" :keyword="appliedKeyword" />
                </button>
                <small class="cw-muted">{{ data.contract_nomor || data.contract_title || '—' }}</small>
              </template>
            </Column>
            <Column field="starts_at" header="Periode" sortable>
              <template #body="{ data }">
                <div>{{ tgl(data.starts_at) }} – {{ tgl(data.ends_at) }}</div>
                <small class="cw-muted">Tanggap {{ data.sla_response_days }} hari · selesai {{ data.sla_resolve_days }} hari</small>
              </template>
            </Column>
            <Column header="Retensi">
              <template #body="{ data }">
                <div>{{ money(data.retention_amount) }}</div>
                <RefStatusTag :status="data.retention_status" kind="retention" />
              </template>
            </Column>
            <Column field="status" header="Status" sortable>
              <template #body="{ data }">
                <RefStatusTag :status="data.display_status" kind="warranty" />
              </template>
            </Column>
            <Column header="Aksi" style="width: 6rem">
              <template #body="{ data }">
                <Button icon="pi pi-eye" text size="small" aria-label="Lihat klaim" @click="selectRow(data)" />
                <Button v-if="canEdit && contractId" icon="pi pi-pencil" text size="small" aria-label="Ubah masa garansi" @click="openEdit(data)" />
              </template>
            </Column>
            <template #empty>Belum ada masa garansi pada filter ini.</template>
          </DataTable>
        </div>
        <footer class="cw-pager">
          <div class="cw-pager-side">
            <label for="cw-limit">Baris per halaman</label>
            <Select id="cw-limit" v-model="limit" :options="limitOptions" size="small" @update:model-value="changeLimit" />
            <span>{{ rowRange }}</span>
          </div>
          <div class="cw-pager-side">
            <button type="button" class="cw-page-btn" aria-label="Halaman sebelumnya" :disabled="page <= 1" @click="goPage(page - 1)">
              <i class="pi pi-angle-left" aria-hidden="true"></i>
            </button>
            <button
              v-for="n in pageButtons"
              :key="n"
              type="button"
              class="cw-page-btn"
              :class="{ 'cw-page-btn--on': n === page }"
              @click="goPage(n)"
            >{{ n }}</button>
            <button type="button" class="cw-page-btn" aria-label="Halaman berikutnya" :disabled="page >= pageCount" @click="goPage(page + 1)">
              <i class="pi pi-angle-right" aria-hidden="true"></i>
            </button>
          </div>
        </footer>
      </section>

      <section v-if="selected" class="cw-card">
        <header class="cw-claim-head">
          <div>
            <h2 class="cw-card-title">{{ selected.judul }}</h2>
            <p class="cw-muted">Klaim pada masa {{ tgl(selected.starts_at) }} – {{ tgl(selected.ends_at) }}</p>
          </div>
          <div class="cw-actions">
            <Button
              v-if="canClaim && selected.display_status === 'active'"
              label="Ajukan klaim"
              icon="pi pi-plus"
              size="small"
              @click="openClaim"
            />
            <Button
              v-if="canRelease && selected.retention_status === 'held'"
              label="Lepas retensi"
              icon="pi pi-unlock"
              severity="secondary"
              outlined
              size="small"
              @click="openRetention"
            />
          </div>
        </header>
        <div class="cw-table-scroll">
          <DataTable :value="claims" data-key="warranty_claim_id" size="small">
            <Column field="judul" header="Klaim">
              <template #body="{ data }">
                <strong>{{ data.judul }}</strong>
                <small class="cw-muted">{{ data.uraian }}</small>
              </template>
            </Column>
            <Column header="Tenggat">
              <template #body="{ data }">
                <div>Tanggap {{ tgl(data.sla_response_due) }}</div>
                <small class="cw-muted">Selesai {{ tgl(data.sla_resolve_due) }}</small>
              </template>
            </Column>
            <Column header="Status">
              <template #body="{ data }">
                <RefStatusTag :status="data.status" kind="claim" />
                <small v-if="data.resolution_note" class="cw-muted">{{ data.resolution_note }}</small>
              </template>
            </Column>
            <Column header="Aksi" style="width: 4rem">
              <template #body="{ data }">
                <Button
                  v-if="canResolve && (data.status === 'submitted' || data.status === 'in_progress')"
                  icon="pi pi-check"
                  text
                  size="small"
                  aria-label="Tindak lanjut klaim"
                  @click="openResolve(data)"
                />
              </template>
            </Column>
            <template #empty>Belum ada klaim pada masa garansi ini.</template>
          </DataTable>
        </div>
      </section>
    </div>

    <AppModalDialog
      v-model:visible="showWarranty"
      variant="primary"
      icon="pi pi-shield"
      :title="warrantyForm.contract_warranty_id ? 'Ubah masa garansi' : 'Tambah masa garansi'"
      subtitle="Tanggal mulai diisi sesuai kontrak, bukan dari berita acara serah terima."
      width="min(42rem, 96vw)"
      dialog-class="cw-dialog"
    >
      <Message v-if="warrantyError" severity="error" :closable="false">{{ warrantyError }}</Message>
      <div class="cw-form">
        <div class="cw-grid">
          <div class="cw-field cw-span">
            <label for="cw-judul">Judul <span class="cw-req">*</span></label>
            <InputText id="cw-judul" v-model="warrantyForm.judul" size="small" class="w-full" maxlength="255" />
          </div>
          <div class="cw-field">
            <label for="cw-mulai">Mulai <span class="cw-req">*</span></label>
            <DatePicker id="cw-mulai" v-model="warrantyForm.starts_at" date-format="dd MM yy" show-icon size="small" class="w-full" />
          </div>
          <div class="cw-field">
            <label for="cw-selesai">Selesai <span class="cw-req">*</span></label>
            <DatePicker id="cw-selesai" v-model="warrantyForm.ends_at" date-format="dd MM yy" show-icon size="small" class="w-full" />
          </div>
          <div class="cw-field">
            <label for="cw-sla-resp">Hari tanggapan</label>
            <InputNumber id="cw-sla-resp" v-model="warrantyForm.sla_response_days" :min="1" :max="90" :max-fraction-digits="0" size="small" class="w-full" />
          </div>
          <div class="cw-field">
            <label for="cw-sla-done">Hari penyelesaian</label>
            <InputNumber id="cw-sla-done" v-model="warrantyForm.sla_resolve_days" :min="1" :max="365" :max-fraction-digits="0" size="small" class="w-full" />
          </div>
          <div class="cw-field">
            <label for="cw-ret">Retensi</label>
            <Select
              id="cw-ret"
              v-model="warrantyForm.retention_status"
              :options="retentionOptions"
              option-label="label"
              option-value="value"
              size="small"
              class="w-full"
              :disabled="warrantyForm.retention_locked"
            />
          </div>
          <div v-if="warrantyForm.retention_status === 'held' || warrantyForm.retention_locked" class="cw-field">
            <label for="cw-nilai">Nilai retensi <span class="cw-req">*</span></label>
            <InputGroup>
              <InputGroupAddon>Rp</InputGroupAddon>
              <InputNumber id="cw-nilai" v-model="warrantyForm.retention_amount" :min="0" locale="id-ID" size="small" class="w-full" :disabled="warrantyForm.retention_locked" />
            </InputGroup>
          </div>
          <div class="cw-field cw-span">
            <label for="cw-ret-note">Catatan retensi</label>
            <Textarea id="cw-ret-note" v-model="warrantyForm.retention_note" rows="2" auto-resize maxlength="2000" :disabled="warrantyForm.retention_locked" />
          </div>
        </div>
        <p v-if="warrantyForm.retention_locked" class="cw-hint">Retensi ini sudah dilepas.</p>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" @click="showWarranty = false" />
        <Button label="Simpan" icon="pi pi-check" size="small" :loading="saving" @click="saveWarranty" />
      </template>
    </AppModalDialog>

    <AppModalDialog
      v-model:visible="showClaim"
      variant="primary"
      icon="pi pi-inbox"
      title="Ajukan klaim"
      subtitle="Kerusakan atau cacat selama masa garansi."
      width="min(36rem, 96vw)"
      dialog-class="cw-dialog"
    >
      <Message v-if="claimError" severity="error" :closable="false">{{ claimError }}</Message>
      <div class="cw-form">
        <div class="cw-field">
          <label for="cw-claim-judul">Judul <span class="cw-req">*</span></label>
          <InputText id="cw-claim-judul" v-model="claimForm.judul" size="small" class="w-full" maxlength="255" />
        </div>
        <div class="cw-field">
          <label for="cw-claim-uraian">Uraian <span class="cw-req">*</span></label>
          <Textarea id="cw-claim-uraian" v-model="claimForm.uraian" rows="4" auto-resize maxlength="4000" />
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" @click="showClaim = false" />
        <Button label="Ajukan" icon="pi pi-check" size="small" :loading="saving" @click="saveClaim" />
      </template>
    </AppModalDialog>

    <AppModalDialog
      v-model:visible="showResolve"
      variant="primary"
      icon="pi pi-wrench"
      title="Tindak lanjut klaim"
      subtitle="Catat penanganan, hasil perbaikan, atau penolakan."
      width="min(36rem, 96vw)"
      dialog-class="cw-dialog"
    >
      <Message v-if="resolveError" severity="error" :closable="false">{{ resolveError }}</Message>
      <div class="cw-form">
        <div class="cw-field">
          <label for="cw-decision">Keputusan <span class="cw-req">*</span></label>
          <Select id="cw-decision" v-model="resolveForm.decision" :options="decisionOptions" option-label="label" option-value="value" size="small" class="w-full" />
        </div>
        <div class="cw-field">
          <label for="cw-catatan">Catatan <span v-if="resolveForm.decision !== 'in_progress'" class="cw-req">*</span></label>
          <Textarea id="cw-catatan" v-model="resolveForm.catatan" rows="4" auto-resize maxlength="2000" />
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" @click="showResolve = false" />
        <Button label="Simpan" icon="pi pi-check" size="small" :loading="saving" @click="saveResolve" />
      </template>
    </AppModalDialog>

    <AppModalDialog
      v-model:visible="showRetention"
      variant="primary"
      icon="pi pi-unlock"
      title="Lepas retensi"
      subtitle="Hanya bila tidak ada klaim yang masih terbuka."
      size="sm"
      dialog-class="cw-dialog"
    >
      <Message v-if="retentionError" severity="error" :closable="false">{{ retentionError }}</Message>
      <p class="cw-hint">Nilai ditahan: {{ money(selected?.retention_amount) }}</p>
      <div class="cw-field">
        <label for="cw-release-note">Catatan</label>
        <Textarea id="cw-release-note" v-model="retentionNote" rows="3" auto-resize maxlength="2000" />
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" @click="showRetention = false" />
        <Button label="Lepas retensi" icon="pi pi-unlock" size="small" :loading="saving" @click="saveRetention" />
      </template>
    </AppModalDialog>
  </div>
</template>
