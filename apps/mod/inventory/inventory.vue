<script setup>
/**
 * Modul inventory — stok internal, permintaan, mutasi (bukan tender).
 */
import { computed, onMounted, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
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
import AppTable from '@/components/ui/AppTable.vue';
import AppTableToolbar from '@/components/ui/AppTableToolbar.vue';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import EprocDomainCard from '../_shared/EprocDomainCard.vue';
import './inventory.css';

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'inventory';

// Dispatcher API + RBAC + toast + formatter
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError, formatNumber } = useUtils();
/** Paginasi tabel dari Konfigurasi Tampilan. */
const { first, limit, rowsPerPageOptions, onPaginatorPage } = useFwTablePagination();

/** Error muat halaman. */
const pageError = ref('');
/** Sedang memuat list. */
const loading = ref(false);
/** Tab aktif. */
const activeTab = ref('barang');
/** Flag tenant. */
const inventoryEnabled = ref(false);
/** KPI ringkas. */
const kpi = reactive({ item_count: 0, stok_habis: 0, permintaan_terbuka: 0 });
/** Baris tabel aktif. */
const tableRows = ref([]);
/** Total record. */
const tableTotal = ref(0);
/** Keyword filter. */
const keyword = ref('');
/** Keyword yang sudah diterapkan (highlight). */
const appliedKeyword = ref('');
/** Dialog form. */
const showForm = ref(false);
/** Mode form. */
const formMode = ref('create');
/** Saving modal. */
const saving = ref(false);

/** Form master barang. */
const itemForm = reactive({
  inventory_id: null,
  inventory_nama: '',
  inventory_tipe: 'barang',
  inventory_satuan: '',
  inventory_stok: 0,
});
/** Form permintaan. */
const reqForm = reactive({
  inventory_permintaan_id: null,
  inventory_id: null,
  inventory_permintaan_qty: 1,
  inventory_permintaan_catatan: '',
});
/** Form mutasi. */
const mutForm = reactive({
  inventory_id: null,
  inventory_mutasi_tipe: 'masuk',
  inventory_mutasi_qty: 1,
  inventory_mutasi_catatan: '',
});
/** Opsi barang untuk select. */
const itemOptions = ref([]);

/** Opsi tipe mutasi. */
const mutasiTipeOptions = [
  { label: 'Masuk', value: 'masuk' },
  { label: 'Keluar', value: 'keluar' },
  { label: 'Opname', value: 'opname' },
];

/** Boleh mutasi master. */
const canMutateItem = computed(() => can('inventory_insert') || can('inventory_update'));
/** Boleh permintaan. */
const canMutateReq = computed(() => can('inventory_permintaan_upsert'));
/** Boleh putuskan permintaan. */
const canDecide = computed(() => can('inventory_permintaan_decide'));
/** Boleh mutasi stok. */
const canMutasi = computed(() => can('inventory_mutasi_insert'));

/** Payload list array atau legacy. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Severity tag status permintaan. */
function reqSeverity(status) {
  if (status === 'disetujui') return 'success';
  if (status === 'ditolak') return 'danger';
  if (status === 'diajukan') return 'warn';
  return 'secondary';
}

/** Muat KPI + flag. */
async function loadMeta() {
  const res = await module(MODULE_ID, 'data', 'list', {});
  const data = res.result ?? {};
  inventoryEnabled.value = Boolean(data.inventory_enabled);
  kpi.item_count = Number(data.kpi?.item_count ?? 0);
  kpi.stok_habis = Number(data.kpi?.stok_habis ?? 0);
  kpi.permintaan_terbuka = Number(data.kpi?.permintaan_terbuka ?? 0);
}

/** Muat opsi barang untuk select. */
async function loadItemOptions() {
  if (!inventoryEnabled.value || !can('inventory_list')) return;
  const res = await module(MODULE_ID, 'inventory', 'list', { page: 1, limit: 200 });
  itemOptions.value = unwrapList(res.result);
}

/** Muat list sesuai tab. */
async function loadList() {
  if (!inventoryEnabled.value) {
    tableRows.value = [];
    tableTotal.value = 0;
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    const page = Math.floor(first.value / limit.value) + 1;
    const payload = { page, limit: limit.value, keyword: appliedKeyword.value };
    let res;
    if (activeTab.value === 'barang') {
      res = await module(MODULE_ID, 'inventory', 'list', payload);
    } else if (activeTab.value === 'permintaan') {
      res = await module(MODULE_ID, 'inventory_permintaan', 'list', payload);
    } else {
      res = await module(MODULE_ID, 'inventory_mutasi', 'list', payload);
    }
    tableRows.value = unwrapList(res.result);
    tableTotal.value = Number(res.total ?? res.result?.total ?? 0);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    tableRows.value = [];
  } finally {
    loading.value = false;
  }
}

