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
import Tag from 'primevue/tag';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import AppPaginatorBar from '@/components/ui/AppPaginatorBar.vue';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import emptyTableImg from '@/assets/fw-empty-table.png';
import './eproc-rencana.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'eproc-rencana';

// Dispatcher API + RBAC + toast + formatter
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirm, confirmDelete } = useSwal();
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
/** Baris rencana halaman ini. */
const rowsData = ref([]);
/** Total record server. */
const total = ref(0);
/** Filter tahun. */
const filterTahun = ref(new Date().getFullYear());
/** Filter unit. */
const filterUnit = ref('');
/** Ringkasan data_list (plan_type, binding). */
const summary = ref(null);
/** Detail rencana aktif. */
const detail = ref(null);
/** Loading detail / aksi. */
const detailLoading = ref(false);
/** Dialog buat/ubah header. */
const showHeaderForm = ref(false);
/** Mode form header: create | edit. */
const headerFormMode = ref('create');
/** Dialog item. */
const showItemForm = ref(false);
/** Mode form item: create | edit. */
const itemFormMode = ref('create');
/** Saving flag modal. */
const saving = ref(false);

/** Form header rencana. */
const headerForm = reactive({
  rencana_id: null,
  rencana_tahun: new Date().getFullYear(),
  unit_id: '',
});

/** Form item pagu. */
const itemForm = reactive({
  rencana_item_id: null,
  rencana_item_nama: '',
  rencana_item_pagu: null,
  rencana_item_kategori: null,
});

/** Opsi kategori item. */
const kategoriOptions = [
  { label: '—', value: null },
  { label: 'CAPEX', value: 'capex' },
  { label: 'OPEX', value: 'opex' },
];

/** Opsi status untuk Tag. */
const statusSeverity = {
  draft: 'secondary',
  menunggu_approval: 'warn',
  aktif: 'success',
  ditolak: 'danger',
  arsip: 'contrast',
};

/** Fitur rencana aktif menurut flag tenant. */
const planEnabled = computed(() => summary.value?.plan_enabled !== false && summary.value?.plan_type !== 'none');
/** Label tipe rencana aktif. */
const planTypeLabel = computed(() => String(summary.value?.plan_type ?? 'none').toUpperCase());
/** Boleh submit. */
const canSubmit = computed(() => planEnabled.value && can('rencana_submit'));

