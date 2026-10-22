<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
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
import AppTable from '@/components/ui/AppTable.vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import EprocDomainCard from '../_shared/EprocDomainCard.vue';
import './penetapan.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'penetapan';

// Dispatcher API + RBAC + toast + formatter
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError, formatDate } = useUtils();

// ============================================================
// LOCAL STATE
// ============================================================
/** Error muat halaman. */
const pageError = ref('');
/** Sedang memuat. */
const loading = ref(false);
/** Sedang menyimpan. */
const saving = ref(false);
/** Tab aktif: ranking | penetapan | pic. */
const activeTab = ref('ranking');
/** Opsi paket picklist. */
const paketOptions = ref([]);
/** Paket terpilih. */
/** Payload dari pembuka (mis. Detail Paket): paket yang langsung dipilih. */
const props = defineProps({
  payload: { type: Object, default: null },
});
const selectedPaketId = ref(props.payload?.paket_id ?? null);
/** Baris ranking evaluasi_hasil. */
const hasilRows = ref([]);
/** Detail penetapan paket. */
const penetapanDetail = ref(null);
/** Baris PIC. */
const picRows = ref([]);
/** Vendor terpilih untuk rekomendasi. */
const selectedVendorId = ref(null);
/** Form assign PIC. */
const picForm = reactive({
  user_id: '',
});

/** Payload list: array langsung atau legacy terbungkus. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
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

/** Severity status penetapan. */
function statusSeverity(status) {
  switch (String(status || '').trim()) {
    case 'direkomendasikan':
      return 'info';
    case 'pending_approval':
      return 'warn';
    case 'ditetapkan':
      return 'success';
    case 'dibatalkan':
      return 'danger';
    default:
      return 'secondary';
  }
}

/** Opsi vendor dari ranking. */
const vendorOptions = computed(() =>
  hasilRows.value.map((r) => ({
    label: `Rank ${r.evaluasi_hasil_rank ?? '—'} — ${r.vendor_nama || r.vendor_id}`,
    value: r.vendor_id,
  })),
);

/** Status penetapan saat ini. */
const currentStatus = computed(() => penetapanDetail.value?.penetapan_status || null);

/** Boleh rekomendasi. */
const canRekomendasiUi = computed(() => {
  const s = currentStatus.value;
  return !s || s === 'draft' || s === 'direkomendasikan' || s === 'pending_approval';
});

/** Boleh tetapkan. */
const canTetapkanUi = computed(() => {
  const s = currentStatus.value;
  return s === 'draft' || s === 'direkomendasikan' || s === 'pending_approval';
});

/** Muat picklist paket. */
async function loadPaketPicklist() {
  if (!can('penetapan_paket_picklist') && !can('data_list')) {
    paketOptions.value = [];
    return;
  }
  try {
    const res = await module(MODULE_ID, 'penetapan', 'paket_picklist', {});
    paketOptions.value = unwrapList(res.result).map((p) => {
      const flag = p.punya_evaluasi_hasil ? 'evaluasi ✓' : 'belum evaluasi';
      const st = p.penetapan_status ? ` · ${p.penetapan_status}` : '';
      return {
        label: `${p.paket_judul || 'Paket'} (${flag}${st})`,
        value: p.paket_id,
      };
    });
  } catch (e) {
    paketOptions.value = [];
    if (!pageError.value) {
      pageError.value = formatUserFacingError(e);
    }
  }
}

/** Muat ranking hasil evaluasi. */
async function loadHasil() {
  if (!selectedPaketId.value || !can('penetapan_hasil_picklist')) {
    hasilRows.value = [];
    return;
  }
  const res = await module(MODULE_ID, 'penetapan', 'hasil_picklist', {
    paket_id: selectedPaketId.value,
  });
  hasilRows.value = unwrapList(res.result);
  if (!selectedVendorId.value && hasilRows.value.length) {
    selectedVendorId.value = hasilRows.value[0].vendor_id;
  }
}

/** Muat detail penetapan. */
async function loadPenetapan() {
  if (!selectedPaketId.value || !can('penetapan_get')) {
    penetapanDetail.value = null;
    return;
  }
  try {
    const res = await module(MODULE_ID, 'penetapan', 'get', {
      paket_id: selectedPaketId.value,
    });
    penetapanDetail.value = res.result?.result ?? res.result ?? null;
    if (penetapanDetail.value?.vendor_id_pemenang) {
      selectedVendorId.value = penetapanDetail.value.vendor_id_pemenang;
    }
  } catch {
    /** Belum ada baris penetapan untuk paket — normal sebelum rekomendasi. */
    penetapanDetail.value = null;
  }
}

/** Muat daftar PIC. */
async function loadPic() {
  if (!selectedPaketId.value || !can('pic_list')) {
    picRows.value = [];
    return;
  }
  const res = await module(MODULE_ID, 'pic', 'list', {
    paket_id: selectedPaketId.value,
  });
  picRows.value = unwrapList(res.result);
}