/** Terapkan keyword. */
function applyFilter() {
  appliedKeyword.value = keyword.value.trim();
  first.value = 0;
  void loadList();
}

/** Boot halaman. */
async function boot() {
  pageError.value = '';
  try {
    if (!can('data_list')) {
      pageError.value = 'Anda tidak memiliki izin untuk melihat inventory.';
      return;
    }
    await loadMeta();
    await loadItemOptions();
    await loadList();
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  }
}

/** Buka form sesuai tab. */
function openCreate() {
  formMode.value = 'create';
  if (activeTab.value === 'barang') {
    itemForm.inventory_id = null;
    itemForm.inventory_nama = '';
    itemForm.inventory_tipe = 'barang';
    itemForm.inventory_satuan = '';
    itemForm.inventory_stok = 0;
  } else if (activeTab.value === 'permintaan') {
    reqForm.inventory_permintaan_id = null;
    reqForm.inventory_id = itemOptions.value[0]?.inventory_id ?? null;
    reqForm.inventory_permintaan_qty = 1;
    reqForm.inventory_permintaan_catatan = '';
  } else {
    mutForm.inventory_id = itemOptions.value[0]?.inventory_id ?? null;
    mutForm.inventory_mutasi_tipe = 'masuk';
    mutForm.inventory_mutasi_qty = 1;
    mutForm.inventory_mutasi_catatan = '';
  }
  showForm.value = true;
}

/** Buka ubah barang. */
function openItemEdit(row) {
  formMode.value = 'edit';
  itemForm.inventory_id = row.inventory_id;
  itemForm.inventory_nama = row.inventory_nama || '';
  itemForm.inventory_tipe = row.inventory_tipe || 'barang';
  itemForm.inventory_satuan = row.inventory_satuan || '';
  itemForm.inventory_stok = Number(row.inventory_stok ?? 0);
  showForm.value = true;
}

