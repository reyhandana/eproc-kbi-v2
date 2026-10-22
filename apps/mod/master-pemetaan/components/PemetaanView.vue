<script setup>
/**
 * Master–detail pemetaan: daftar metode (kiri) dan tahap terpilih (kanan).
 */
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import Tag from 'primevue/tag';
import ToggleSwitch from 'primevue/toggleswitch';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import AppTable from '@/components/ui/AppTable.vue';
import AppTableToolbar from '@/components/ui/AppTableToolbar.vue';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { unwrapList } from '../../_shared/eprocMdHelpers.ts';

// ============================================================
// PROPS / EMITS
// ============================================================
const props = defineProps({
  /** ID modul dispatcher (sama dengan layar induk). */
  moduleId: { type: String, required: true },
});

const emit = defineEmits(['changed']);

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + RBAC + umpan balik UI
const { module } = useApi();
const { can } = useRbac(props.moduleId);
const toast = useToast();
const { confirmDelete } = useSwal();
const { formatUserFacingError } = useUtils();
const { first, limit, rowsPerPageOptions, onPaginatorPage } = useFwTablePagination();

// ============================================================
// LOCAL STATE
// ============================================================
/** Error muat daftar metode. */
const pageError = ref('');
/** Keyword input daftar metode. */
const metodeKeyword = ref('');
/** Keyword terapan daftar metode. */
const appliedMetodeKeyword = ref('');
/** Daftar metode tenant. */
const metodeRows = ref([]);
/** Loading daftar metode. */
const metodeLoading = ref(false);
/** Baris metode yang dipilih. */
const selectedMetode = ref(null);

/** Keyword input daftar tahap. */
const tahapKeyword = ref('');
/** Keyword terapan daftar tahap. */
const appliedTahapKeyword = ref('');
/** Baris pemetaan tahap untuk metode terpilih. */
const tahapRows = ref([]);
/** Total pemetaan server-side. */
const tahapTotal = ref(0);
/** Loading daftar tahap. */
const tahapLoading = ref(false);
/** Opsi picklist tahap katalog. */
const tahapOptions = ref([]);

/** Dialog form pemetaan terbuka. */
const showForm = ref(false);
/** Mode form create|edit. */
const formMode = ref('create');
/** Draft pemetaan tahap. */
const form = ref({
  metode_tahap_id: null,
  metode_id: null,
  tahap_id: null,
  metode_tahap_urutan: 1,
  metode_tahap_wajib: true,
  metode_tahap_default: true,
  metode_tahap_tampil_vendor: true,
});
/** Menyimpan form pemetaan. */
const saving = ref(false);

/** Boleh tambah pemetaan. */
const canInsert = computed(() => can('metode_tahap_insert'));
/** Boleh ubah pemetaan. */
const canUpdate = computed(() => can('metode_tahap_update'));
/** Boleh hapus pemetaan. */
const canDelete = computed(() => can('metode_tahap_delete'));
/** Offset nomor baris tabel tahap. */
const tahapRowOffset = computed(() => first.value);
/** Label metode terpilih untuk header kanan. */
const selectedMetodeLabel = computed(() => {
  if (!selectedMetode.value) return '';
  return String(selectedMetode.value.metode_nama ?? '');
});
/** Tahap yang belum terpetakan (kecuali baris yang sedang diubah). */
const tahapSelectOptions = computed(() => {
  const used = new Set(tahapRows.value.map((row) => String(row.tahap_id)));
  if (formMode.value === 'edit' && form.value.tahap_id) {
    used.delete(String(form.value.tahap_id));
  }
  return tahapOptions.value.filter((row) => !used.has(String(row.tahap_id)));
});
/** Urutan default untuk pemetaan baru. */
const nextUrutan = computed(() => {
  const nums = tahapRows.value.map((row) => Number(row.metode_tahap_urutan) || 0);
  return nums.length ? Math.max(...nums) + 1 : 1;
});

// ============================================================
// HANDLERS
// ============================================================
/** Kelas baris metode: klik + highlight terpilih. */
function metodeRowClass(data) {
  const selected = selectedMetode.value && data.metode_id === selectedMetode.value.metode_id;
  return selected ? 'emp-row-clickable emp-row-selected' : 'emp-row-clickable';
}

