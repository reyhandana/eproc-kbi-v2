<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import Tag from 'primevue/tag';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import EprocDomainCard from '../_shared/EprocDomainCard.vue';
import { bastJenisLabel, bastStatusLabel, bastStatusSeverity } from '../_shared/eprocBastHelpers.ts';
import './contract-bast.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'contract-bast';

// Dispatcher API + RBAC + toast + konfirmasi
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError, formatDate } = useUtils();

/** Konteks pembuka tab (contract_id / paket_id dari tahap paket). */
const props = defineProps({
  payload: { type: Object, default: null },
});

// ============================================================
// LOCAL STATE
// ============================================================
/** Error muat halaman. */
const pageError = ref('');
/** Sedang memuat daftar. */
const loading = ref(false);
/** Sedang menyimpan keputusan atau pengajuan. */
const saving = ref(false);
/** Baris daftar BAST. */
const rows = ref([]);
/** Total baris sesuai filter. */
const total = ref(0);
/** Halaman saat ini (1-based). */
const page = ref(1);
/** Jumlah baris per halaman. */
const limit = ref(25);
/** Kata kunci pencarian. */
const keyword = ref('');
/** Filter status; null = semua. */
const filterStatus = ref(null);
/** Filter jenis; default pelaksanaan. */
const filterJenis = ref('execution');
/** Filter kontrak dari isian atau payload tab. */
const filterContractId = ref('');
/** Filter paket bila dibuka dari tahap. */
const filterPaketId = ref('');
/** BAST yang sedang dibuka di panel kanan. */
const selected = ref(null);

/** Form ajukan / ajukan ulang. */
const form = reactive({
  contract_id: '',
  bast_jenis: 'execution',
  bast_lingkup: null,
  bast_nomor: '',
  bast_dokumen_url: '',
  bast_pemeriksa_user_id: '',
  note: '',
});

/** Pilihan status filter. */
const statusOptions = [
  { label: 'Semua status', value: null },
  { label: 'Draf', value: 'draft' },
  { label: 'Diajukan', value: 'submitted' },
  { label: 'Disetujui', value: 'approved' },
  { label: 'Ditolak', value: 'rejected' },
];

/** Pilihan jenis filter dan form. */
const jenisOptions = [
  { label: 'Pelaksanaan', value: 'execution' },
  { label: 'Penutupan', value: 'closure' },
];

/** Pilihan jenis pada filter, termasuk semua. */
const jenisFilterOptions = [
  { label: 'Pelaksanaan', value: 'execution' },
  { label: 'Penutupan', value: 'closure' },
  { label: 'Semua jenis', value: null },
];

/** Pilihan lingkup serah terima. */
const lingkupOptions = [
  { label: 'Tidak diisi', value: null },
  { label: 'Parsial', value: 'partial' },
  { label: 'Final', value: 'final' },
  { label: 'Milestone', value: 'milestone' },
  { label: 'PHO', value: 'pho' },
  { label: 'FHO', value: 'fho' },
];

/** Offset paginator. */
const paginatorFirst = computed(() => (page.value - 1) * limit.value);

/** Boleh mengajukan baris terpilih atau kontrak baru. */
const canSubmitUi = computed(() => {
  if (!can('bast_submit')) return false;
  const st = selected.value?.bast_status;
  if (!st) return true;
  return st === 'draft' || st === 'rejected';
});

// ============================================================
// METHODS
// ============================================================
/** Payload list: array langsung atau legacy terbungkus. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Format tanggal singkat. */
function dt(val) {
  if (!val) return '—';
  try {
    return formatDate(val, 'DM3Y');
  } catch {
    return String(val);
  }
}

/** Salin konteks tab (kontrak / paket) ke filter. */
function applyPayload(payload) {
  const contractId = String(payload?.contract_id ?? '').trim();
  const paketId = String(payload?.paket_id ?? '').trim();
  if (contractId) {
    filterContractId.value = contractId;
    form.contract_id = contractId;
  }
  if (paketId) {
    filterPaketId.value = paketId;
  }
}

/** Isi form dari baris terpilih. */
function hydrateForm(row) {
  form.contract_id = row?.contract_id ?? form.contract_id;
  form.bast_jenis = row?.bast_jenis || 'execution';
  form.bast_lingkup = row?.bast_lingkup || null;
  form.bast_nomor = row?.bast_nomor ?? '';
  form.bast_dokumen_url = row?.bast_dokumen_url ?? '';
  form.bast_pemeriksa_user_id = row?.bast_pemeriksa_user_id ?? '';
  form.note = '';
}

/** Muat daftar sesuai filter aktif. */
async function loadList() {
  loading.value = true;
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'bast', 'list', {
      page: page.value,
      limit: limit.value,
      keyword: keyword.value || undefined,
      bast_status: filterStatus.value || undefined,
      bast_jenis: filterJenis.value || undefined,
      contract_id: filterContractId.value.trim() || undefined,
      paket_id: filterPaketId.value.trim() || undefined,
    });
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