/** Simpan form aktif. */
async function saveForm() {
  saving.value = true;
  try {
    let res;
    if (activeTab.value === 'barang') {
      const payload = {
        inventory_id: itemForm.inventory_id,
        inventory_nama: itemForm.inventory_nama,
        inventory_tipe: itemForm.inventory_tipe,
        inventory_satuan: itemForm.inventory_satuan,
      };
      if (formMode.value === 'create') {
        payload.inventory_stok = itemForm.inventory_stok;
        res = await module(MODULE_ID, 'inventory', 'insert', payload);
      } else {
        res = await module(MODULE_ID, 'inventory', 'update', payload);
      }
    } else if (activeTab.value === 'permintaan') {
      res = await module(MODULE_ID, 'inventory_permintaan', 'upsert', {
        inventory_permintaan_id: reqForm.inventory_permintaan_id,
        inventory_id: reqForm.inventory_id,
        inventory_permintaan_qty: reqForm.inventory_permintaan_qty,
        inventory_permintaan_catatan: reqForm.inventory_permintaan_catatan,
        submit: true,
      });
    } else {
      res = await module(MODULE_ID, 'inventory_mutasi', 'insert', {
        inventory_id: mutForm.inventory_id,
        inventory_mutasi_tipe: mutForm.inventory_mutasi_tipe,
        inventory_mutasi_qty: mutForm.inventory_mutasi_qty,
        inventory_mutasi_catatan: mutForm.inventory_mutasi_catatan,
      });
    }
    toast.success(res?.message || 'Tersimpan.');
    showForm.value = false;
    await loadMeta();
    await loadItemOptions();
    await loadList();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Putuskan permintaan. */
async function decideReq(row, decision) {
  const ok = await confirm(
    decision === 'setujui' ? 'Setujui permintaan?' : 'Tolak permintaan?',
    decision === 'setujui' ? 'Stok akan dikurangi sesuai jumlah permintaan.' : 'Permintaan akan ditolak.',
  );
  if (!ok) return;
  try {
    const res = await module(MODULE_ID, 'inventory_permintaan', 'decide', {
      inventory_permintaan_id: row.inventory_permintaan_id,
      decision,
    });
    toast.success(res?.message || 'Keputusan tersimpan.');
    await loadMeta();
    await loadList();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Ganti halaman. */
async function onPage(event) {
  onPaginatorPage(event);
  await loadList();
}

/** Label tombol buat baru. */
const createLabel = computed(() => {
  if (activeTab.value === 'barang') return 'Tambah barang';
  if (activeTab.value === 'permintaan') return 'Ajukan permintaan';
  return 'Catat mutasi';
});

/** Boleh tombol buat. */
const canCreate = computed(() => {
  if (!inventoryEnabled.value) return false;
  if (activeTab.value === 'barang') return can('inventory_insert');
  if (activeTab.value === 'permintaan') return canMutateReq.value;
  return canMutasi.value;
});

watch(activeTab, () => {
  first.value = 0;
  void loadList();
});

onMounted(() => {
  boot();
});
</script>

<template>
  <div class="module-inventory" :class="{ 'fw-dialog-host': showForm }">
    <EprocDomainCard
      title="Manajemen Inventory"
      description="Stok operasional internal — bukan pengganti usulan atau paket tender."
      icon="ti ti-package"
    >
      <template #actions>
        <Tag v-if="!inventoryEnabled" value="Inventory nonaktif" severity="warn" />
        <Button v-if="canCreate" :label="createLabel" icon="pi pi-plus" size="small" @click="openCreate" />
      </template>

      <AppPageAlert v-if="pageError" class="mb-3">{{ pageError }}</AppPageAlert>

      <Message v-if="!inventoryEnabled && !pageError" severity="warn" :closable="false" class="mb-3">
        Fitur inventory nonaktif. Aktifkan di Konfigurasi Mesin Pengadaan bila organisasi ini
        mengelola stok internal.
      </Message>

      <div v-if="inventoryEnabled" class="inv-kpi">
        <div class="inv-kpi-card">
          <p class="inv-kpi-label">Jumlah barang</p>
          <p class="inv-kpi-value">{{ formatNumber(kpi.item_count) }}</p>
        </div>
        <div class="inv-kpi-card">
          <p class="inv-kpi-label">Stok habis</p>
          <p class="inv-kpi-value">{{ formatNumber(kpi.stok_habis) }}</p>
        </div>
        <div class="inv-kpi-card">
          <p class="inv-kpi-label">Permintaan terbuka</p>
          <p class="inv-kpi-value">{{ formatNumber(kpi.permintaan_terbuka) }}</p>
        </div>
      </div>

      <Tabs v-if="inventoryEnabled" v-model:value="activeTab">
        <TabList>
          <Tab value="barang">Barang</Tab>
          <Tab value="permintaan">Permintaan</Tab>
          <Tab value="mutasi">Mutasi</Tab>
        </TabList>
        <TabPanels>
          <TabPanel value="barang">
            <AppTable
              :items="tableRows"
              :loading="loading"
              data-key="inventory_id"
              :fill-viewport="false"
            >
              <template #toolbar>
                <AppTableToolbar>
                  <AppTableSearchBar :loading="loading" :show-filter="false" @search="applyFilter">
                    <template #search>
                      <IconField>
                        <InputIcon class="pi pi-search" />
                        <InputText
                          id="inv-kw"
                          v-model="keyword"
                          size="small"
                          placeholder="Nama atau tipe…"
                          style="min-width: 12rem; max-width: 22rem"
                          @keyup.enter="applyFilter"
                        />
                      </IconField>
                    </template>
                    <template #actions>
                      <Button
                        icon="pi pi-refresh"
                        severity="secondary"
                        outlined
                        rounded
                        size="small"
                        aria-label="Muat ulang"
                        :loading="loading"
                        @click="loadList"
                      />
                    </template>
                  </AppTableSearchBar>
                </AppTableToolbar>
              </template>
              <Column field="inventory_nama" header="Nama">
                <template #body="{ data }">
                  <AppHighlightText :text="data.inventory_nama" :keyword="appliedKeyword" />
                </template>
              </Column>
              <Column field="inventory_tipe" header="Tipe" />
              <Column field="inventory_satuan" header="Satuan" />
              <Column header="Stok">
                <template #body="{ data }">{{ formatNumber(data.inventory_stok) }}</template>
              </Column>
              <Column v-if="canMutateItem" header="" style="width: 6rem">
                <template #body="{ data }">
                  <Button
                    v-if="can('inventory_update')"
                    icon="pi pi-pencil"
                    text
                    rounded
                    aria-label="Ubah barang"
                    @click="openItemEdit(data)"
                  />
                </template>
              </Column>
              <template #footer>
                <AppPaginatorBar
                  :first="first"
                  :rows="limit"
                  :total-records="tableTotal"
                  :rows-per-page-options="rowsPerPageOptions"
                  @page="onPage"
                />
              </template>
            </AppTable>
          </TabPanel>

          <TabPanel value="permintaan">
            <AppTable
              :items="tableRows"
              :loading="loading"
              data-key="inventory_permintaan_id"
              :fill-viewport="false"
            >
              <Column field="inventory_nama" header="Barang" />
              <Column header="Qty">
                <template #body="{ data }">{{ formatNumber(data.inventory_permintaan_qty) }}</template>
              </Column>
              <Column header="Status">
                <template #body="{ data }">
                  <Tag :value="data.inventory_permintaan_status" :severity="reqSeverity(data.inventory_permintaan_status)" />
                </template>
              </Column>
              <Column field="inventory_permintaan_catatan" header="Catatan" />
              <Column v-if="canDecide" header="" style="width: 8rem">
                <template #body="{ data }">
                  <template v-if="data.inventory_permintaan_status === 'diajukan'">
                    <Button icon="pi pi-check" text rounded aria-label="Setujui" @click="decideReq(data, 'setujui')" />
                    <Button icon="pi pi-times" text rounded severity="danger" aria-label="Tolak" @click="decideReq(data, 'tolak')" />
                  </template>
                </template>
              </Column>
              <template #footer>
                <AppPaginatorBar
                  :first="first"
                  :rows="limit"
                  :total-records="tableTotal"
                  :rows-per-page-options="rowsPerPageOptions"
                  @page="onPage"
                />
              </template>
            </AppTable>
          </TabPanel>

          <TabPanel value="mutasi">
            <AppTable
              :items="tableRows"
              :loading="loading"
              data-key="inventory_mutasi_id"
              :fill-viewport="false"
            >
              <Column field="inventory_nama" header="Barang" />
              <Column field="inventory_mutasi_tipe" header="Jenis" />
              <Column header="Qty">
                <template #body="{ data }">{{ formatNumber(data.inventory_mutasi_qty) }}</template>
              </Column>
              <Column field="inventory_mutasi_catatan" header="Catatan" />
              <template #footer>
                <AppPaginatorBar
                  :first="first"
                  :rows="limit"
                  :total-records="tableTotal"
                  :rows-per-page-options="rowsPerPageOptions"
                  @page="onPage"
                />
              </template>
            </AppTable>
          </TabPanel>
        </TabPanels>
      </Tabs>
    </EprocDomainCard>

    <AppModalDialog
      v-model:visible="showForm"
      variant="primary"
      icon="pi pi-box"
      :title="createLabel"
      size="form"
    >
      <div v-if="activeTab === 'barang'" class="inv-form-grid">
        <div class="inv-field">
          <label for="inv-nama">Nama</label>
          <InputText id="inv-nama" v-model="itemForm.inventory_nama" fluid />
        </div>
        <div class="inv-field">
          <label for="inv-tipe">Tipe</label>
          <InputText id="inv-tipe" v-model="itemForm.inventory_tipe" fluid />
        </div>
        <div class="inv-field">
          <label for="inv-satuan">Satuan</label>
          <InputText id="inv-satuan" v-model="itemForm.inventory_satuan" fluid />
        </div>
        <div v-if="formMode === 'create'" class="inv-field">
          <label for="inv-stok">Stok awal</label>
          <InputNumber id="inv-stok" v-model="itemForm.inventory_stok" :min="0" fluid />
        </div>
      </div>

      <div v-else-if="activeTab === 'permintaan'" class="inv-form-grid">
        <div class="inv-field">
          <label for="inv-req-item">Barang</label>
          <Select
            id="inv-req-item"
            v-model="reqForm.inventory_id"
            :options="itemOptions"
            option-label="inventory_nama"
            option-value="inventory_id"
            fluid
          />
        </div>
        <div class="inv-field">
          <label for="inv-req-qty">Jumlah</label>
          <InputNumber id="inv-req-qty" v-model="reqForm.inventory_permintaan_qty" :min="0.0001" fluid />
        </div>
        <div class="inv-field">
          <label for="inv-req-cat">Catatan</label>
          <Textarea id="inv-req-cat" v-model="reqForm.inventory_permintaan_catatan" rows="3" fluid />
        </div>
      </div>

      <div v-else class="inv-form-grid">
        <div class="inv-field">
          <label for="inv-mut-item">Barang</label>
          <Select
            id="inv-mut-item"
            v-model="mutForm.inventory_id"
            :options="itemOptions"
            option-label="inventory_nama"
            option-value="inventory_id"
            fluid
          />
        </div>
        <div class="inv-field">
          <label for="inv-mut-tipe">Jenis</label>
          <Select
            id="inv-mut-tipe"
            v-model="mutForm.inventory_mutasi_tipe"
            :options="mutasiTipeOptions"
            option-label="label"
            option-value="value"
            fluid
          />
        </div>
        <div class="inv-field">
          <label for="inv-mut-qty">Jumlah</label>
          <InputNumber id="inv-mut-qty" v-model="mutForm.inventory_mutasi_qty" :min="0" fluid />
        </div>
        <div class="inv-field">
          <label for="inv-mut-cat">Catatan</label>
          <Textarea id="inv-mut-cat" v-model="mutForm.inventory_mutasi_catatan" rows="3" fluid />
        </div>
      </div>

      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showForm = false" />
        <Button label="Simpan" :loading="saving" @click="saveForm" />
      </template>
    </AppModalDialog>
  </div>
</template>
