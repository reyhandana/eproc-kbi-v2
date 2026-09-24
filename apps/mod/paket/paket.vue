<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Select from 'primevue/select';
import MultiSelect from 'primevue/multiselect';
import Tag from 'primevue/tag';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import AppTable from '@/components/ui/AppTable.vue';
import AppTableToolbar from '@/components/ui/AppTableToolbar.vue';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import emptyTableImg from '@/assets/fw-empty-table.png';
import EprocDomainCard from '../_shared/EprocDomainCard.vue';
import StageStubPanel from './components/stages/StageStubPanel.vue';
import './paket.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'paket';

// Dispatcher API + RBAC + toast + formatter
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError, formatCurrency } = useUtils();
/** Paginasi tabel dari Konfigurasi Tampilan. */
const { first, limit, rowsPerPageOptions, onPaginatorPage } = useFwTablePagination();

// ============================================================
// LOCAL STATE
// ============================================================
/** Error muat halaman. */
const pageError = ref('');
/** Sedang memuat list. */
const loading = ref(false);
/** Mode tampilan: list | workspace. */
const viewMode = ref('list');
/** Baris paket halaman ini. */
const rowsData = ref([]);
/** Total record server. */
const total = ref(0);
/** Keyword pencarian. */
const keyword = ref('');
/** Filter status. */
const filterStatus = ref(null);
/** Detail paket aktif (workspace). */
const detail = ref(null);
/** Loading detail / aksi. */
const detailLoading = ref(false);
/** Tahap terpilih di timeline. */
const selectedTahapId = ref(null);
/** Ringkasan stage.summary. */
const stageSummary = ref(null);
/** Dialog bentuk paket. */
const showForm = ref(false);
/** Saving flag modal. */
const saving = ref(false);
/** Dialog dokumen. */
const showDokumenForm = ref(false);
/** Dialog ubah evaluasi. */
const showEvalForm = ref(false);
/** Opsi request approved. */
const requestOptions = ref([]);
/** Baris picklist request (termasuk metode request). */
const requestPickRows = ref([]);
/** Opsi plan_item dikirim (plan-only). */
const planItemOptions = ref([]);
/** Opsi metode pengadaan. */
const metodeOptions = ref([]);
/** Opsi profil evaluasi. */
const evaluasiOptions = ref([]);

/** Form insert paket. */
const form = reactive({
  request_ids: [],
  plan_item_id: null,
  metode_id: null,
  evaluasi_metode_id: null,
});

/** Form dokumen. */
const dokumenForm = reactive({
  paket_dokumen_jenis: 'tor_kak',
  paket_dokumen_url: '',
  paket_dokumen_nama: '',
  paket_dokumen_rahasia: false,
});

/** Form ubah evaluasi. */
const evalForm = reactive({
  evaluasi_metode_id: null,
});

/** Opsi filter status. */
const statusOptions = [
  { label: 'Semua status', value: null },
  { label: 'Draf', value: 'draft' },
  { label: 'Terbit', value: 'published' },
  { label: 'Berjalan', value: 'berjalan' },
  { label: 'Evaluasi', value: 'evaluasi' },
  { label: 'Selesai', value: 'selesai' },
  { label: 'Dibatalkan', value: 'dibatalkan' },
  { label: 'Tender ulang', value: 'tender_ulang' },
];

/** Opsi jenis dokumen. */
const dokumenJenisOptions = [
  { label: 'TOR / KAK', value: 'tor_kak' },
  { label: 'HPS (rahasia)', value: 'hps' },
  { label: 'Undangan', value: 'undangan' },
  { label: 'Berita acara', value: 'berita_acara' },
  { label: 'Hasil evaluasi', value: 'hasil_evaluasi' },
  { label: 'Dokumen penetapan', value: 'dokumen_penetapan' },
];

/** Severity Tag per status paket. */
const statusSeverity = {
  draft: 'secondary',
  published: 'info',
  berjalan: 'warn',
  evaluasi: 'warn',
  selesai: 'success',
  dibatalkan: 'danger',
  tender_ulang: 'contrast',
};

/** Severity Tag per status tahap. */
const tahapSeverity = {
  pending: 'secondary',
  ongoing: 'warn',
  closed: 'success',
  skipped: 'contrast',
};

