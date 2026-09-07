<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, reactive, ref } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Select from 'primevue/select';
import Tab from 'primevue/tab';
import TabList from 'primevue/tablist';
import TabPanel from 'primevue/tabpanel';
import TabPanels from 'primevue/tabpanels';
import Tabs from 'primevue/tabs';
import Tag from 'primevue/tag';
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import AppPaginatorBar from '@/components/ui/AppPaginatorBar.vue';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import emptyTableImg from '@/assets/fw-empty-table.png';
import './eproc-usulan.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'eproc-usulan';

// Dispatcher API + RBAC + toast + formatter
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError, formatCurrency } = useUtils();
/** Paginasi tabel dari Konfigurasi Tampilan. */
const { first, rows, rowsPerPageOptions, onPaginatorPage } = useFwTablePagination();

// ============================================================
// LOCAL STATE
// ============================================================
/** Error muat halaman. */
const pageError = ref('');
/** Sedang memuat list. */
const loading = ref(false);
/** Mode tampilan: list | detail. */
const viewMode = ref('list');
/** Baris usulan halaman ini. */
const rowsData = ref([]);
/** Total record server. */
const total = ref(0);
/** Keyword pencarian. */
const keyword = ref('');
/** Filter status. */
const filterStatus = ref(null);
/** Filter unit. */
const filterUnit = ref('');
/** Ringkasan data_list. */
const summary = ref(null);
/** Detail usulan aktif. */
const detail = ref(null);
/** Tab detail aktif. */
const detailTab = ref('utama');
/** Loading detail / aksi. */
const detailLoading = ref(false);
/** Dialog buat/ubah usulan. */
const showForm = ref(false);
/** Mode form: create | edit. */
const formMode = ref('create');
/** Saving flag modal. */
const saving = ref(false);
/** Dialog lampiran. */
const showDokumenForm = ref(false);
/** Dialog undangan vendor. */
const showVendorForm = ref(false);
/** Dialog sync tim. */
const showTimForm = ref(false);

/** Opsi metode. */
const metodeOptions = ref([]);
/** Opsi item rencana. */
const rencanaItemOptions = ref([]);
/** Opsi vendor aktif. */
const vendorOptions = ref([]);

/** Form header + detail. */
const form = reactive({
  usulan_id: null,
  usulan_judul: '',
  usulan_deskripsi: '',
  usulan_hps: null,
  metode_id: null,
  unit_id: '',
  rencana_item_id: null,
  usulan_ruang_lingkup: '',
  usulan_justifikasi: '',
  usulan_penunjukan_ke: '',
  usulan_potensi_kenaikan_harga: '',
});

/** Form lampiran. */
const dokumenForm = reactive({
  usulan_dokumen_jenis: '',
  usulan_dokumen_url: '',
  usulan_dokumen_nama: '',
});

/** Vendor terpilih untuk undangan. */
const vendorPick = ref(null);

/** Anggota tim manual (teks user_id,peran per baris). */
const timText = ref('');

/** Opsi filter status. */
const statusOptions = [
  { label: 'Semua status', value: null },
  { label: 'Draf', value: 'draft' },
  { label: 'Dikirim', value: 'dikirim' },
  { label: 'Pending', value: 'pending' },
  { label: 'Disetujui', value: 'disetujui' },
  { label: 'Ditolak', value: 'ditolak' },
  { label: 'Dikembalikan', value: 'dikembalikan' },
];

/** Severity Tag per status. */
const statusSeverity = {
  draft: 'secondary',
  dikirim: 'info',
  pending: 'warn',
  disetujui: 'success',
  ditolak: 'danger',
  dikembalikan: 'contrast',
};