/** Muat data paket terpilih. */
async function loadPaketData() {
  if (!selectedPaketId.value) {
    hasilRows.value = [];
    penetapanDetail.value = null;
    picRows.value = [];
    selectedVendorId.value = null;
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    await Promise.all([loadHasil(), loadPenetapan(), loadPic()]);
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
  // Paket sudah dipilih dari pembuka (Detail Paket): watcher tidak terpicu, muat langsung.
  if (selectedPaketId.value) await loadPaketData();
}

/** Simpan rekomendasi pemenang. */
async function saveRekomendasi() {
  if (!can('penetapan_rekomendasi') || !selectedPaketId.value || !selectedVendorId.value) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'penetapan', 'rekomendasi', {
      paket_id: selectedPaketId.value,
      vendor_id_pemenang: selectedVendorId.value,
    });
    toast.success(res.message || 'Rekomendasi disimpan');
    await Promise.all([loadPenetapan(), loadHasil()]);
    activeTab.value = 'penetapan';
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Tetapkan pemenang. */
async function tetapkanPemenang() {
  if (!can('penetapan_tetapkan') || !selectedPaketId.value) return;
  const ok = await confirm(
    'Tetapkan pemenang?',
    'Penetapan didasarkan pada hasil evaluasi (bukan harga lelang otomatis). Tindakan ini dicatat di audit.',
  );
  if (!ok) return;
  saving.value = true;
  try {
    const payload = { paket_id: selectedPaketId.value };
    if (penetapanDetail.value?.penetapan_id) {
      payload.penetapan_id = penetapanDetail.value.penetapan_id;
    }
    const res = await module(MODULE_ID, 'penetapan', 'tetapkan', payload);
    toast.success(res.message || 'Pemenang ditetapkan');
    await loadPenetapan();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Assign PIC. */
async function assignPic() {
  if (!can('pic_assign') || !selectedPaketId.value) return;
  const userId = String(picForm.user_id || '').trim();
  if (!userId) {
    toast.error('Isi user ID PIC.');
    return;
  }
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'pic', 'assign', {
      paket_id: selectedPaketId.value,
      user_id: userId,
    });
    toast.success(res.message || 'PIC ditugaskan');
    picForm.user_id = '';
    await loadPic();
    activeTab.value = 'pic';
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

watch(selectedPaketId, () => {
  selectedVendorId.value = null;
  loadPaketData();
});

onMounted(boot);
</script>

<template>
  <div class="module-penetapan">
    <EprocDomainCard
      title="Penetapan Pemenang & PIC"
      description="Rekomendasi dari ranking evaluasi, tetapkan pemenang, lalu assign PIC pelaksana."
      icon="ti ti-trophy"
    >
      <template #actions>
        <Button
          v-if="can('penetapan_tetapkan') && selectedPaketId && canTetapkanUi"
          label="Tetapkan pemenang"
          icon="pi pi-verified"
          :loading="saving"
          severity="success"
          @click="tetapkanPemenang"
        />
      </template>

      <AppPageAlert v-if="pageError" :message="pageError" class="mb-3" />

        <div class="ep-toolbar">
          <div class="ep-field" style="min-width: 22rem; flex: 1">
            <label for="ep-paket">Paket</label>
            <Select
              id="ep-paket"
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
          <div class="ep-meta">
            <Tag
              v-if="currentStatus"
              :value="currentStatus"
              :severity="statusSeverity(currentStatus)"
            />
            <Tag
              v-else
              value="belum ada penetapan"
              severity="secondary"
            />
            <Tag
              :value="`${hasilRows.length} vendor di ranking`"
              severity="info"
            />
          </div>

          <Message
            v-if="hasilRows.length === 0"
            severity="warn"
            class="mb-3"
            :closable="false"
          >
            Belum ada hasil evaluasi untuk paket ini. Hitung ranking di modul Evaluasi sebelum merekomendasikan pemenang.
          </Message>

          <Tabs v-model:value="activeTab">
            <TabList>
              <Tab value="ranking">
                <span class="inline-flex align-items-center gap-2">
                  <i class="pi pi-chart-bar" aria-hidden="true" />
                  Ranking
                </span>
              </Tab>
              <Tab value="penetapan">
                <span class="inline-flex align-items-center gap-2">
                  <i class="pi pi-trophy" aria-hidden="true" />
                  Penetapan
                </span>
              </Tab>
              <Tab value="pic">
                <span class="inline-flex align-items-center gap-2">
                  <i class="pi pi-user" aria-hidden="true" />
                  PIC
                </span>
              </Tab>
            </TabList>
            <TabPanels>
              <TabPanel value="ranking">
                <p class="ep-muted mb-3">
                  Ranking disalin dari hasil evaluasi (bukan harga lelang otomatis).
                </p>
                <AppTable
                  :items="hasilRows"
                  :loading="loading"
                  data-key="evaluasi_hasil_id"
                  :fill-viewport="false"
                >
                  <template #empty>
                    <div class="ep-empty">
                      <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
                      <p>Belum ada hasil evaluasi untuk paket ini.</p>
                    </div>
                  </template>
                  <Column field="evaluasi_hasil_rank" header="Rank" style="width: 5rem" />
                  <Column field="vendor_nama" header="Vendor" />
                  <Column field="evaluasi_hasil_nilai_akhir" header="Nilai akhir" style="width: 8rem" />
                </AppTable>

                <div v-if="can('penetapan_rekomendasi') && canRekomendasiUi" class="ep-form-row mt-3">
                  <div class="ep-field" style="min-width: 18rem; flex: 1">
                    <label for="ep-vendor">Vendor rekomendasi</label>
                    <Select
                      id="ep-vendor"
                      v-model="selectedVendorId"
                      :options="vendorOptions"
                      option-label="label"
                      option-value="value"
                      placeholder="Pilih dari ranking"
                      class="w-full"
                      :disabled="hasilRows.length === 0"
                    />
                  </div>
                  <Button
                    label="Simpan rekomendasi"
                    icon="pi pi-save"
                    :loading="saving"
                    :disabled="!selectedVendorId || hasilRows.length === 0"
                    @click="saveRekomendasi"
                  />
                </div>
              </TabPanel>

              <TabPanel value="penetapan">
                <template v-if="penetapanDetail">
                  <div class="ep-meta mb-3">
                    <Tag
                      :value="penetapanDetail.penetapan_status"
                      :severity="statusSeverity(penetapanDetail.penetapan_status)"
                    />
                    <span class="ep-muted">
                      Pemenang: <strong>{{ penetapanDetail.vendor_nama || penetapanDetail.vendor_id_pemenang }}</strong>
                    </span>
                    <span class="ep-muted">Diperbarui {{ dt(penetapanDetail.updated_at) }}</span>
                  </div>

                  <Message severity="info" class="mb-3" :closable="false">
                    Dasar ranking disalin dari hasil evaluasi saat rekomendasi atau penetapan (untuk jejak audit).
                  </Message>

                  <AppTable
                    v-if="Array.isArray(penetapanDetail.penetapan_dasar_ranking?.ranking)"
                    :items="penetapanDetail.penetapan_dasar_ranking.ranking"
                    data-key="evaluasi_hasil_id"
                    :fill-viewport="false"
                  >
                    <Column field="rank" header="Rank" style="width: 5rem" />
                    <Column field="vendor_nama" header="Vendor" />
                    <Column field="nilai_akhir" header="Nilai" style="width: 8rem" />
                  </AppTable>

                  <div class="ep-actions">
                    <Button
                      v-if="can('penetapan_tetapkan') && canTetapkanUi"
                      label="Tetapkan pemenang"
                      icon="pi pi-verified"
                      severity="success"
                      :loading="saving"
                      @click="tetapkanPemenang"
                    />
                  </div>
                </template>
                <div v-else class="ep-empty">
                  <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
                  <p>Belum ada rekomendasi. Pilih vendor di tab Ranking lalu simpan.</p>
                </div>
              </TabPanel>

              <TabPanel value="pic">
                <div v-if="can('pic_assign')" class="ep-form-row">
                  <div class="ep-field" style="min-width: 14rem; flex: 1">
                    <label for="ep-pic-user">User ID PIC</label>
                    <InputText
                      id="ep-pic-user"
                      v-model="picForm.user_id"
                      class="w-full"
                      placeholder="ID pengguna"
                    />
                  </div>
                  <Button
                    label="Assign PIC"
                    icon="pi pi-user-plus"
                    :loading="saving"
                    @click="assignPic"
                  />
                </div>
                <p class="ep-muted mb-3">
                  Hanya satu PIC aktif per paket. Assign baru menonaktifkan PIC aktif sebelumnya.
                </p>

                <AppTable
                  :items="picRows"
                  :loading="loading"
                  data-key="pic_id"
                  :fill-viewport="false"
                >
                  <template #empty>
                    <div class="ep-empty">
                      <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
                      <p>Belum ada PIC untuk paket ini.</p>
                    </div>
                  </template>
                  <Column field="user_nama" header="Nama" />
                  <Column field="user_id" header="User ID" />
                  <Column field="pic_status" header="Status" style="width: 7rem">
                    <template #body="{ data }">
                      <Tag
                        :value="data.pic_status"
                        :severity="data.pic_status === 'aktif' ? 'success' : 'secondary'"
                      />
                    </template>
                  </Column>
                  <Column field="updated_at" header="Diperbarui" style="width: 10rem">
                    <template #body="{ data }">
                      {{ dt(data.updated_at) }}
                    </template>
                  </Column>
                </AppTable>
              </TabPanel>
            </TabPanels>
          </Tabs>
        </template>

        <div v-else class="ep-empty">
                  <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
                  <p>Pilih paket untuk meninjau ranking dan menetapkan pemenang.</p>
                </div>
    </EprocDomainCard>
  </div>
</template>