/** Muat daftar metode tenant (panel kiri). */
async function loadMetodeList({ keepSelection = true } = {}) {
  metodeLoading.value = true;
  pageError.value = '';
  try {
    const res = await module(props.moduleId, 'picklist', 'metode', {
      page: 1,
      limit: 200,
      keyword: appliedMetodeKeyword.value,
    });
    metodeRows.value = unwrapList(res.result);
    if (!keepSelection || !selectedMetode.value) {
      selectedMetode.value = metodeRows.value[0] ?? null;
      return;
    }
    const stillThere = metodeRows.value.find((row) => row.metode_id === selectedMetode.value.metode_id);
    selectedMetode.value = stillThere ?? metodeRows.value[0] ?? null;
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    metodeRows.value = [];
    selectedMetode.value = null;
  } finally {
    metodeLoading.value = false;
  }
}

/** Muat pemetaan tahap untuk metode terpilih (panel kanan). */
async function loadTahapList() {
  if (!selectedMetode.value?.metode_id) {
    tahapRows.value = [];
    tahapTotal.value = 0;
    return;
  }
  tahapLoading.value = true;
  try {
    const page = Math.floor(first.value / limit.value) + 1;
    const res = await module(props.moduleId, 'metode_tahap', 'list', {
      page,
      limit: limit.value,
      keyword: appliedTahapKeyword.value,
      metode_id: selectedMetode.value.metode_id,
    });
    tahapRows.value = unwrapList(res.result);
    tahapTotal.value = Number(res.total ?? 0);
  } catch (e) {
    toast.error(formatUserFacingError(e));
    tahapRows.value = [];
    tahapTotal.value = 0;
  } finally {
    tahapLoading.value = false;
  }
}

/** Muat picklist tahap katalog untuk form. */
async function loadTahapOptions() {
  const res = await module(props.moduleId, 'picklist', 'tahap', { page: 1, limit: 200 });
  tahapOptions.value = unwrapList(res.result).map((row) => ({
    ...row,
    label: `${row.tahap_nama} (${row.tahap_kode})`,
  }));
}

/** Terapkan pencarian metode dan muat ulang panel kiri. */
function handleMetodeSearch() {
  appliedMetodeKeyword.value = metodeKeyword.value.trim();
  void loadMetodeList({ keepSelection: false });
}

/** Terapkan pencarian tahap pada metode terpilih. */
function handleTahapSearch() {
  appliedTahapKeyword.value = tahapKeyword.value.trim();
  first.value = 0;
  void loadTahapList();
}

/** Ganti halaman daftar tahap. */
function onTahapPage(event) {
  onPaginatorPage(event);
  void loadTahapList();
}

/** Pilih metode dari baris tabel kiri. */
function onMetodeRowClick(event) {
  const row = event?.data;
  if (!row?.metode_id) return;
  if (selectedMetode.value?.metode_id === row.metode_id) return;
  selectedMetode.value = row;
}

/** Buka form tambah pemetaan untuk metode terpilih. */
async function openCreate() {
  if (!selectedMetode.value?.metode_id) {
    toast.warning('Pilih metode di kiri terlebih dahulu.');
    return;
  }
  try {
    await loadTahapOptions();
  } catch (e) {
    toast.error(formatUserFacingError(e));
    return;
  }
  formMode.value = 'create';
  form.value = {
    metode_tahap_id: null,
    metode_id: selectedMetode.value.metode_id,
    tahap_id: null,
    metode_tahap_urutan: nextUrutan.value,
    metode_tahap_wajib: true,
    metode_tahap_default: true,
    metode_tahap_tampil_vendor: true,
  };
  showForm.value = true;
}