/** Tahap terpilih. */
const selectedTahap = computed(() => {
  const list = detail.value?.tahapan ?? [];
  return list.find((t) => t.paket_tahap_id === selectedTahapId.value) ?? list[0] ?? null;
});

/** Payload list: array langsung atau legacy terbungkus. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Label status paket. */
function statusLabel(status) {
  const map = {
    draft: 'Draf',
    published: 'Terbit',
    berjalan: 'Berjalan',
    evaluasi: 'Evaluasi',
    selesai: 'Selesai',
    dibatalkan: 'Dibatalkan',
    tender_ulang: 'Tender ulang',
  };
  return map[status] || status || '—';
}

/** Label status tahap. */
function tahapLabel(status) {
  const map = {
    pending: 'Menunggu',
    ongoing: 'Berjalan',
    closed: 'Ditutup',
    skipped: 'Dilewati',
  };
  return map[status] || status || '—';
}

/** Format uang tampilan. */
function money(val) {
  if (val === null || val === undefined || val === '') return '—';
  try {
    return formatCurrency(Number(val));
  } catch {
    return String(val);
  }
}

/** Action_id granular stage untuk RBAC tombol. */
function stageCan(kode, action) {
  if (!kode) return false;
  return can(`stage_${kode}_${action}`);
}

/** Muat daftar paket. */
async function loadList() {
  if (!can('paket_list') && !can('data_list')) {
    pageError.value = 'Anda tidak memiliki izin melihat daftar paket.';
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    const page = Math.floor(first.value / limit.value) + 1;
    const res = await module(MODULE_ID, 'paket', 'list', {
      page,
      limit: limit.value,
      keyword: keyword.value,
      status: filterStatus.value,
    });
    rowsData.value = unwrapList(res.result);
    total.value = Number(res.total ?? res.result?.total ?? 0);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    rowsData.value = [];
    total.value = 0;
  } finally {
    loading.value = false;
  }
}

/** Muat picklist request, plan item & evaluasi. */
async function loadPicklists() {
  try {
    if (can('paket_request_picklist') || can('paket_insert')) {
      const res = await module(MODULE_ID, 'paket', 'request_picklist', {});
      requestPickRows.value = unwrapList(res.result);
      requestOptions.value = requestPickRows.value.map((u) => ({
        label: `${u.request_judul} (${money(u.request_hps)})`,
        value: u.request_id,
      }));
    }
  } catch {
    requestPickRows.value = [];
    requestOptions.value = [];
  }
  try {
    if (can('paket_plan_item_picklist') || can('paket_insert')) {
      const res = await module(MODULE_ID, 'paket', 'plan_item_picklist', {});
      planItemOptions.value = unwrapList(res.result).map((pi) => ({
        label: `${pi.plan_item_nama} (${money(pi.plan_item_pagu)})`,
        value: pi.plan_item_id,
        metode_id: pi.metode_id,
      }));
    }
  } catch {
    planItemOptions.value = [];
  }
  try {
    if (can('paket_metode_picklist') || can('paket_insert')) {
      const res = await module(MODULE_ID, 'paket', 'metode_picklist', {});
      metodeOptions.value = unwrapList(res.result).map((m) => ({
        label: `${m.metode_nama}${m.metode_kode ? ` (${m.metode_kode})` : ''}`,
        value: m.metode_id,
      }));
    }
  } catch {
    metodeOptions.value = [];
  }
  try {
    if (can('paket_evaluasi_metode_picklist') || can('paket_ubah_evaluasi_metode')) {
      const res = await module(MODULE_ID, 'paket', 'evaluasi_metode_picklist', {});
      evaluasiOptions.value = unwrapList(res.result).map((e) => ({
        label: e.evaluasi_metode_nama,
        value: e.evaluasi_metode_id,
      }));
    }
  } catch {
    evaluasiOptions.value = [];
  }
}

