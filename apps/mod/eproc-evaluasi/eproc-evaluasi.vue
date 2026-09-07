<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, reactive, ref, watch } from 'vue';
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
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import emptyTableImg from '@/assets/fw-empty-table.png';
import './eproc-evaluasi.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'eproc-evaluasi';

// Dispatcher API + RBAC + toast + formatter
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError, formatCurrency, formatDate } = useUtils();

// ============================================================
// LOCAL STATE
// ============================================================
/** Error muat halaman. */
const pageError = ref('');
/** Sedang memuat. */
const loading = ref(false);
/** Tab aktif: skor | hasil | negosiasi. */
const activeTab = ref('skor');
/** Opsi paket picklist. */
const paketOptions = ref([]);
/** Paket terpilih. */
const selectedPaketId = ref(null);
/** Meta skor (komponen, formula, vendors). */
const skorMeta = ref(null);
/** Baris skor. */
const skorRows = ref([]);
/** Baris hasil ranking. */
const hasilRows = ref([]);
/** Baris negosiasi. */
const negosiasiRows = ref([]);
/** Saving flag. */
const saving = ref(false);
/** Dialog skor. */
const showSkorForm = ref(false);
/** Dialog negosiasi. */
const showNegoForm = ref(false);
/** Dialog BA. */
const showBaForm = ref(false);

/** Form skor manual. */
const skorForm = reactive({
  vendor_id: null,
  evaluasi_metode_komponen_id: null,
  evaluasi_skor_nilai: null,
});

/** Form negosiasi. */
const negoForm = reactive({
  negosiasi_id: null,
  vendor_id: null,
  negosiasi_ronde: 1,
  negosiasi_penawaran: null,
  negosiasi_tawar_balik: null,
  negosiasi_harga_akhir: null,
});

/** Form BA. */
const baForm = reactive({
  negosiasi_id: null,
  negosiasi_ba_url: '',
});

/** Label formula aktif. */
const formulaLabel = computed(() => {
  const m = skorMeta.value;
  if (!m?.formula_kode) return '—';
  return m.formula_nama ? `${m.formula_nama} (${m.formula_kode})` : m.formula_kode;
});

/** Komponen yang boleh diisi manual. */
const komponenManualOptions = computed(() => {
  const list = skorMeta.value?.komponen ?? [];
  return list
    .filter((k) => k.evaluasi_metode_komponen_sumber !== 'harga_otomatis')
    .map((k) => ({
      label: `${k.evaluasi_metode_komponen_nama} (${k.evaluasi_metode_komponen_tipe})`,
      value: k.evaluasi_metode_komponen_id,
    }));
});

/** Opsi vendor dari meta skor. */
const vendorOptions = computed(() =>
  (skorMeta.value?.vendors ?? []).map((v) => ({
    label: v.vendor_nama || v.vendor_id,
    value: v.vendor_id,
  })),
);

/** Severity status negosiasi. */
const negoSeverity = {
  draft: 'secondary',
  pending_ba: 'warn',
  approved: 'success',
  rejected: 'danger',
};

/** Payload list: array langsung atau legacy terbungkus. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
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

/** Format tanggal. */
function dt(val) {
  if (!val) return '—';
  try {
    return formatDate(val);
  } catch {
    return String(val);
  }
}

/** Muat picklist paket. */
async function loadPaketPicklist() {
  if (!can('evaluasi_paket_picklist') && !can('data_list')) {
    paketOptions.value = [];
    return;
  }
  try {
    const res = await module(MODULE_ID, 'evaluasi', 'paket_picklist', {});
    paketOptions.value = unwrapList(res.result).map((p) => ({
      label: `${p.paket_judul || 'Paket'} (${p.evaluasi_metode_nama || 'metode'})`,
      value: p.paket_id,
    }));
  } catch (e) {
    paketOptions.value = [];
    if (!pageError.value) {
      pageError.value = formatUserFacingError(e);
    }
  }
}