/** Payload list: array langsung atau legacy terbungkus. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Label status bahasa Indonesia. */
function statusLabel(status) {
  const map = {
    draft: 'Draf',
    menunggu_approval: 'Menunggu approval',
    aktif: 'Aktif',
    ditolak: 'Ditolak',
    arsip: 'Arsip',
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

/** Muat ringkasan + list. */
async function boot() {
  pageError.value = '';
  loading.value = true;
  try {
    const meta = await module(MODULE_ID, 'data', 'list', {});
    summary.value = meta?.result ?? meta;
    await loadList();
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Muat daftar rencana. */
async function loadList() {
  if (!can('rencana_list') && !can('data_list')) {
    rowsData.value = [];
    total.value = 0;
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    const page = Math.floor(first.value / rows.value) + 1;
    const res = await module(MODULE_ID, 'rencana', 'list', {
      page,
      limit: rows.value,
      rencana_tahun: filterTahun.value || undefined,
      unit_id: filterUnit.value || undefined,
    });
    rowsData.value = unwrapList(res.result);
    total.value = Number(res.total ?? res.result?.total ?? 0);
    if (res.summary) {
      summary.value = { ...(summary.value || {}), ...res.summary, plan_enabled: res.summary.plan_type !== 'none' };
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

/** Buka detail rencana. */
async function openDetail(row) {
  detailLoading.value = true;
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'rencana', 'get', { rencana_id: row.rencana_id });
    detail.value = res?.result ?? res;
    viewMode.value = 'detail';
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
  loadList();
}

/** Buka dialog buat rencana. */
function openCreate() {
  headerFormMode.value = 'create';
  headerForm.rencana_id = null;
  headerForm.rencana_tahun = filterTahun.value || new Date().getFullYear();
  headerForm.unit_id = filterUnit.value || '';
  showHeaderForm.value = true;
}

/** Buka dialog ubah header. */
function openEditHeader() {
  if (!detail.value) return;
  headerFormMode.value = 'edit';
  headerForm.rencana_id = detail.value.rencana_id;
  headerForm.rencana_tahun = detail.value.rencana_tahun;
  headerForm.unit_id = detail.value.unit_id || '';
  showHeaderForm.value = true;
}

/** Simpan header create/edit. */
async function saveHeader() {
  saving.value = true;
  try {
    if (headerFormMode.value === 'create') {
      const res = await module(MODULE_ID, 'rencana', 'insert', {
        rencana_tahun: headerForm.rencana_tahun,
        unit_id: headerForm.unit_id || null,
      });
      toast.success(res?.message || 'Rencana dibuat.');
      showHeaderForm.value = false;
      const id = res?.result?.rencana_id ?? res?.result?.result?.rencana_id;
      if (id) {
        await openDetail({ rencana_id: id });
      } else {
        await loadList();
      }
    } else {
      const res = await module(MODULE_ID, 'rencana', 'update', {
        rencana_id: headerForm.rencana_id,
        rencana_tahun: headerForm.rencana_tahun,
        unit_id: headerForm.unit_id || null,
      });
      toast.success(res?.message || 'Rencana diperbarui.');
      showHeaderForm.value = false;
      await openDetail({ rencana_id: headerForm.rencana_id });
    }
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Buka form item baru. */
function openCreateItem() {
  itemFormMode.value = 'create';
  itemForm.rencana_item_id = null;
  itemForm.rencana_item_nama = '';
  itemForm.rencana_item_pagu = null;
  itemForm.rencana_item_kategori = null;
  showItemForm.value = true;
}

/** Buka form ubah item. */
function openEditItem(item) {
  itemFormMode.value = 'edit';
  itemForm.rencana_item_id = item.rencana_item_id;
  itemForm.rencana_item_nama = item.rencana_item_nama;
  itemForm.rencana_item_pagu = Number(item.rencana_item_pagu);
  itemForm.rencana_item_kategori = item.rencana_item_kategori ?? null;
  showItemForm.value = true;
}

/** Simpan item. */
async function saveItem() {
  if (!detail.value) return;
  saving.value = true;
  try {
    if (itemFormMode.value === 'create') {
      const res = await module(MODULE_ID, 'rencana_item', 'insert', {
        rencana_id: detail.value.rencana_id,
        rencana_item_nama: itemForm.rencana_item_nama,
        rencana_item_pagu: itemForm.rencana_item_pagu,
        rencana_item_kategori: itemForm.rencana_item_kategori,
      });
      toast.success(res?.message || 'Item ditambahkan.');
    } else {
      const res = await module(MODULE_ID, 'rencana_item', 'update', {
        rencana_item_id: itemForm.rencana_item_id,
        rencana_item_nama: itemForm.rencana_item_nama,
        rencana_item_pagu: itemForm.rencana_item_pagu,
        rencana_item_kategori: itemForm.rencana_item_kategori,
      });
      toast.success(res?.message || 'Item diperbarui.');
    }
    showItemForm.value = false;
    await openDetail({ rencana_id: detail.value.rencana_id });
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Hapus item. */
async function deleteItem(item) {
  const ok = await confirmDelete('Hapus item?', `Item «${item.rencana_item_nama}» akan dihapus.`);
  if (!ok) return;
  try {
    const res = await module(MODULE_ID, 'rencana_item', 'delete', {
      rencana_item_id: item.rencana_item_id,
    });
    toast.success(res?.message || 'Item dihapus.');
    await openDetail({ rencana_id: detail.value.rencana_id });
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Ajukan / aktifkan rencana. */
async function submitRencana() {
  if (!detail.value) return;
  const ok = await confirm(
    'Ajukan rencana?',
    detail.value.rencana_tipe === 'rup'
      ? 'RUP akan dikirim ke alur persetujuan.'
      : 'Rencana akan diaktifkan langsung.',
  );
  if (!ok) return;
  detailLoading.value = true;
  try {
    const res = await module(MODULE_ID, 'rencana', 'submit', {
      rencana_id: detail.value.rencana_id,
    });
    toast.success(res?.message || 'Rencana diajukan.');
    await openDetail({ rencana_id: detail.value.rencana_id });
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    detailLoading.value = false;
  }
}

/** Header boleh diedit. */
const detailEditable = computed(() => {
  const s = detail.value?.rencana_status;
  return s === 'draft' || s === 'ditolak';
});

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
  <div class="module-eproc-rencana" :class="{ 'fw-dialog-host': showHeaderForm || showItemForm }">
    <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

    <!-- ── LIST ── -->
    <div v-if="viewMode === 'list'" class="er-shell">
      <header class="er-shell-header">
        <div class="er-shell-header-text">
          <h1 class="er-title">Rencana Anggaran</h1>
          <p class="er-subtitle">
            Susun rencana {{ planTypeLabel }} per tahun dan unit; kelola item pagu dan saldo.
          </p>
        </div>
        <div class="er-shell-header-actions">
          <Tag
            v-if="summary"
            :value="planEnabled ? `Aktif: ${planTypeLabel}` : 'Nonaktif (none)'"
            :severity="planEnabled ? 'success' : 'warn'"
          />
          <Button
            v-if="can('rencana_insert') && planEnabled"
            label="Buat rencana"
            icon="pi pi-plus"
            @click="openCreate"
          />
        </div>
      </header>

      <div class="er-shell-body">
        <Message v-if="summary && !planEnabled" severity="warn" :closable="false">
          Fitur rencana nonaktif untuk organisasi ini (plan_type=none). Atur jenis rencana di Konfigurasi
          Mesin Pengadaan bila ingin memakai modul ini.
        </Message>

        <div class="er-toolbar">
          <InputNumber
            v-model="filterTahun"
            input-id="er-tahun"
            :use-grouping="false"
            placeholder="Tahun"
            class="w-8rem"
            @keydown.enter="applyFilter"
          />
          <InputText
            v-model="filterUnit"
            placeholder="Kode unit"
            aria-label="Filter unit"
            @keydown.enter="applyFilter"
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
          data-key="rencana_id"
          size="small"
          striped-rows
          class="er-table"
        >
          <template #empty>
            <div class="er-empty">
              <img :src="emptyTableImg" alt="" />
              <span>Belum ada data rencana.</span>
            </div>
          </template>
          <Column field="rencana_tahun" header="Tahun" style="width: 5rem" />
          <Column field="unit_id" header="Unit">
            <template #body="{ data }">{{ data.unit_id || '—' }}</template>
          </Column>
          <Column field="rencana_tipe" header="Tipe" style="width: 5rem">
            <template #body="{ data }">{{ String(data.rencana_tipe || '').toUpperCase() }}</template>
          </Column>
          <Column field="rencana_status" header="Status" style="width: 10rem">
            <template #body="{ data }">
              <Tag
                :value="statusLabel(data.rencana_status)"
                :severity="statusSeverity[data.rencana_status] || 'secondary'"
              />
            </template>
          </Column>
          <Column header="" style="width: 6rem">
            <template #body="{ data }">
              <Button
                v-if="can('rencana_get')"
                label="Detail"
                size="small"
                text
                @click="openDetail(data)"
              />
            </template>
          </Column>
        </DataTable>
      </div>

      <footer class="er-shell-footer">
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
    <div v-else-if="viewMode === 'detail' && detail" class="er-shell">
      <header class="er-shell-header">
        <div class="er-shell-header-text">
          <h1 class="er-title">Detail rencana {{ String(detail.rencana_tipe || '').toUpperCase() }}</h1>
          <p class="er-subtitle">Tahun {{ detail.rencana_tahun }} · Unit {{ detail.unit_id || '—' }}</p>
        </div>
        <div class="er-shell-header-actions">
          <Tag
            :value="statusLabel(detail.rencana_status)"
            :severity="statusSeverity[detail.rencana_status] || 'secondary'"
          />
          <Button label="Kembali" icon="pi pi-arrow-left" severity="secondary" outlined @click="backToList" />
          <Button
            v-if="can('rencana_update') && detailEditable && planEnabled"
            label="Ubah"
            icon="pi pi-pencil"
            severity="secondary"
            outlined
            @click="openEditHeader"
          />
          <Button
            v-if="canSubmit && detail.rencana_status === 'draft'"
            label="Ajukan"
            icon="pi pi-send"
            :loading="detailLoading"
            @click="submitRencana"
          />
        </div>
      </header>

      <div class="er-shell-body">
        <div class="er-panel">
          <dl class="er-dl">
            <dt>Tipe</dt>
            <dd>{{ String(detail.rencana_tipe || '').toUpperCase() }}</dd>
            <dt>Tahun</dt>
            <dd>{{ detail.rencana_tahun }}</dd>
            <dt>Unit</dt>
            <dd>{{ detail.unit_id || '—' }}</dd>
            <dt>Status</dt>
            <dd>{{ statusLabel(detail.rencana_status) }}</dd>
            <dt>Mode ikatan</dt>
            <dd>{{ detail.plan_binding || summary?.plan_binding || 'loose' }}</dd>
          </dl>
        </div>

        <div class="er-toolbar">
          <strong>Item pagu</strong>
          <span class="er-muted">Saldo diinisialisasi dari pagu; konsumsi oleh usulan/paket.</span>
          <Button
            v-if="can('rencana_item_insert') && detailEditable && planEnabled"
            class="ml-auto"
            label="Tambah item"
            icon="pi pi-plus"
            size="small"
            @click="openCreateItem"
          />
        </div>

        <DataTable
          :value="detail.items || []"
          :loading="detailLoading"
          data-key="rencana_item_id"
          size="small"
          striped-rows
        >
          <template #empty>
            <div class="er-empty">
              <span>Belum ada item pagu.</span>
            </div>
          </template>
          <Column field="rencana_item_nama" header="Nama" />
          <Column field="rencana_item_kategori" header="Kategori" style="width: 6rem">
            <template #body="{ data }">
              {{ data.rencana_item_kategori ? String(data.rencana_item_kategori).toUpperCase() : '—' }}
            </template>
          </Column>
          <Column field="rencana_item_pagu" header="Pagu" style="width: 9rem">
            <template #body="{ data }">
              <div class="er-money">{{ money(data.rencana_item_pagu) }}</div>
            </template>
          </Column>
          <Column field="rencana_item_saldo" header="Saldo" style="width: 9rem">
            <template #body="{ data }">
              <div class="er-money">{{ money(data.rencana_item_saldo) }}</div>
            </template>
          </Column>
          <Column v-if="detailEditable && planEnabled" header="" style="width: 8rem">
            <template #body="{ data }">
              <Button
                v-if="can('rencana_item_update')"
                icon="pi pi-pencil"
                text
                rounded
                size="small"
                aria-label="Ubah item"
                @click="openEditItem(data)"
              />
              <Button
                v-if="can('rencana_item_delete')"
                icon="pi pi-trash"
                text
                rounded
                severity="danger"
                size="small"
                aria-label="Hapus item"
                @click="deleteItem(data)"
              />
            </template>
          </Column>
        </DataTable>
      </div>

      <footer class="er-shell-footer">
        <span class="er-muted">{{ (detail.items || []).length }} item</span>
      </footer>
    </div>

    <!-- ── Dialog header ── -->
    <AppModalDialog
      v-model:visible="showHeaderForm"
      :title="headerFormMode === 'create' ? 'Buat rencana' : 'Ubah rencana'"
      subtitle="Tahun dan unit pemohon"
      icon="pi pi-calendar"
      variant="primary"
      size="md"
    >
      <div class="er-form-grid">
        <div class="er-field">
          <label for="er-form-tahun">Tahun</label>
          <InputNumber
            id="er-form-tahun"
            v-model="headerForm.rencana_tahun"
            :use-grouping="false"
            fluid
          />
        </div>
        <div class="er-field">
          <label for="er-form-unit">Kode unit</label>
          <InputText id="er-form-unit" v-model="headerForm.unit_id" fluid placeholder="Opsional" />
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showHeaderForm = false" />
        <Button label="Simpan" icon="pi pi-check" :loading="saving" @click="saveHeader" />
      </template>
    </AppModalDialog>

    <!-- ── Dialog item ── -->
    <AppModalDialog
      v-model:visible="showItemForm"
      :title="itemFormMode === 'create' ? 'Tambah item' : 'Ubah item'"
      subtitle="Pagu dan kategori"
      icon="pi pi-list"
      variant="primary"
      size="md"
    >
      <div class="er-form-grid">
        <div class="er-field" style="grid-column: 1 / -1">
          <label for="er-item-nama">Nama item</label>
          <InputText id="er-item-nama" v-model="itemForm.rencana_item_nama" fluid />
        </div>
        <div class="er-field">
          <label for="er-item-pagu">Pagu</label>
          <InputNumber
            id="er-item-pagu"
            v-model="itemForm.rencana_item_pagu"
            mode="currency"
            currency="IDR"
            locale="id-ID"
            :min="0"
            fluid
          />
        </div>
        <div class="er-field">
          <label for="er-item-kat">Kategori</label>
          <Select
            id="er-item-kat"
            v-model="itemForm.rencana_item_kategori"
            :options="kategoriOptions"
            option-label="label"
            option-value="value"
            fluid
          />
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showItemForm = false" />
        <Button label="Simpan" icon="pi pi-check" :loading="saving" @click="saveItem" />
      </template>
    </AppModalDialog>
  </div>
</template>