/** Buka workspace detail. */
async function openWorkspace(row) {
  const id = row?.paket_id;
  if (!id) return;
  detailLoading.value = true;
  pageError.value = '';
  stageSummary.value = null;
  try {
    const res = await module(MODULE_ID, 'paket', 'get', { paket_id: id });
    detail.value = res.result?.result ?? res.result;
    viewMode.value = 'workspace';
    const tahapan = detail.value?.tahapan ?? [];
    const ongoing = tahapan.find((t) => t.paket_tahap_status === 'ongoing');
    selectedTahapId.value = ongoing?.paket_tahap_id ?? tahapan[0]?.paket_tahap_id ?? null;
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    detailLoading.value = false;
  }
}

/** Kembali ke list. */
function backToList() {
  viewMode.value = 'list';
  detail.value = null;
  selectedTahapId.value = null;
  stageSummary.value = null;
  loadList();
}

/** Refresh detail workspace. */
async function refreshDetail() {
  if (!detail.value?.paket_id) return;
  await openWorkspace(detail.value);
}

/** Isi metode dari request terpilih (boleh dikunci ulang oleh Tim). */
function prefillMetodeFromRequest(requestIds) {
  const ids = Array.isArray(requestIds) ? requestIds : [];
  const firstId = ids[0];
  const row = requestPickRows.value.find((u) => u.request_id === firstId);
  if (row?.metode_id) {
    form.metode_id = row.metode_id;
    return;
  }
  const pi = planItemOptions.value.find((p) => p.value === form.plan_item_id);
  if (pi?.metode_id) form.metode_id = pi.metode_id;
}

/** Buka dialog bentuk paket. */
async function openCreate() {
  form.request_ids = [];
  form.plan_item_id = null;
  form.metode_id = null;
  form.evaluasi_metode_id = null;
  await loadPicklists();
  showForm.value = true;
}