/** Muat skor + meta. */
async function loadSkor() {
  if (!selectedPaketId.value || !can('evaluasi_skor_list')) {
    skorMeta.value = null;
    skorRows.value = [];
    return;
  }
  const res = await module(MODULE_ID, 'evaluasi_skor', 'list', {
    paket_id: selectedPaketId.value,
  });
  const payload = res.result?.result ?? res.result;
  if (payload && !Array.isArray(payload) && Array.isArray(payload.skor)) {
    skorMeta.value = payload;
    skorRows.value = payload.skor;
  } else {
    skorMeta.value = null;
    skorRows.value = unwrapList(payload);
  }
}

/** Muat hasil ranking. */
async function loadHasil() {
  if (!selectedPaketId.value || !can('evaluasi_hasil_get')) {
    hasilRows.value = [];
    return;
  }
  const res = await module(MODULE_ID, 'evaluasi_hasil', 'get', {
    paket_id: selectedPaketId.value,
  });
  hasilRows.value = unwrapList(res.result);
}

/** Muat negosiasi. */
async function loadNegosiasi() {
  if (!selectedPaketId.value || !can('negosiasi_list')) {
    negosiasiRows.value = [];
    return;
  }
  const res = await module(MODULE_ID, 'negosiasi', 'list', {
    paket_id: selectedPaketId.value,
  });
  negosiasiRows.value = unwrapList(res.result);
}