/** Form mandiri aktif menurut flag. */
const standaloneActive = computed(
  () => summary.value?.standalone_active !== false && summary.value?.request_form !== 'embedded_in_letter',
);
/** Label plan type. */
const planTypeLabel = computed(() => String(summary.value?.plan_type ?? 'none').toUpperCase());
/** Detail boleh diedit. */
const detailEditable = computed(() => {
  const s = detail.value?.usulan_status;
  return s === 'draft' || s === 'dikembalikan';
});
/** Boleh submit. */
const canSubmit = computed(
  () =>
    standaloneActive.value &&
    can('usulan_submit') &&
    (detail.value?.usulan_status === 'draft' || detail.value?.usulan_status === 'dikembalikan'),
);

/** Payload list: array langsung atau legacy terbungkus. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Label status bahasa Indonesia. */
function statusLabel(status) {
  const map = {
    draft: 'Draf',
    dikirim: 'Dikirim',
    pending: 'Menunggu approval',
    disetujui: 'Disetujui',
    ditolak: 'Ditolak',
    dikembalikan: 'Dikembalikan',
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

/** Muat picklist metode/rencana/vendor. */
async function loadPicklists() {
  try {
    if (can('usulan_metode_picklist') || can('data_list')) {
      const res = await module(MODULE_ID, 'usulan', 'metode_picklist', {});
      metodeOptions.value = unwrapList(res.result).map((m) => ({
        label: `${m.metode_nama} (${m.metode_kode})`,
        value: m.metode_id,
      }));
    }
  } catch {
    metodeOptions.value = [];
  }
  try {
    if (can('usulan_rencana_item_picklist') || can('data_list')) {
      const res = await module(MODULE_ID, 'usulan', 'rencana_item_picklist', {});
      rencanaItemOptions.value = unwrapList(res.result).map((m) => ({
        label: `${m.rencana_item_nama} · saldo ${money(m.rencana_item_saldo)}`,
        value: m.rencana_item_id,
      }));
    }
  } catch {
    rencanaItemOptions.value = [];
  }
  try {
    if (can('usulan_vendor_picklist') || can('data_list')) {
      const res = await module(MODULE_ID, 'usulan', 'vendor_picklist', {});
      vendorOptions.value = unwrapList(res.result).map((m) => ({
        label: `${m.vendor_nama}${m.vendor_npwp ? ` · ${m.vendor_npwp}` : ''}`,
        value: m.vendor_id,
      }));
    }
  } catch {
    vendorOptions.value = [];
  }
}

/** Muat ringkasan + list. */
async function boot() {
  pageError.value = '';
  loading.value = true;
  try {
    const meta = await module(MODULE_ID, 'data', 'list', {});
    summary.value = meta?.result ?? meta;
    await loadPicklists();
    await loadList();
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Muat daftar usulan. */
async function loadList() {
  if (!can('usulan_list') && !can('data_list')) {
    rowsData.value = [];
    total.value = 0;
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    const page = Math.floor(first.value / rows.value) + 1;
    const res = await module(MODULE_ID, 'usulan', 'list', {
      page,
      limit: rows.value,
      keyword: keyword.value || undefined,
      unit_id: filterUnit.value || undefined,
      usulan_status: filterStatus.value || undefined,
    });
    rowsData.value = unwrapList(res.result);
    total.value = Number(res.total ?? res.result?.total ?? 0);
    if (res.summary) {
      summary.value = { ...(summary.value || {}), ...res.summary };
    }
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Terapkan filter & reload dari halaman 1. */
async function applyFilter() {
  first.value = 0;
  await loadList();
}

/** Buka detail usulan. */
async function openDetail(row) {
  detailLoading.value = true;
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'usulan', 'get', { usulan_id: row.usulan_id });
    detail.value = res?.result ?? res;
    detailTab.value = 'utama';
    viewMode.value = 'detail';
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    detailLoading.value = false;
  }
}

/** Kembali ke list. */
function backToList() {
  detail.value = null;
  viewMode.value = 'list';
  loadList();
}

/** Reset form usulan. */
function resetForm() {
  form.usulan_id = null;
  form.usulan_judul = '';
  form.usulan_deskripsi = '';
  form.usulan_hps = null;
  form.metode_id = null;
  form.unit_id = '';
  form.rencana_item_id = null;
  form.usulan_ruang_lingkup = '';
  form.usulan_justifikasi = '';
  form.usulan_penunjukan_ke = '';
  form.usulan_potensi_kenaikan_harga = '';
}

/** Buka dialog buat. */
function openCreate() {
  formMode.value = 'create';
  resetForm();
  showForm.value = true;
}

/** Buka dialog ubah dari detail. */
function openEdit() {
  if (!detail.value) return;
  formMode.value = 'edit';
  form.usulan_id = detail.value.usulan_id;
  form.usulan_judul = detail.value.usulan_judul || '';
  form.usulan_deskripsi = detail.value.usulan_deskripsi || '';
  form.usulan_hps = detail.value.usulan_hps != null ? Number(detail.value.usulan_hps) : null;
  form.metode_id = detail.value.metode_id || null;
  form.unit_id = detail.value.unit_id || '';
  form.rencana_item_id = detail.value.rencana_item_id || null;
  const d = detail.value.detail || {};
  form.usulan_ruang_lingkup = d.usulan_ruang_lingkup || '';
  form.usulan_justifikasi = d.usulan_justifikasi || '';
  form.usulan_penunjukan_ke = d.usulan_penunjukan_ke || '';
  form.usulan_potensi_kenaikan_harga = d.usulan_potensi_kenaikan_harga || '';
  showForm.value = true;
}

/** Simpan create/update. */
async function saveForm() {
  saving.value = true;
  try {
    const payload = {
      usulan_judul: form.usulan_judul,
      usulan_deskripsi: form.usulan_deskripsi,
      usulan_hps: form.usulan_hps,
      metode_id: form.metode_id,
      unit_id: form.unit_id || null,
      rencana_item_id: form.rencana_item_id,
      detail: {
        usulan_ruang_lingkup: form.usulan_ruang_lingkup,
        usulan_justifikasi: form.usulan_justifikasi,
        usulan_penunjukan_ke: form.usulan_penunjukan_ke,
        usulan_potensi_kenaikan_harga: form.usulan_potensi_kenaikan_harga,
      },
    };
    if (formMode.value === 'create') {
      const res = await module(MODULE_ID, 'usulan', 'insert', payload);
      toast.success(res.message || 'Usulan dibuat.');
      showForm.value = false;
      const id = res.result?.usulan_id ?? res.result?.result?.usulan_id;
      if (id) {
        await openDetail({ usulan_id: id });
      } else {
        await loadList();
      }
    } else {
      await module(MODULE_ID, 'usulan', 'update', { ...payload, usulan_id: form.usulan_id });
      toast.success('Usulan diperbarui.');
      showForm.value = false;
      await openDetail({ usulan_id: form.usulan_id });
    }
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Ajukan usulan. */
async function submitUsulan() {
  if (!detail.value) return;
  const ok = await confirm(
    'Ajukan usulan?',
    'Setelah diajukan, usulan terkunci sampai dikembalikan atau diputuskan.',
  );
  if (!ok) return;
  detailLoading.value = true;
  try {
    const res = await module(MODULE_ID, 'usulan', 'submit', { usulan_id: detail.value.usulan_id });
    toast.success(res.message || 'Usulan diajukan.');
    await openDetail({ usulan_id: detail.value.usulan_id });
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    detailLoading.value = false;
  }
}

/** Buka form lampiran. */
function openDokumenForm() {
  dokumenForm.usulan_dokumen_jenis = '';
  dokumenForm.usulan_dokumen_url = '';
  dokumenForm.usulan_dokumen_nama = '';
  showDokumenForm.value = true;
}

/** Simpan lampiran. */
async function saveDokumen() {
  if (!detail.value) return;
  saving.value = true;
  try {
    await module(MODULE_ID, 'usulan_dokumen', 'insert', {
      usulan_id: detail.value.usulan_id,
      ...dokumenForm,
    });
    toast.success('Lampiran ditambahkan.');
    showDokumenForm.value = false;
    await openDetail({ usulan_id: detail.value.usulan_id });
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Hapus lampiran. */
async function deleteDokumen(row) {
  if (!detail.value) return;
  const ok = await confirm('Hapus lampiran?', row.usulan_dokumen_nama || row.usulan_dokumen_jenis || '');
  if (!ok) return;
  try {
    await module(MODULE_ID, 'usulan_dokumen', 'delete', {
      usulan_id: detail.value.usulan_id,
      usulan_dokumen_id: row.usulan_dokumen_id,
    });
    toast.success('Lampiran dihapus.');
    await openDetail({ usulan_id: detail.value.usulan_id });
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Buka form vendor. */
function openVendorForm() {
  vendorPick.value = null;
  showVendorForm.value = true;
}

/** Undang vendor. */
async function addVendor() {
  if (!detail.value || !vendorPick.value) return;
  saving.value = true;
  try {
    await module(MODULE_ID, 'usulan_vendor', 'add', {
      usulan_id: detail.value.usulan_id,
      vendor_id: vendorPick.value,
    });
    toast.success('Penyedia diundang.');
    showVendorForm.value = false;
    await openDetail({ usulan_id: detail.value.usulan_id });
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Hapus undangan vendor. */
async function removeVendor(row) {
  if (!detail.value) return;
  const ok = await confirm('Hapus undangan?', row.vendor_nama || row.vendor_id || '');
  if (!ok) return;
  try {
    await module(MODULE_ID, 'usulan_vendor', 'remove', {
      usulan_id: detail.value.usulan_id,
      usulan_vendor_id: row.usulan_vendor_id,
    });
    toast.success('Undangan dihapus.');
    await openDetail({ usulan_id: detail.value.usulan_id });
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Buka form tim. */
function openTimForm() {
  const manual = (detail.value?.tim || []).filter((t) => !t.usulan_tim_otomatis);
  timText.value = manual.map((t) => `${t.user_id},${t.usulan_tim_peran || 'anggota'}`).join('\n');
  showTimForm.value = true;
}

/** Simpan sync tim. */
async function saveTim() {
  if (!detail.value) return;
  saving.value = true;
  try {
    const members = timText.value
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [user_id, peran] = line.split(',').map((x) => x.trim());
        return { user_id, usulan_tim_peran: peran || 'anggota' };
      });
    await module(MODULE_ID, 'usulan_tim', 'sync', {
      usulan_id: detail.value.usulan_id,
      members,
    });
    toast.success('Tim disinkronkan.');
    showTimForm.value = false;
    await openDetail({ usulan_id: detail.value.usulan_id });
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Ganti halaman paginator. */
async function onPage(event) {
  onPaginatorPage(event);
  await loadList();
}

onMounted(() => {
  boot();
});
</script>

<template>
  <div
    class="module-eproc-usulan"
    :class="{ 'fw-dialog-host': showForm || showDokumenForm || showVendorForm || showTimForm }"
  >
    <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

    <!-- ── LIST ── -->
    <div v-if="viewMode === 'list'" class="eu-shell">
      <header class="eu-shell-header">
        <div class="eu-shell-header-text">
          <h1 class="eu-title">Usulan Pengadaan</h1>
          <p class="eu-subtitle">
            Ajukan permintaan pengadaan, lampirkan dokumen, susun tim, dan undang penyedia.
          </p>
        </div>
        <div class="eu-shell-header-actions">
          <Tag
            v-if="summary"
            :value="`Rencana: ${planTypeLabel} · ${summary.plan_binding || 'loose'}`"
            severity="info"
          />
          <Button
            v-if="can('usulan_insert') && standaloneActive"
            label="Buat usulan"
            icon="pi pi-plus"
            @click="openCreate"
          />
        </div>
      </header>

      <div class="eu-shell-body">
        <Message v-if="summary && !standaloneActive" severity="warn" :closable="false">
          Bentuk surat tertanam belum aktif. Modul ini hanya mendukung form mandiri.
        </Message>

        <div class="eu-toolbar">
          <InputText
            v-model="keyword"
            placeholder="Cari judul…"
            aria-label="Cari usulan"
            @keydown.enter="applyFilter"
          />
          <InputText
            v-model="filterUnit"
            placeholder="Kode unit"
            aria-label="Filter unit"
            @keydown.enter="applyFilter"
          />
          <Select
            v-model="filterStatus"
            :options="statusOptions"
            option-label="label"
            option-value="value"
            placeholder="Status"
            class="w-12rem"
          />
          <Button label="Terapkan" icon="pi pi-filter" severity="secondary" outlined @click="applyFilter" />
          <Button
            icon="pi pi-refresh"
            severity="secondary"
            text
            aria-label="Muat ulang"
            :loading="loading"
            @click="loadList"
          />
        </div>

        <DataTable
          :value="rowsData"
          :loading="loading"
          data-key="usulan_id"
          size="small"
          striped-rows
          class="eu-table"
        >
          <template #empty>
            <div class="eu-empty">
              <img :src="emptyTableImg" alt="" />
              <span>Belum ada usulan.</span>
            </div>
          </template>
          <Column field="usulan_judul" header="Judul" />
          <Column field="unit_id" header="Unit" style="width: 7rem">
            <template #body="{ data }">{{ data.unit_id || '—' }}</template>
          </Column>
          <Column field="usulan_hps" header="HPS" style="width: 9rem">
            <template #body="{ data }">
              <div class="eu-money">{{ money(data.usulan_hps) }}</div>
            </template>
          </Column>
          <Column field="usulan_status" header="Status" style="width: 10rem">
            <template #body="{ data }">
              <Tag
                :value="statusLabel(data.usulan_status)"
                :severity="statusSeverity[data.usulan_status] || 'secondary'"
              />
            </template>
          </Column>
          <Column header="" style="width: 6rem">
            <template #body="{ data }">
              <Button
                v-if="can('usulan_get')"
                label="Detail"
                size="small"
                text
                @click="openDetail(data)"
              />
            </template>
          </Column>
        </DataTable>
      </div>

      <footer class="eu-shell-footer">
        <AppPaginatorBar
          :first="first"
          :rows="rows"
          :total-records="total"
          :rows-per-page-options="rowsPerPageOptions"
          @page="onPage"
        />
      </footer>
    </div>

    <!-- ── DETAIL ── -->
    <div v-else-if="viewMode === 'detail' && detail" class="eu-shell">
      <header class="eu-shell-header">
        <div class="eu-shell-header-text">
          <h1 class="eu-title">{{ detail.usulan_judul }}</h1>
          <p class="eu-subtitle">Unit {{ detail.unit_id || '—' }} · HPS {{ money(detail.usulan_hps) }}</p>
        </div>
        <div class="eu-shell-header-actions">
          <Tag
            :value="statusLabel(detail.usulan_status)"
            :severity="statusSeverity[detail.usulan_status] || 'secondary'"
          />
          <Button label="Kembali" icon="pi pi-arrow-left" severity="secondary" outlined @click="backToList" />
          <Button
            v-if="can('usulan_update') && detailEditable && standaloneActive"
            label="Ubah"
            icon="pi pi-pencil"
            severity="secondary"
            outlined
            @click="openEdit"
          />
          <Button
            v-if="canSubmit"
            label="Ajukan"
            icon="pi pi-send"
            :loading="detailLoading"
            @click="submitUsulan"
          />
        </div>
      </header>

      <div class="eu-shell-body">
        <Tabs v-model:value="detailTab">
          <TabList>
            <Tab value="utama">
              <span class="inline-flex align-items-center gap-2">
                <i class="pi pi-file" aria-hidden="true" /> Data utama
              </span>
            </Tab>
            <Tab value="detail">
              <span class="inline-flex align-items-center gap-2">
                <i class="pi pi-list" aria-hidden="true" /> Detail
              </span>
            </Tab>
            <Tab value="dokumen">
              <span class="inline-flex align-items-center gap-2">
                <i class="pi pi-paperclip" aria-hidden="true" /> Lampiran
              </span>
            </Tab>
            <Tab value="tim">
              <span class="inline-flex align-items-center gap-2">
                <i class="pi pi-users" aria-hidden="true" /> Tim
              </span>
            </Tab>
            <Tab value="vendor">
              <span class="inline-flex align-items-center gap-2">
                <i class="pi pi-building" aria-hidden="true" /> Vendor
              </span>
            </Tab>
          </TabList>
          <TabPanels>
            <TabPanel value="utama">
              <div class="eu-panel">
                <dl class="eu-dl">
                  <dt>Judul</dt>
                  <dd>{{ detail.usulan_judul }}</dd>
                  <dt>Deskripsi</dt>
                  <dd>{{ detail.usulan_deskripsi || '—' }}</dd>
                  <dt>Metode</dt>
                  <dd>
                    {{
                      detail.metode
                        ? `${detail.metode.metode_nama} (${detail.metode.metode_kode})`
                        : detail.metode_id || '—'
                    }}
                  </dd>
                  <dt>Item rencana</dt>
                  <dd>
                    {{
                      detail.rencana_item
                        ? `${detail.rencana_item.rencana_item_nama} · saldo ${money(detail.rencana_item.rencana_item_saldo)}`
                        : detail.rencana_item_id || '—'
                    }}
                  </dd>
                  <dt>Mode ikatan</dt>
                  <dd>{{ detail.plan_binding || summary?.plan_binding || 'loose' }}</dd>
                  <dt>Status</dt>
                  <dd>{{ statusLabel(detail.usulan_status) }}</dd>
                </dl>
              </div>
            </TabPanel>

            <TabPanel value="detail">
              <div class="eu-panel">
                <dl class="eu-dl">
                  <dt>Ruang lingkup</dt>
                  <dd>{{ detail.detail?.usulan_ruang_lingkup || '—' }}</dd>
                  <dt>Justifikasi</dt>
                  <dd>{{ detail.detail?.usulan_justifikasi || '—' }}</dd>
                  <dt>Penunjukan ke</dt>
                  <dd>{{ detail.detail?.usulan_penunjukan_ke || '—' }}</dd>
                  <dt>Potensi kenaikan</dt>
                  <dd>{{ detail.detail?.usulan_potensi_kenaikan_harga || '—' }}</dd>
                </dl>
              </div>
            </TabPanel>

            <TabPanel value="dokumen">
              <div class="eu-toolbar">
                <strong>Lampiran</strong>
                <Button
                  v-if="can('usulan_dokumen_insert') && detailEditable"
                  class="ml-auto"
                  label="Tambah"
                  icon="pi pi-plus"
                  size="small"
                  @click="openDokumenForm"
                />
              </div>
              <DataTable :value="detail.dokumen || []" data-key="usulan_dokumen_id" size="small" class="eu-table">
                <template #empty>
                  <div class="eu-empty"><span>Belum ada lampiran.</span></div>
                </template>
                <Column field="usulan_dokumen_jenis" header="Jenis" />
                <Column field="usulan_dokumen_nama" header="Nama">
                  <template #body="{ data }">{{ data.usulan_dokumen_nama || '—' }}</template>
                </Column>
                <Column field="usulan_dokumen_url" header="Tautan" />
                <Column header="" style="width: 5rem">
                  <template #body="{ data }">
                    <Button
                      v-if="can('usulan_dokumen_delete') && detailEditable"
                      icon="pi pi-trash"
                      severity="danger"
                      text
                      size="small"
                      aria-label="Hapus lampiran"
                      @click="deleteDokumen(data)"
                    />
                  </template>
                </Column>
              </DataTable>
            </TabPanel>

            <TabPanel value="tim">
              <div class="eu-toolbar">
                <strong>Anggota tim</strong>
                <span class="eu-muted">Anggota otomatis (kepatuhan/keu) tidak dihapus saat sync manual.</span>
                <Button
                  v-if="can('usulan_tim_sync') && detailEditable"
                  class="ml-auto"
                  label="Sinkron tim"
                  icon="pi pi-sync"
                  size="small"
                  @click="openTimForm"
                />
              </div>
              <DataTable :value="detail.tim || []" data-key="usulan_tim_id" size="small" class="eu-table">
                <template #empty>
                  <div class="eu-empty"><span>Belum ada anggota tim.</span></div>
                </template>
                <Column field="user_id" header="User" />
                <Column field="usulan_tim_peran" header="Peran" />
                <Column field="usulan_tim_otomatis" header="Otomatis" style="width: 6rem">
                  <template #body="{ data }">
                    <Tag :value="data.usulan_tim_otomatis ? 'Ya' : 'Tidak'" :severity="data.usulan_tim_otomatis ? 'info' : 'secondary'" />
                  </template>
                </Column>
              </DataTable>
            </TabPanel>

            <TabPanel value="vendor">
              <div class="eu-toolbar">
                <strong>Penyedia diundang</strong>
                <Button
                  v-if="can('usulan_vendor_add') && detailEditable"
                  class="ml-auto"
                  label="Undang"
                  icon="pi pi-plus"
                  size="small"
                  @click="openVendorForm"
                />
              </div>
              <DataTable :value="detail.vendors || []" data-key="usulan_vendor_id" size="small" class="eu-table">
                <template #empty>
                  <div class="eu-empty"><span>Belum ada undangan penyedia.</span></div>
                </template>
                <Column field="vendor_nama" header="Nama">
                  <template #body="{ data }">{{ data.vendor_nama || data.vendor_id }}</template>
                </Column>
                <Column field="vendor_npwp" header="NPWP">
                  <template #body="{ data }">{{ data.vendor_npwp || '—' }}</template>
                </Column>
                <Column header="" style="width: 5rem">
                  <template #body="{ data }">
                    <Button
                      v-if="can('usulan_vendor_remove') && detailEditable"
                      icon="pi pi-trash"
                      severity="danger"
                      text
                      size="small"
                      aria-label="Hapus undangan"
                      @click="removeVendor(data)"
                    />
                  </template>
                </Column>
              </DataTable>
            </TabPanel>
          </TabPanels>
        </Tabs>
      </div>

      <footer class="eu-shell-footer">
        <span class="eu-muted">Setelah disetujui, usulan menjadi sumber satu paket (modul paket).</span>
      </footer>
    </div>

    <!-- Dialog form usulan -->
    <AppModalDialog
      v-model:visible="showForm"
      variant="primary"
      icon="pi pi-file-edit"
      :title="formMode === 'create' ? 'Buat usulan' : 'Ubah usulan'"
      subtitle="Lengkapi data utama dan detail"
      size="form"
      maximizable
    >
      <div class="eu-form-grid">
        <div class="eu-field" style="grid-column: 1 / -1">
          <label for="eu-judul">Judul</label>
          <InputText id="eu-judul" v-model="form.usulan_judul" class="w-full" />
        </div>
        <div class="eu-field" style="grid-column: 1 / -1">
          <label for="eu-deskripsi">Deskripsi</label>
          <Textarea id="eu-deskripsi" v-model="form.usulan_deskripsi" rows="3" class="w-full" />
        </div>
        <div class="eu-field">
          <label for="eu-hps">HPS</label>
          <InputNumber id="eu-hps" v-model="form.usulan_hps" mode="currency" currency="IDR" locale="id-ID" class="w-full" />
        </div>
        <div class="eu-field">
          <label for="eu-unit">Unit</label>
          <InputText id="eu-unit" v-model="form.unit_id" class="w-full" />
        </div>
        <div class="eu-field">
          <label for="eu-metode">Metode</label>
          <Select
            id="eu-metode"
            v-model="form.metode_id"
            :options="metodeOptions"
            option-label="label"
            option-value="value"
            placeholder="Pilih metode"
            class="w-full"
            filter
          />
        </div>
        <div class="eu-field">
          <label for="eu-rencana">Item rencana</label>
          <Select
            id="eu-rencana"
            v-model="form.rencana_item_id"
            :options="rencanaItemOptions"
            option-label="label"
            option-value="value"
            placeholder="Opsional / wajib (strict)"
            class="w-full"
            filter
            show-clear
          />
        </div>
        <div class="eu-field" style="grid-column: 1 / -1">
          <label for="eu-lingkup">Ruang lingkup</label>
          <Textarea id="eu-lingkup" v-model="form.usulan_ruang_lingkup" rows="2" class="w-full" />
        </div>
        <div class="eu-field" style="grid-column: 1 / -1">
          <label for="eu-justifikasi">Justifikasi (wajib bila penunjukan)</label>
          <Textarea id="eu-justifikasi" v-model="form.usulan_justifikasi" rows="2" class="w-full" />
        </div>
        <div class="eu-field">
          <label for="eu-penunjukan">Penunjukan ke</label>
          <InputText id="eu-penunjukan" v-model="form.usulan_penunjukan_ke" class="w-full" />
        </div>
        <div class="eu-field">
          <label for="eu-kenaikan">Potensi kenaikan harga</label>
          <InputText id="eu-kenaikan" v-model="form.usulan_potensi_kenaikan_harga" class="w-full" />
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showForm = false" />
        <Button label="Simpan" icon="pi pi-check" :loading="saving" @click="saveForm" />
      </template>
    </AppModalDialog>

    <!-- Dialog lampiran -->
    <AppModalDialog
      v-model:visible="showDokumenForm"
      variant="primary"
      icon="pi pi-paperclip"
      title="Tambah lampiran"
      size="md"
    >
      <div class="eu-form-grid">
        <div class="eu-field">
          <label for="eu-dok-jenis">Jenis</label>
          <InputText id="eu-dok-jenis" v-model="dokumenForm.usulan_dokumen_jenis" class="w-full" />
        </div>
        <div class="eu-field">
          <label for="eu-dok-nama">Nama</label>
          <InputText id="eu-dok-nama" v-model="dokumenForm.usulan_dokumen_nama" class="w-full" />
        </div>
        <div class="eu-field" style="grid-column: 1 / -1">
          <label for="eu-dok-url">Tautan / path</label>
          <InputText id="eu-dok-url" v-model="dokumenForm.usulan_dokumen_url" class="w-full" />
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showDokumenForm = false" />
        <Button label="Simpan" :loading="saving" @click="saveDokumen" />
      </template>
    </AppModalDialog>

    <!-- Dialog vendor -->
    <AppModalDialog
      v-model:visible="showVendorForm"
      variant="primary"
      icon="pi pi-building"
      title="Undang penyedia"
      size="md"
    >
      <div class="eu-field">
        <label for="eu-vendor">Penyedia aktif</label>
        <Select
          id="eu-vendor"
          v-model="vendorPick"
          :options="vendorOptions"
          option-label="label"
          option-value="value"
          placeholder="Pilih penyedia"
          class="w-full"
          filter
        />
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showVendorForm = false" />
        <Button label="Undang" :loading="saving" :disabled="!vendorPick" @click="addVendor" />
      </template>
    </AppModalDialog>

    <!-- Dialog tim -->
    <AppModalDialog
      v-model:visible="showTimForm"
      variant="primary"
      icon="pi pi-users"
      title="Sinkron anggota tim"
      subtitle="Satu baris: user_id,peran — anggota otomatis tetap dipertahankan"
      size="md"
    >
      <div class="eu-field">
        <label for="eu-tim">Anggota manual</label>
        <Textarea id="eu-tim" v-model="timText" rows="6" class="w-full" placeholder="user01,ketua&#10;user02,anggota" />
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showTimForm = false" />
        <Button label="Simpan" :loading="saving" @click="saveTim" />
      </template>
    </AppModalDialog>
  </div>
</template>