/** Simpan paket baru. */
async function savePaket() {
  const ids = Array.isArray(form.request_ids) ? form.request_ids.filter(Boolean) : [];
  if (ids.length === 0 && !form.plan_item_id) {
    toast.warning('Pilih minimal satu request dan/atau item rencana.');
    return;
  }
  if (!form.metode_id) {
    toast.warning('Pilih metode pengadaan untuk membentuk paket.');
    return;
  }
  saving.value = true;
  try {
    const payload = { metode_id: form.metode_id };
    if (ids.length > 0) payload.request_ids = ids;
    if (form.plan_item_id) payload.plan_item_id = form.plan_item_id;
    if (form.evaluasi_metode_id) {
      payload.evaluasi_metode_id = form.evaluasi_metode_id;
    }
    const res = await module(MODULE_ID, 'paket', 'insert', payload);
    toast.success(res.message || 'Paket dibentuk');
    showForm.value = false;
    await loadList();
    const paketId = res.result?.paket_id ?? res.result?.result?.paket_id;
    if (paketId) {
      await openWorkspace({ paket_id: paketId });
    }
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Terbitkan paket. */
async function publishPaket() {
  if (!detail.value?.paket_id) return;
  const ok = await confirm(
    'Terbitkan paket?',
    'Paket akan berstatus terbit dan siap dibuka tahapnya.',
  );
  if (!ok) return;
  try {
    const res = await module(MODULE_ID, 'paket', 'publish', { paket_id: detail.value.paket_id });
    toast.success(res.message || 'Paket diterbitkan');
    await refreshDetail();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Buka dialog ubah evaluasi. */
async function openEvalForm() {
  await loadPicklists();
  evalForm.evaluasi_metode_id = detail.value?.evaluasi_metode_id ?? null;
  showEvalForm.value = true;
}

/** Simpan ubah profil evaluasi. */
async function saveEval() {
  if (!evalForm.evaluasi_metode_id) {
    toast.warning('Pilih profil evaluasi.');
    return;
  }
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'paket', 'ubah_evaluasi_metode', {
      paket_id: detail.value.paket_id,
      evaluasi_metode_id: evalForm.evaluasi_metode_id,
    });
    toast.success(res.message || 'Profil evaluasi diperbarui');
    showEvalForm.value = false;
    await refreshDetail();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Buka tahap. */
async function openStage(tahap) {
  if (!tahap?.paket_tahap_id) return;
  try {
    const res = await module(MODULE_ID, 'stage', 'open', {
      paket_tahap_id: tahap.paket_tahap_id,
    });
    toast.success(res.result?.message || res.message || 'Tahap dibuka');
    await refreshDetail();
    selectedTahapId.value = tahap.paket_tahap_id;
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Tutup tahap. */
async function closeStage(tahap) {
  if (!tahap?.paket_tahap_id) return;
  const ok = await confirm(
    'Tutup tahap?',
    `Menutup "${tahap.stage_name || tahap.tahap_nama}". Tahap berikutnya tidak dibuka otomatis.`,
  );
  if (!ok) return;
  try {
    const res = await module(MODULE_ID, 'stage', 'close', {
      paket_tahap_id: tahap.paket_tahap_id,
    });
    const next = res.result?.next_stage;
    const msg = next
      ? `Tahap ditutup. Berikutnya: ${next.tahap_kode || '—'} (masih menunggu — buka manual).`
      : res.result?.message || res.message || 'Tahap ditutup';
    toast.success(msg);
    await refreshDetail();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Lewati tahap opsional (pending + skip). */
async function skipStage(tahap) {
  if (!tahap?.paket_tahap_id) return;
  if (tahap.metode_tahap_wajib !== false) {
    toast.warning('Hanya tahap opsional yang dapat dilewati.');
    return;
  }
  const ok = await confirm(
    'Lewati tahap opsional?',
    `"${tahap.stage_name || tahap.tahap_nama}" akan berstatus dilewati.`,
  );
  if (!ok) return;
  try {
    const res = await module(MODULE_ID, 'stage', 'close', {
      paket_tahap_id: tahap.paket_tahap_id,
      skip: true,
    });
    toast.success(res.result?.message || res.message || 'Tahap dilewati');
    await refreshDetail();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Muat ringkasan tahap. */
async function loadSummary(tahap) {
  if (!tahap?.paket_tahap_id) return;
  try {
    const res = await module(MODULE_ID, 'stage', 'summary', {
      paket_tahap_id: tahap.paket_tahap_id,
    });
    stageSummary.value = res.result?.result ?? res.result;
    selectedTahapId.value = tahap.paket_tahap_id;
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Buka dialog dokumen. */
function openDokumenForm() {
  dokumenForm.paket_dokumen_jenis = 'tor_kak';
  dokumenForm.paket_dokumen_url = '';
  dokumenForm.paket_dokumen_nama = '';
  dokumenForm.paket_dokumen_rahasia = false;
  showDokumenForm.value = true;
}

/** Simpan dokumen (HPS otomatis rahasia). */
async function saveDokumen() {
  if (!dokumenForm.paket_dokumen_url?.trim()) {
    toast.warning('Tautan dokumen wajib diisi.');
    return;
  }
  saving.value = true;
  try {
    const jenis = dokumenForm.paket_dokumen_jenis;
    const res = await module(MODULE_ID, 'paket_dokumen', 'insert', {
      paket_id: detail.value.paket_id,
      paket_dokumen_jenis: jenis,
      paket_dokumen_url: dokumenForm.paket_dokumen_url.trim(),
      paket_dokumen_nama: dokumenForm.paket_dokumen_nama.trim() || null,
      paket_dokumen_rahasia: jenis === 'hps' ? true : dokumenForm.paket_dokumen_rahasia,
    });
    toast.success(res.message || 'Dokumen ditambahkan');
    showDokumenForm.value = false;
    await refreshDetail();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Hapus dokumen. */
async function deleteDokumen(doc) {
  const ok = await confirm('Hapus dokumen?', doc.paket_dokumen_nama || doc.paket_dokumen_jenis || '');
  if (!ok) return;
  try {
    await module(MODULE_ID, 'paket_dokumen', 'delete', {
      paket_dokumen_id: doc.paket_dokumen_id,
    });
    toast.success('Dokumen dihapus');
    await refreshDetail();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Paginator list. */
function onPage(e) {
  onPaginatorPage(e);
  loadList();
}

/** Cari. */
function onSearch() {
  first.value = 0;
  loadList();
}

/** Prefill metode saat request / plan item dipilih. */
watch(
  () => [form.request_ids, form.plan_item_id],
  () => {
    prefillMetodeFromRequest(form.request_ids);
  },
);

onMounted(async () => {
  try {
    if (can('data_list')) {
      await module(MODULE_ID, 'data', 'list', {});
    }
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  }
  await loadList();
});
</script>

<template>
  <div class="module-paket" :class="{ 'fw-dialog-host': showForm || showDokumenForm || showEvalForm }">
    <AppPageAlert v-if="pageError" :message="pageError" class="mb-2" />

    <!-- LIST -->
    <EprocDomainCard
      v-if="viewMode === 'list'"
      title="Paket & Tahap Pengadaan"
      description="Bentuk paket dari request disetujui dan orkestrasi tahap pengadaan."
      icon="ti ti-package"
    >
      <template #actions>
        <Button
          v-if="can('paket_insert')"
          label="Bentuk paket"
          icon="pi pi-plus"
          @click="openCreate"
        />
      </template>

      <AppTable
        :items="rowsData"
        :loading="loading"
        data-key="paket_id"
        :fill-viewport="false"
      >
        <template #toolbar>
          <AppTableToolbar>
            <AppTableSearchBar :loading="loading" :show-filter="false" @search="onSearch">
              <template #search>
                <InputText
                  v-model="keyword"
                  placeholder="Cari judul / metode…"
                  @keydown.enter="onSearch"
                />
                <Select
                  v-model="filterStatus"
                  :options="statusOptions"
                  option-label="label"
                  option-value="value"
                  placeholder="Status"
                  show-clear
                  @change="onSearch"
                />
              </template>
            </AppTableSearchBar>
          </AppTableToolbar>
        </template>
        <template #empty>
          <div class="ep-empty">
            <img :src="emptyTableImg" alt="" />
            <span>Belum ada paket.</span>
          </div>
        </template>
        <Column header="Judul" field="paket_judul">
          <template #body="{ data }">
            <button type="button" class="p-link" @click="openWorkspace(data)">
              {{ data.paket_judul }}
            </button>
          </template>
        </Column>
        <Column header="Metode" style="width: 10rem">
          <template #body="{ data }">
            {{ data.metode_nama || data.metode_kode || '—' }}
          </template>
        </Column>
        <Column header="HPS" style="width: 8rem">
          <template #body="{ data }">{{ money(data.paket_hps) }}</template>
        </Column>
        <Column header="Status" style="width: 8rem">
          <template #body="{ data }">
            <Tag
              :value="statusLabel(data.paket_status)"
              :severity="statusSeverity[data.paket_status] || 'secondary'"
            />
          </template>
        </Column>
        <Column header="" style="width: 6rem">
          <template #body="{ data }">
            <Button
              icon="pi pi-eye"
              text
              rounded
              aria-label="Buka ruang kerja"
              @click="openWorkspace(data)"
            />
          </template>
        </Column>
        <template #footer>
          <AppPaginatorBar
            :first="first"
            :rows="limit"
            :total-records="total"
            :rows-per-page-options="rowsPerPageOptions"
            @page="onPage"
          />
        </template>
      </AppTable>
    </EprocDomainCard>

    <!-- WORKSPACE -->
    <EprocDomainCard
      v-else
      :title="detail?.paket_judul || 'Ruang kerja paket'"
      description="Ruang kerja tahap · Stage Engine internal paket"
      icon="ti ti-package"
    >
      <template #actions>
        <Tag
          :value="statusLabel(detail?.paket_status)"
          :severity="statusSeverity[detail?.paket_status] || 'secondary'"
        />
        <Button label="Kembali" icon="pi pi-arrow-left" severity="secondary" outlined @click="backToList" />
        <Button
          v-if="can('paket_publish') && detail?.paket_status === 'draft'"
          label="Terbitkan"
          icon="pi pi-send"
          @click="publishPaket"
        />
        <Button
          v-if="can('paket_ubah_evaluasi_metode')"
          label="Profil evaluasi"
          icon="pi pi-sliders-h"
          outlined
          @click="openEvalForm"
        />
        <Button
          v-if="can('paket_dokumen_insert')"
          label="Dokumen"
          icon="pi pi-file"
          outlined
          @click="openDokumenForm"
        />
      </template>

        <div v-if="detailLoading" class="ep-empty">Memuat…</div>
        <template v-else-if="detail">
          <div class="ep-meta-grid">
            <div>
              <span class="ep-meta-label">HPS</span>
              <span class="ep-meta-value">{{ money(detail.paket_hps) }}</span>
            </div>
            <div>
              <span class="ep-meta-label">Metode</span>
              <span class="ep-meta-value">{{ detail.metode?.metode_nama || '—' }}</span>
            </div>
            <div>
              <span class="ep-meta-label">Profil evaluasi</span>
              <span class="ep-meta-value">{{ detail.evaluasi_metode_id || 'Belum dipilih' }}</span>
            </div>
          </div>

          <div class="ep-workspace">
            <div class="ep-timeline">
              <p class="ep-title" style="font-size: 0.95rem">Timeline tahap</p>
              <Message severity="info" :closable="false" class="mb-2">
                Menutup tahap tidak membuka tahap berikutnya otomatis — gunakan tombol Buka.
              </Message>
              <div
                v-for="t in detail.tahapan || []"
                :key="t.paket_tahap_id"
                class="ep-timeline-item"
                :class="{ 'is-active': selectedTahap?.paket_tahap_id === t.paket_tahap_id }"
                @click="selectedTahapId = t.paket_tahap_id"
              >
                <div class="ep-timeline-head">
                  <span class="ep-timeline-name">
                    {{ t.paket_tahap_urutan }}. {{ t.stage_name || t.tahap_nama }}
                  </span>
                  <Tag
                    :value="tahapLabel(t.paket_tahap_status)"
                    :severity="tahapSeverity[t.paket_tahap_status] || 'secondary'"
                  />
                </div>
                <small class="ep-subtitle">
                  {{ t.tahap_kode }}
                  <template v-if="t.metode_tahap_wajib === false"> · opsional</template>
                </small>
                <div class="ep-timeline-actions" @click.stop>
                  <Button
                    v-if="stageCan(t.tahap_kode, 'open') && t.paket_tahap_status === 'pending'"
                    label="Buka"
                    size="small"
                    @click="openStage(t)"
                  />
                  <Button
                    v-if="stageCan(t.tahap_kode, 'close') && t.paket_tahap_status === 'ongoing'"
                    label="Tutup"
                    size="small"
                    severity="secondary"
                    @click="closeStage(t)"
                  />
                  <Button
                    v-if="
                      stageCan(t.tahap_kode, 'close') &&
                      t.paket_tahap_status === 'pending' &&
                      t.metode_tahap_wajib === false
                    "
                    label="Lewati"
                    size="small"
                    severity="secondary"
                    outlined
                    @click="skipStage(t)"
                  />
                  <Button
                    v-if="stageCan(t.tahap_kode, 'summary')"
                    label="Ringkas"
                    size="small"
                    text
                    @click="loadSummary(t)"
                  />
                </div>
              </div>
            </div>

            <div class="ep-panel">
              <StageStubPanel :tahap="selectedTahap" :summary="stageSummary" />

              <div v-if="(detail.dokumen || []).length" class="mt-3">
                <p class="ep-title" style="font-size: 0.95rem">Dokumen</p>
                <DataTable :value="detail.dokumen" size="small" data-key="paket_dokumen_id">
                  <Column header="Jenis" field="paket_dokumen_jenis" />
                  <Column header="Nama" field="paket_dokumen_nama" />
                  <Column header="Versi" field="paket_dokumen_versi" style="width: 4rem" />
                  <Column header="Rahasia" style="width: 5rem">
                    <template #body="{ data }">
                      {{ data.paket_dokumen_rahasia ? 'Ya' : 'Tidak' }}
                    </template>
                  </Column>
                  <Column header="" style="width: 4rem">
                    <template #body="{ data }">
                      <Button
                        v-if="can('paket_dokumen_delete')"
                        icon="pi pi-trash"
                        text
                        rounded
                        severity="danger"
                        aria-label="Hapus dokumen"
                        @click="deleteDokumen(data)"
                      />
                    </template>
                  </Column>
                </DataTable>
              </div>
            </div>
          </div>
        </template>
    </EprocDomainCard>

    <!-- FORM INSERT -->
    <AppModalDialog
      v-model:visible="showForm"
      variant="primary"
      icon="pi pi-plus"
      title="Bentuk paket"
      subtitle="Dari request (boleh banyak) dan/atau item rencana"
      size="form"
      maximizable
    >
      <div class="ep-form-grid">
        <div class="ep-form-field">
          <label for="ep-request">Request disetujui (boleh beberapa)</label>
          <MultiSelect
            id="ep-request"
            v-model="form.request_ids"
            :options="requestOptions"
            option-label="label"
            option-value="value"
            placeholder="Pilih request"
            filter
            display="chip"
            fluid
          />
        </div>
        <div class="ep-form-field">
          <label for="ep-plan-item">Item rencana (opsional / plan-only)</label>
          <Select
            id="ep-plan-item"
            v-model="form.plan_item_id"
            :options="planItemOptions"
            option-label="label"
            option-value="value"
            placeholder="Tanpa rencana atau pilih item"
            show-clear
            filter
            fluid
          />
        </div>
        <div class="ep-form-field">
          <label for="ep-metode">Metode pengadaan</label>
          <Select
            id="ep-metode"
            v-model="form.metode_id"
            :options="metodeOptions"
            option-label="label"
            option-value="value"
            placeholder="Wajib — dikunci di paket"
            filter
            fluid
          />
        </div>
        <div class="ep-form-field">
          <label for="ep-eval">Profil evaluasi (opsional)</label>
          <Select
            id="ep-eval"
            v-model="form.evaluasi_metode_id"
            :options="evaluasiOptions"
            option-label="label"
            option-value="value"
            placeholder="Ikuti default metode / jenis"
            show-clear
            filter
            fluid
          />
        </div>
        <Message severity="info" :closable="false">
          Metode dikunci saat paket dibentuk. Bila unit belum mengusulkan metode, pilih di sini.
          Tahap dimaterialisasi dari pemetaan metode–tahap. HPS dan judul disalin dari request.
        </Message>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showForm = false" />
        <Button label="Simpan" icon="pi pi-check" :loading="saving" @click="savePaket" />
      </template>
    </AppModalDialog>

    <!-- FORM EVALUASI -->
    <AppModalDialog
      v-model:visible="showEvalForm"
      variant="primary"
      icon="pi pi-sliders-h"
      title="Ubah profil evaluasi"
      subtitle="Hanya sebelum evaluasi berjalan"
      size="md"
    >
      <div class="ep-form-field">
        <label for="ep-eval2">Profil evaluasi</label>
        <Select
          id="ep-eval2"
          v-model="evalForm.evaluasi_metode_id"
          :options="evaluasiOptions"
          option-label="label"
          option-value="value"
          filter
          fluid
        />
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showEvalForm = false" />
        <Button label="Simpan" :loading="saving" @click="saveEval" />
      </template>
    </AppModalDialog>

    <!-- FORM DOKUMEN -->
    <AppModalDialog
      v-model:visible="showDokumenForm"
      variant="primary"
      icon="pi pi-file"
      title="Unggah dokumen paket"
      subtitle="HPS wajib bersifat rahasia"
      size="form"
    >
      <div class="ep-form-grid">
        <div class="ep-form-field">
          <label for="ep-dj">Jenis</label>
          <Select
            id="ep-dj"
            v-model="dokumenForm.paket_dokumen_jenis"
            :options="dokumenJenisOptions"
            option-label="label"
            option-value="value"
            fluid
          />
        </div>
        <div class="ep-form-field">
          <label for="ep-dn">Nama tampilan</label>
          <InputText id="ep-dn" v-model="dokumenForm.paket_dokumen_nama" fluid />
        </div>
        <div class="ep-form-field">
          <label for="ep-du">Tautan / URL</label>
          <InputText id="ep-du" v-model="dokumenForm.paket_dokumen_url" fluid />
        </div>
        <div class="ep-form-field" style="display: flex; align-items: center; gap: 0.5rem">
          <Checkbox
            v-model="dokumenForm.paket_dokumen_rahasia"
            :binary="true"
            input-id="ep-dr"
            :disabled="dokumenForm.paket_dokumen_jenis === 'hps'"
          />
          <label for="ep-dr">Rahasia (wajib untuk HPS)</label>
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showDokumenForm = false" />
        <Button label="Simpan" :loading="saving" @click="saveDokumen" />
      </template>
    </AppModalDialog>
  </div>
</template>