/** Muat data paket terpilih. */
async function loadPaketData() {
  if (!selectedPaketId.value) {
    skorMeta.value = null;
    skorRows.value = [];
    hasilRows.value = [];
    negosiasiRows.value = [];
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    await Promise.all([loadSkor(), loadHasil(), loadNegosiasi()]);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Boot halaman. */
async function boot() {
  pageError.value = '';
  loading.value = true;
  try {
    await loadPaketPicklist();
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Buka form skor. */
function openSkorForm() {
  skorForm.vendor_id = vendorOptions.value[0]?.value ?? null;
  skorForm.evaluasi_metode_komponen_id = komponenManualOptions.value[0]?.value ?? null;
  skorForm.evaluasi_skor_nilai = null;
  showSkorForm.value = true;
}

/** Simpan skor manual. */
async function saveSkor() {
  if (!can('evaluasi_skor_submit')) return;
  saving.value = true;
  try {
    await module(MODULE_ID, 'evaluasi_skor', 'submit', {
      paket_id: selectedPaketId.value,
      vendor_id: skorForm.vendor_id,
      evaluasi_metode_komponen_id: skorForm.evaluasi_metode_komponen_id,
      evaluasi_skor_nilai: skorForm.evaluasi_skor_nilai,
    });
    toast.success('Skor disimpan');
    showSkorForm.value = false;
    await loadSkor();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Hitung hasil ranking. */
async function hitungHasil() {
  if (!can('evaluasi_hasil_hitung') || !selectedPaketId.value) return;
  const ok = await confirm(
    'Hitung hasil evaluasi?',
    'Snapshot ranking akan dihitung ulang dan menimpa hasil sebelumnya.',
  );
  if (!ok) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'evaluasi_hasil', 'hitung', {
      paket_id: selectedPaketId.value,
    });
    toast.success(res.message || 'Hasil dihitung');
    await Promise.all([loadHasil(), loadSkor()]);
    activeTab.value = 'hasil';
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Buka form negosiasi baru. */
function openNegoForm(row = null) {
  if (row) {
    negoForm.negosiasi_id = row.negosiasi_id;
    negoForm.vendor_id = row.vendor_id;
    negoForm.negosiasi_ronde = row.negosiasi_ronde ?? 1;
    negoForm.negosiasi_penawaran = row.negosiasi_penawaran != null ? Number(row.negosiasi_penawaran) : null;
    negoForm.negosiasi_tawar_balik = row.negosiasi_tawar_balik != null ? Number(row.negosiasi_tawar_balik) : null;
    negoForm.negosiasi_harga_akhir = row.negosiasi_harga_akhir != null ? Number(row.negosiasi_harga_akhir) : null;
  } else {
    negoForm.negosiasi_id = null;
    negoForm.vendor_id = vendorOptions.value[0]?.value ?? null;
    negoForm.negosiasi_ronde = 1;
    negoForm.negosiasi_penawaran = null;
    negoForm.negosiasi_tawar_balik = null;
    negoForm.negosiasi_harga_akhir = null;
  }
  showNegoForm.value = true;
}

/** Simpan negosiasi. */
async function saveNego() {
  if (!can('negosiasi_upsert')) return;
  saving.value = true;
  try {
    await module(MODULE_ID, 'negosiasi', 'upsert', {
      paket_id: selectedPaketId.value,
      negosiasi_id: negoForm.negosiasi_id,
      vendor_id: negoForm.vendor_id,
      negosiasi_ronde: negoForm.negosiasi_ronde,
      negosiasi_penawaran: negoForm.negosiasi_penawaran,
      negosiasi_tawar_balik: negoForm.negosiasi_tawar_balik,
      negosiasi_harga_akhir: negoForm.negosiasi_harga_akhir,
    });
    toast.success('Negosiasi disimpan');
    showNegoForm.value = false;
    await loadNegosiasi();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Buka form BA. */
function openBaForm(row) {
  baForm.negosiasi_id = row.negosiasi_id;
  baForm.negosiasi_ba_url = row.negosiasi_ba_url || '';
  showBaForm.value = true;
}

/** Submit BA. */
async function saveBa() {
  if (!can('negosiasi_submit_ba')) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'negosiasi', 'submit_ba', {
      negosiasi_id: baForm.negosiasi_id,
      negosiasi_ba_url: baForm.negosiasi_ba_url,
    });
    toast.success(res.message || 'BA disimpan');
    showBaForm.value = false;
    await loadNegosiasi();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

watch(selectedPaketId, () => {
  loadPaketData();
});

onMounted(boot);
</script>

<template>
  <div class="module-eproc-evaluasi">
    <div class="ee-shell">
      <div class="ee-shell-header">
        <div>
          <h2 class="ee-title">Evaluasi &amp; Ranking</h2>
          <p class="ee-subtitle">
            Skor manual, hitung formula, snapshot hasil, dan negosiasi + BA.
          </p>
        </div>
        <div class="flex gap-2 flex-wrap">
          <Button
            v-if="can('evaluasi_hasil_hitung') && selectedPaketId"
            label="Hitung hasil"
            icon="pi pi-calculator"
            :loading="saving"
            @click="hitungHasil"
          />
        </div>
      </div>

      <div class="ee-shell-body">
        <AppPageAlert v-if="pageError" :message="pageError" class="mb-3" />

        <div class="ee-toolbar">
          <div class="ee-field" style="min-width: 22rem; flex: 1">
            <label for="ee-paket">Paket</label>
            <Select
              id="ee-paket"
              v-model="selectedPaketId"
              :options="paketOptions"
              option-label="label"
              option-value="value"
              placeholder="Pilih paket"
              filter
              show-clear
              class="w-full"
              :loading="loading"
            />
          </div>
        </div>

        <template v-if="selectedPaketId">
          <div class="ee-meta">
            <Tag
              v-if="skorMeta?.evaluasi_metode_nama"
              :value="skorMeta.evaluasi_metode_nama"
              severity="info"
            />
            <Tag :value="formulaLabel" severity="secondary" />
          </div>

          <Tabs v-model:value="activeTab">
            <TabList>
              <Tab value="skor">
                <span class="inline-flex align-items-center gap-2">
                  <i class="pi pi-list" aria-hidden="true" />
                  Skor
                </span>
              </Tab>
              <Tab value="hasil">
                <span class="inline-flex align-items-center gap-2">
                  <i class="pi pi-chart-bar" aria-hidden="true" />
                  Hasil
                </span>
              </Tab>
              <Tab value="negosiasi">
                <span class="inline-flex align-items-center gap-2">
                  <i class="pi pi-comments" aria-hidden="true" />
                  Negosiasi
                </span>
              </Tab>
            </TabList>
            <TabPanels>
              <TabPanel value="skor">
                <div class="flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
                  <p class="ee-muted m-0">
                    Komponen <code>harga_otomatis</code> dihitung sistem saat hitung hasil.
                  </p>
                  <Button
                    v-if="can('evaluasi_skor_submit')"
                    label="Input skor"
                    icon="pi pi-plus"
                    size="small"
                    @click="openSkorForm"
                  />
                </div>

                <DataTable
                  :value="skorRows"
                  :loading="loading"
                  size="small"
                  striped-rows
                  empty-message="Belum ada skor manual."
                >
                  <template #empty>
                    <div class="ee-empty">
                      <img :src="emptyTableImg" alt="" width="96" height="96" />
                      <p>Belum ada skor manual untuk paket ini.</p>
                    </div>
                  </template>
                  <Column field="vendor_nama" header="Vendor" />
                  <Column field="evaluasi_metode_komponen_nama" header="Komponen" />
                  <Column field="evaluasi_metode_komponen_tipe" header="Tipe" style="width: 7rem" />
                  <Column field="evaluasi_metode_komponen_sumber" header="Sumber" style="width: 8rem" />
                  <Column field="evaluasi_skor_nilai" header="Nilai" style="width: 6rem" />
                </DataTable>

                <Message
                  v-if="(skorMeta?.komponen || []).some((k) => k.evaluasi_metode_komponen_sumber === 'harga_otomatis')"
                  severity="info"
                  class="mt-3"
                  :closable="false"
                >
                  Ada komponen harga otomatis — skornya diisi sistem dari penawaran unsealed.
                </Message>
              </TabPanel>

              <TabPanel value="hasil">
                <DataTable
                  :value="hasilRows"
                  :loading="loading"
                  size="small"
                  striped-rows
                >
                  <template #empty>
                    <div class="ee-empty">
                      <img :src="emptyTableImg" alt="" width="96" height="96" />
                      <p>Belum ada hasil. Jalankan Hitung hasil setelah skor siap.</p>
                    </div>
                  </template>
                  <Column field="evaluasi_hasil_rank" header="Rank" style="width: 5rem" />
                  <Column field="vendor_nama" header="Vendor" />
                  <Column field="evaluasi_hasil_nilai_akhir" header="Nilai akhir" style="width: 9rem">
                    <template #body="{ data }">
                      {{ data.evaluasi_hasil_nilai_akhir }}
                    </template>
                  </Column>
                  <Column field="evaluasi_hasil_dihitung_pada" header="Dihitung" style="width: 10rem">
                    <template #body="{ data }">
                      {{ dt(data.evaluasi_hasil_dihitung_pada) }}
                    </template>
                  </Column>
                </DataTable>
              </TabPanel>

              <TabPanel value="negosiasi">
                <div class="flex justify-content-end mb-3">
                  <Button
                    v-if="can('negosiasi_upsert')"
                    label="Tambah negosiasi"
                    icon="pi pi-plus"
                    size="small"
                    @click="openNegoForm()"
                  />
                </div>
                <DataTable :value="negosiasiRows" :loading="loading" size="small" striped-rows>
                  <template #empty>
                    <div class="ee-empty">
                      <p>Belum ada ronde negosiasi.</p>
                    </div>
                  </template>
                  <Column field="negosiasi_ronde" header="Ronde" style="width: 5rem" />
                  <Column field="vendor_nama" header="Vendor" />
                  <Column header="Penawaran" style="width: 8rem">
                    <template #body="{ data }">{{ money(data.negosiasi_penawaran) }}</template>
                  </Column>
                  <Column header="Tawar-balik" style="width: 8rem">
                    <template #body="{ data }">{{ money(data.negosiasi_tawar_balik) }}</template>
                  </Column>
                  <Column header="Harga akhir" style="width: 8rem">
                    <template #body="{ data }">{{ money(data.negosiasi_harga_akhir) }}</template>
                  </Column>
                  <Column header="Status" style="width: 8rem">
                    <template #body="{ data }">
                      <Tag
                        :value="data.negosiasi_status_approval"
                        :severity="negoSeverity[data.negosiasi_status_approval] || 'secondary'"
                      />
                    </template>
                  </Column>
                  <Column header="Aksi" style="width: 12rem">
                    <template #body="{ data }">
                      <div class="flex gap-1 flex-wrap">
                        <Button
                          v-if="can('negosiasi_upsert')"
                          icon="pi pi-pencil"
                          text
                          rounded
                          size="small"
                          aria-label="Ubah"
                          @click="openNegoForm(data)"
                        />
                        <Button
                          v-if="can('negosiasi_submit_ba')"
                          icon="pi pi-file"
                          text
                          rounded
                          size="small"
                          aria-label="BA"
                          @click="openBaForm(data)"
                        />
                      </div>
                    </template>
                  </Column>
                </DataTable>
              </TabPanel>
            </TabPanels>
          </Tabs>
        </template>

        <div v-else class="ee-empty">
          <img :src="emptyTableImg" alt="" width="120" height="120" />
          <p>Pilih paket untuk mulai evaluasi.</p>
        </div>
      </div>
    </div>

    <AppModalDialog
      v-model:visible="showSkorForm"
      variant="primary"
      icon="pi pi-pencil"
      title="Input skor manual"
      subtitle="Komponen harga otomatis tidak bisa diisi di sini"
      size="form"
    >
      <div class="ee-form-grid">
        <div class="ee-field">
          <label>Vendor</label>
          <Select
            v-model="skorForm.vendor_id"
            :options="vendorOptions"
            option-label="label"
            option-value="value"
            placeholder="Pilih vendor"
            class="w-full"
          />
        </div>
        <div class="ee-field">
          <label>Komponen</label>
          <Select
            v-model="skorForm.evaluasi_metode_komponen_id"
            :options="komponenManualOptions"
            option-label="label"
            option-value="value"
            placeholder="Pilih komponen"
            class="w-full"
          />
        </div>
        <div class="ee-field">
          <label>Nilai skor</label>
          <InputNumber v-model="skorForm.evaluasi_skor_nilai" :min="0" class="w-full" />
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showSkorForm = false" />
        <Button label="Simpan" :loading="saving" @click="saveSkor" />
      </template>
    </AppModalDialog>

    <AppModalDialog
      v-model:visible="showNegoForm"
      variant="primary"
      icon="pi pi-comments"
      title="Negosiasi"
      size="form"
    >
      <div class="ee-form-grid">
        <div class="ee-field">
          <label>Vendor</label>
          <Select
            v-model="negoForm.vendor_id"
            :options="vendorOptions"
            option-label="label"
            option-value="value"
            :disabled="!!negoForm.negosiasi_id"
            class="w-full"
          />
        </div>
        <div class="ee-field">
          <label>Ronde</label>
          <InputNumber v-model="negoForm.negosiasi_ronde" :min="1" class="w-full" />
        </div>
        <div class="ee-field">
          <label>Penawaran</label>
          <InputNumber v-model="negoForm.negosiasi_penawaran" :min="0" class="w-full" />
        </div>
        <div class="ee-field">
          <label>Tawar-balik</label>
          <InputNumber v-model="negoForm.negosiasi_tawar_balik" :min="0" class="w-full" />
        </div>
        <div class="ee-field">
          <label>Harga akhir</label>
          <InputNumber v-model="negoForm.negosiasi_harga_akhir" :min="0" class="w-full" />
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showNegoForm = false" />
        <Button label="Simpan" :loading="saving" @click="saveNego" />
      </template>
    </AppModalDialog>

    <AppModalDialog
      v-model:visible="showBaForm"
      variant="info"
      icon="pi pi-file"
      title="Berita acara negosiasi"
      size="md"
    >
      <div class="ee-field">
        <label for="ee-ba-url">URL BA</label>
        <InputText id="ee-ba-url" v-model="baForm.negosiasi_ba_url" class="w-full" />
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showBaForm = false" />
        <Button label="Simpan BA" :loading="saving" @click="saveBa" />
      </template>
    </AppModalDialog>
  </div>
</template>