/** Muat detail satu BAST. */
async function loadDetail(bastId) {
  if (!bastId || !can('bast_get')) return;
  try {
    const res = await module(MODULE_ID, 'bast', 'get', { bast_id: bastId });
    const row = res.result?.result ?? res.result;
    selected.value = row && typeof row === 'object' ? row : null;
    hydrateForm(selected.value);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Buka baris di panel kanan. */
function selectRow(row) {
  selected.value = row;
  hydrateForm(row);
  if (row?.bast_id) {
    loadDetail(row.bast_id);
  }
}

/** Terapkan filter dari awal halaman. */
function onSearch() {
  page.value = 1;
  loadList();
}

/** Ganti halaman daftar. */
function onPage(event) {
  const rowsPerPage = event.rows ?? limit.value;
  limit.value = rowsPerPage;
  page.value = Math.floor((event.first ?? 0) / rowsPerPage) + 1;
  loadList();
}

/** Sorot baris yang sedang dibuka. */
function rowClass(row) {
  return row.bast_id === selected.value?.bast_id ? 'cb-row-selected' : '';
}

/** Ajukan BAST baru atau ulang. */
async function submitBast() {
  if (!canSubmitUi.value) return;
  saving.value = true;
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'bast', 'submit', {
      contract_id: form.contract_id.trim(),
      bast_id: selected.value?.bast_id,
      bast_jenis: form.bast_jenis,
      bast_lingkup: form.bast_lingkup || undefined,
      bast_nomor: form.bast_nomor || undefined,
      bast_dokumen_url: form.bast_dokumen_url,
      bast_pemeriksa_user_id: form.bast_pemeriksa_user_id || undefined,
    });
    toast.success(res.message || 'BAST diajukan');
    const bastId = res.result?.bast_id ?? res.result?.result?.bast_id;
    await loadList();
    if (bastId) await loadDetail(bastId);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Setujui BAST yang sedang diajukan. */
async function approveBast() {
  if (!can('bast_approve') || !selected.value?.bast_id) return;
  const ok = await confirm(
    'Setujui BAST?',
    'BAST penutupan akan menandai kontrak selesai. BAST pelaksanaan tidak mengubah status kontrak.',
  );
  if (!ok) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'bast', 'approve', {
      bast_id: selected.value.bast_id,
      note: form.note || undefined,
    });
    toast.success(res.message || 'BAST disetujui');
    await Promise.all([loadList(), loadDetail(selected.value.bast_id)]);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Tolak BAST yang sedang diajukan. */
async function rejectBast() {
  if (!can('bast_reject') || !selected.value?.bast_id) return;
  const ok = await confirm('Tolak BAST?', 'Pengaju dapat memperbaiki dokumen dan mengajukan ulang.');
  if (!ok) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'bast', 'reject', {
      bast_id: selected.value.bast_id,
      note: form.note || undefined,
    });
    toast.success(res.message || 'BAST ditolak');
    await Promise.all([loadList(), loadDetail(selected.value.bast_id)]);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Kosongkan pilihan agar pengajuan baru tidak menimpa baris yang sudah diputuskan. */
function startNew() {
  const contractId = form.contract_id;
  selected.value = null;
  form.contract_id = contractId || filterContractId.value;
  form.bast_jenis = filterJenis.value || 'execution';
  form.bast_lingkup = null;
  form.bast_nomor = '';
  form.bast_dokumen_url = '';
  form.bast_pemeriksa_user_id = '';
  form.note = '';
}

/** Muat ulang halaman. */
function boot() {
  applyPayload(props.payload);
  loadList();
}

watch(filterStatus, () => onSearch());
watch(filterJenis, () => onSearch());

onMounted(boot);
</script>

<template>
  <div class="module-contract-bast">
    <EprocDomainCard
      title="Berita Acara Serah Terima"
      description="Pemeriksaan dan BAST penutupan maupun pelaksanaan. Daftar awal menampilkan pelaksanaan."
      icon="ti ti-clipboard-check"
    >
      <template #actions>
        <Button
          label="Muat ulang"
          icon="pi pi-refresh"
          severity="secondary"
          outlined
          size="small"
          :loading="loading"
          @click="boot"
        />
      </template>

      <AppPageAlert v-if="pageError" :message="pageError" class="mb-3" />

      <div class="cb-split">
        <div>
          <div class="cb-filters">
            <IconField>
              <InputIcon class="pi pi-search" />
              <InputText
                v-model="keyword"
                size="small"
                placeholder="Nomor / vendor / paket"
                @keyup.enter="onSearch"
              />
            </IconField>
            <Select
              v-model="filterStatus"
              :options="statusOptions"
              option-label="label"
              option-value="value"
              placeholder="Semua status"
              size="small"
              style="min-width: 9rem"
            />
            <Select
              v-model="filterJenis"
              :options="jenisFilterOptions"
              option-label="label"
              option-value="value"
              placeholder="Semua jenis"
              size="small"
              style="min-width: 10rem"
            />
            <InputText
              v-model="filterContractId"
              size="small"
              placeholder="ID kontrak"
              style="min-width: 12rem"
              @keyup.enter="onSearch"
            />
            <Button label="Terapkan" icon="pi pi-filter" size="small" outlined @click="onSearch" />
          </div>

          <DataTable
            :value="rows"
            data-key="bast_id"
            size="small"
            :loading="loading"
            :row-class="rowClass"
            @row-click="(e) => selectRow(e.data)"
          >
            <template #empty>
              <div class="cb-empty">
                <i class="pi pi-inbox" aria-hidden="true" />
                <p>Belum ada BAST untuk filter ini.</p>
              </div>
            </template>
            <Column field="bast_nomor" header="Nomor">
              <template #body="{ data }">
                <div>{{ data.bast_nomor || '—' }}</div>
                <div class="cb-muted">{{ data.contract_nomor || data.paket_judul || '—' }}</div>
              </template>
            </Column>
            <Column field="vendor_nama" header="Vendor" />
            <Column header="Jenis" style="width: 8rem">
              <template #body="{ data }">
                {{ bastJenisLabel(data.bast_jenis) }}
              </template>
            </Column>
            <Column header="Diajukan" style="width: 7rem">
              <template #body="{ data }">
                {{ dt(data.bast_dikirim_pada) }}
              </template>
            </Column>
            <Column header="Status" style="width: 8rem">
              <template #body="{ data }">
                <Tag
                  :value="bastStatusLabel(data.bast_status)"
                  :severity="bastStatusSeverity(data.bast_status)"
                />
              </template>
            </Column>
          </DataTable>

          <AppPaginatorBar
            :first="paginatorFirst"
            :rows="limit"
            :total-records="total"
            record-label="BAST"
            @page="onPage"
          />
        </div>

        <div class="cb-detail">
          <p v-if="selected" class="cb-muted">
            {{ selected.paket_judul || 'Kontrak' }} · {{ selected.vendor_nama || '—' }}
          </p>
          <p v-else class="cb-muted">Pilih baris atau isi kontrak untuk mengajukan BAST baru.</p>

          <div v-if="can('bast_submit') || selected" class="cb-form">
            <div class="cb-field">
              <label for="cb-contract">Kontrak</label>
              <InputText id="cb-contract" v-model="form.contract_id" size="small" class="w-full" />
            </div>
            <div class="cb-field">
              <label for="cb-jenis">Jenis</label>
              <Select
                id="cb-jenis"
                v-model="form.bast_jenis"
                :options="jenisOptions"
                option-label="label"
                option-value="value"
                size="small"
                class="w-full"
              />
            </div>
            <div class="cb-field">
              <label for="cb-lingkup">Lingkup</label>
              <Select
                id="cb-lingkup"
                v-model="form.bast_lingkup"
                :options="lingkupOptions"
                option-label="label"
                option-value="value"
                placeholder="Tidak diisi"
                size="small"
                class="w-full"
              />
            </div>
            <div class="cb-field">
              <label for="cb-nomor">Nomor BAST</label>
              <InputText id="cb-nomor" v-model="form.bast_nomor" size="small" class="w-full" />
            </div>
            <div class="cb-field">
              <label for="cb-url">Tautan dokumen</label>
              <InputText id="cb-url" v-model="form.bast_dokumen_url" size="small" class="w-full" />
            </div>
            <div class="cb-field">
              <label for="cb-pemeriksa">ID pemeriksa</label>
              <InputText
                id="cb-pemeriksa"
                v-model="form.bast_pemeriksa_user_id"
                size="small"
                class="w-full"
              />
            </div>
            <div v-if="selected?.bast_status === 'submitted'" class="cb-field">
              <label for="cb-note">Catatan keputusan</label>
              <InputText id="cb-note" v-model="form.note" size="small" class="w-full" />
            </div>
          </div>

          <div class="cb-actions">
            <Button
              v-if="can('bast_submit') && selected"
              label="Ajukan baru"
              icon="pi pi-plus"
              severity="secondary"
              outlined
              size="small"
              @click="startNew"
            />
            <Button
              v-if="canSubmitUi"
              label="Ajukan BAST"
              icon="pi pi-send"
              size="small"
              :loading="saving"
              @click="submitBast"
            />
            <Button
              v-if="can('bast_approve') && selected?.bast_status === 'submitted'"
              label="Setujui"
              icon="pi pi-check"
              severity="success"
              size="small"
              :loading="saving"
              @click="approveBast"
            />
            <Button
              v-if="can('bast_reject') && selected?.bast_status === 'submitted'"
              label="Tolak"
              icon="pi pi-times"
              severity="danger"
              outlined
              size="small"
              :loading="saving"
              @click="rejectBast"
            />
          </div>
        </div>
      </div>
    </EprocDomainCard>
  </div>
</template>