/** Buka form ubah pemetaan. */
async function openEdit(row) {
  try {
    await loadTahapOptions();
  } catch (e) {
    toast.error(formatUserFacingError(e));
    return;
  }
  formMode.value = 'edit';
  form.value = {
    metode_tahap_id: row.metode_tahap_id,
    metode_id: row.metode_id,
    tahap_id: row.tahap_id,
    metode_tahap_urutan: row.metode_tahap_urutan,
    metode_tahap_wajib: Boolean(row.metode_tahap_wajib),
    metode_tahap_default: row.metode_tahap_default === undefined ? true : Boolean(row.metode_tahap_default),
    metode_tahap_tampil_vendor: Boolean(row.metode_tahap_tampil_vendor),
  };
  showForm.value = true;
}

/** Simpan create/update pemetaan. */
async function saveForm() {
  saving.value = true;
  try {
    const action = formMode.value === 'edit' ? 'update' : 'insert';
    await module(props.moduleId, 'metode_tahap', action, { ...form.value });
    toast.success(formMode.value === 'edit' ? 'Pemetaan diperbarui.' : 'Pemetaan disimpan.');
    showForm.value = false;
    emit('changed');
    await Promise.all([loadTahapList(), loadMetodeList({ keepSelection: true })]);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Konfirmasi dan hapus pemetaan. */
async function handleDelete(row) {
  const ok = await confirmDelete('Hapus pemetaan?', 'Tahap ini tidak lagi mengikuti metode tersebut.');
  if (!ok) return;
  try {
    await module(props.moduleId, 'metode_tahap', 'delete', { metode_tahap_id: row.metode_tahap_id });
    toast.success('Pemetaan dihapus.');
    emit('changed');
    await Promise.all([loadTahapList(), loadMetodeList({ keepSelection: true })]);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

watch(
  () => selectedMetode.value?.metode_id,
  () => {
    appliedTahapKeyword.value = '';
    tahapKeyword.value = '';
    first.value = 0;
    void loadTahapList();
  },
);

onMounted(() => {
  void loadMetodeList({ keepSelection: false });
});

defineExpose({ reload: () => loadMetodeList({ keepSelection: true }) });
</script>

<template>
  <div class="emp-pemetaan">
    <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

    <div class="emp-split">
      <!-- ── Panel kiri: daftar metode ── -->
      <section class="emp-pane" aria-label="Daftar metode">
        <h2 class="emp-pane-title">Metode</h2>
        <AppTable
          :items="metodeRows"
          :loading="metodeLoading"
          data-key="metode_id"
          :row-class="metodeRowClass"
          :fill-viewport="false"
          :row-numbers="false"
          @row-click="onMetodeRowClick"
        >
          <template #toolbar>
            <AppTableToolbar>
              <AppTableSearchBar :loading="metodeLoading" :show-filter="false" @search="handleMetodeSearch">
                <template #search>
                  <IconField>
                    <InputIcon class="pi pi-search" />
                    <InputText
                      v-model="metodeKeyword"
                      size="small"
                      placeholder="Cari metode…"
                      style="min-width: 10rem; max-width: 16rem"
                      @keyup.enter="handleMetodeSearch"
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
                    aria-label="Muat ulang metode"
                    :loading="metodeLoading"
                    @click="loadMetodeList({ keepSelection: true })"
                  />
                </template>
              </AppTableSearchBar>
            </AppTableToolbar>
          </template>

          <Column field="metode_kode" header="Kode" style="width: 6.5rem">
            <template #body="{ data }">
              <AppHighlightText :text="data.metode_kode" :keyword="appliedMetodeKeyword" />
            </template>
          </Column>
          <Column field="metode_nama" header="Nama" style="min-width: 8rem">
            <template #body="{ data }">
              <AppHighlightText :text="data.metode_nama" :keyword="appliedMetodeKeyword" />
            </template>
          </Column>
          <Column field="tahap_count" header="Tahap" style="width: 4.5rem" body-class="text-center">
            <template #body="{ data }">{{ data.tahap_count ?? 0 }}</template>
          </Column>

          <template #empty>
            <div class="emp-empty emp-empty--compact" role="status">
              <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
              <h3 class="emp-empty-title">Belum ada metode</h3>
              <p>Tambahkan metode pengadaan di modul Metode terlebih dahulu.</p>
            </div>
          </template>
        </AppTable>
      </section>

      <!-- ── Panel kanan: tahap metode terpilih ── -->
      <section class="emp-pane" aria-label="Daftar tahap metode">
        <h2 class="emp-pane-title">Tahap</h2>

        <div v-if="!selectedMetode" class="emp-empty" role="status">
          <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
          <h3 class="emp-empty-title">Pilih metode</h3>
          <p>Klik satu metode di kiri untuk melihat dan mengatur tahapnya.</p>
        </div>

        <AppTable
          v-else
          :items="tahapRows"
          :loading="tahapLoading"
          data-key="metode_tahap_id"
          row-numbers
          :row-number-offset="tahapRowOffset"
          :fill-viewport="false"
        >
          <template #toolbar>
            <AppTableToolbar>
              <AppTableSearchBar :loading="tahapLoading" :show-filter="false" @search="handleTahapSearch">
                <template #search>
                  <IconField>
                    <InputIcon class="pi pi-search" />
                    <InputText
                      v-model="tahapKeyword"
                      size="small"
                      placeholder="Cari tahap…"
                      style="min-width: 10rem; max-width: 18rem"
                      @keyup.enter="handleTahapSearch"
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
                    aria-label="Muat ulang tahap"
                    :loading="tahapLoading"
                    @click="loadTahapList"
                  />
                  <Button
                    v-if="canInsert"
                    label="Tambah tahap"
                    icon="pi pi-plus"
                    size="small"
                    :disabled="!selectedMetode"
                    @click="openCreate"
                  />
                </template>
              </AppTableSearchBar>
            </AppTableToolbar>
          </template>

          <Column header="Tahap" style="min-width: 10rem">
            <template #body="{ data }">
              <div>
                <AppHighlightText class="font-semibold" :text="data.tahap_nama" :keyword="appliedTahapKeyword" />
                <div class="text-color-secondary text-sm">{{ data.tahap_kode }}</div>
              </div>
            </template>
          </Column>
          <Column field="metode_tahap_urutan" header="Urutan" style="width: 5.5rem" />
          <Column header="Default" style="width: 5.5rem">
            <template #body="{ data }">
              <Tag
                :value="(data.metode_tahap_default === undefined ? true : data.metode_tahap_default) ? 'Ya' : 'Tidak'"
                :severity="(data.metode_tahap_default === undefined ? true : data.metode_tahap_default) ? 'success' : 'secondary'"
              />
            </template>
          </Column>
          <Column header="Wajib" style="width: 5.5rem">
            <template #body="{ data }">
              <Tag
                :value="data.metode_tahap_wajib ? 'Ya' : 'Tidak'"
                :severity="data.metode_tahap_wajib ? 'success' : 'secondary'"
              />
            </template>
          </Column>
          <Column header="Tampil vendor" style="width: 7rem">
            <template #body="{ data }">
              <Tag
                :value="data.metode_tahap_tampil_vendor ? 'Ya' : 'Tidak'"
                :severity="data.metode_tahap_tampil_vendor ? 'info' : 'secondary'"
              />
            </template>
          </Column>
          <Column header="" style="width: 6.5rem" body-class="text-right">
            <template #body="{ data }">
              <div class="emp-row-actions">
                <Button
                  v-if="canUpdate"
                  icon="pi pi-pencil"
                  text
                  rounded
                  size="small"
                  aria-label="Ubah"
                  @click="openEdit(data)"
                />
                <Button
                  v-if="canDelete"
                  icon="pi pi-trash"
                  text
                  rounded
                  size="small"
                  severity="danger"
                  aria-label="Hapus"
                  @click="handleDelete(data)"
                />
              </div>
            </template>
          </Column>

          <template #empty>
            <div class="emp-empty emp-empty--compact" role="status">
              <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
              <h3 class="emp-empty-title">Belum ada tahap</h3>
              <p>Hubungkan tahap katalog ke metode ini. Atur urutan, default (otomatis saat buat pengadaan), dan kewajiban.</p>
            </div>
          </template>
          <template #footer>
            <AppPaginatorBar
              :first="first"
              :rows="limit"
              :total-records="tahapTotal"
              :rows-per-page-options="rowsPerPageOptions"
              record-label="tahap"
              @page="onTahapPage"
            />
          </template>
        </AppTable>
      </section>
    </div>

    <AppModalDialog
      v-model:visible="showForm"
      variant="primary"
      :icon="formMode === 'edit' ? 'pi pi-pencil' : 'pi pi-plus'"
      :title="formMode === 'edit' ? 'Ubah tahap metode' : 'Tambah tahap metode'"
      :subtitle="selectedMetodeLabel"
      size="form"
    >
      <div class="fw-dialog-host">
        <div class="emp-form-grid">
          <div class="emp-field emp-field--full">
            <label for="emp-mt-tahap">Tahap <span class="emp-req">*</span></label>
            <Select
              id="emp-mt-tahap"
              v-model="form.tahap_id"
              :options="tahapSelectOptions"
              option-label="label"
              option-value="tahap_id"
              placeholder="Pilih tahap"
              filter
              fluid
            />
          </div>
          <div class="emp-field">
            <label for="emp-mt-urutan">Urutan <span class="emp-req">*</span></label>
            <InputNumber id="emp-mt-urutan" v-model="form.metode_tahap_urutan" fluid :min="0" />
          </div>
          <div class="emp-field">
            <label for="emp-mt-default">Default (otomatis saat buat pengadaan)</label>
            <ToggleSwitch input-id="emp-mt-default" v-model="form.metode_tahap_default" />
          </div>
          <div class="emp-field">
            <label for="emp-mt-wajib">Wajib dilalui</label>
            <ToggleSwitch input-id="emp-mt-wajib" v-model="form.metode_tahap_wajib" />
          </div>
          <div class="emp-field">
            <label for="emp-mt-vendor">Tampil ke vendor</label>
            <ToggleSwitch input-id="emp-mt-vendor" v-model="form.metode_tahap_tampil_vendor" />
          </div>
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" @click="showForm = false" />
        <Button label="Simpan" icon="pi pi-check" size="small" :loading="saving" @click="saveForm" />
      </template>
    </AppModalDialog>
  </div>
</template>

<style scoped>
.emp-pemetaan {
  color: var(--fw-text, var(--p-text-color, #0f172a));
}

.emp-split {
  display: grid;
  grid-template-columns: minmax(17rem, 26rem) minmax(0, 1fr);
  gap: 1rem;
  align-items: start;
}

@media (max-width: 900px) {
  .emp-split {
    grid-template-columns: 1fr;
  }
}

.emp-pane {
  min-width: 0;
}

.emp-pane-title {
  margin: 0 0 0.35rem;
  font-size: 0.95rem;
  font-weight: 650;
}

.emp-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.65rem;
  padding: 2rem 1rem;
  text-align: center;
  color: var(--fw-text-muted, var(--p-text-muted-color, #64748b));
}

.emp-empty--compact {
  padding: 1.25rem 0.75rem;
}

.pl-empty-ico {
  display: inline-grid;
  place-items: center;
  width: 3.5rem;
  height: 3.5rem;
  border-radius: 50%;
  background: var(--p-surface-200, #e2e8f0);
  color: var(--fw-text-muted, var(--p-text-muted-color, #64748b));
}

.pl-empty-ico .pi {
  font-size: 1.5rem;
}

.emp-empty p {
  margin: 0;
  max-width: 28rem;
  font-size: 0.88rem;
  line-height: 1.45;
}

.emp-empty-title {
  margin: 0;
  color: var(--fw-text, var(--p-text-color, #0f172a));
  font-size: 1rem;
}

.emp-form-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
  gap: 0.85rem 1rem;
}

.emp-field {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.emp-field--full {
  grid-column: 1 / -1;
}

.emp-field label {
  font-weight: 600;
  font-size: 0.8rem;
}

.emp-req {
  color: var(--p-red-500, #ef4444);
}

.emp-row-actions {
  display: inline-flex;
  gap: 0.25rem;
  justify-content: flex-end;
}

:deep(.emp-row-clickable) {
  cursor: pointer;
}

:deep(tr.emp-row-selected) {
  background: color-mix(in srgb, var(--p-primary-color, #2563eb) 12%, transparent) !important;
}
</style>
