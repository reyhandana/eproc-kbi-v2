<script setup>
/**
 * Profil usulan (baca) — tab multi-instance dari daftar (`payload.usulan_id`).
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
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
import { useUsulanEdit } from '@/composables/useUsulanEdit';
import { useUtils } from '@/composables/useUtils';
import './usulan-view.css';

/** Payload dari openModule — sumber PK multi-instance. */
const props = defineProps({
  payload: { type: Object, default: null },
});

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'usulan-view';

// Dispatcher API + RBAC view/edit + toast + konfirmasi + formatter
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const { can: canEdit } = useRbac('usulan-edit');
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError, formatCurrency } = useUtils();
const { openUsulanEdit } = useUsulanEdit(MODULE_ID);

/** PK usulan dari payload tab. */
const usulanId = computed(() => String(props.payload?.usulan_id ?? '').trim() || null);
/** Loading bundel profil. */
const loading = ref(false);
/** Error muat profil. */
const pageError = ref('');
/** Bundel usulan_get. */
const detail = ref(null);
/** Tab konten aktif. */
const activeTab = ref('ringkasan');
/** Ringkasan flag tenant. */
const summary = ref(null);

/** Severity Tag per status. */
const statusSeverity = {
  draft: 'secondary',
  dikirim: 'info',
  pending: 'warn',
  disetujui: 'success',
  ditolak: 'danger',
  dikembalikan: 'contrast',
};

/** Status masih boleh diubah di wizard. */
const editable = computed(() => {
  const s = detail.value?.usulan_status;
  return s === 'draft' || s === 'dikembalikan';
});
/** Form mandiri aktif. */
const standaloneActive = computed(
  () => summary.value?.standalone_active !== false && summary.value?.request_form !== 'embedded_in_letter',
);
/** Boleh ajukan dari profil. */
const canSubmit = computed(
  () =>
    standaloneActive.value &&
    can('usulan_submit') &&
    editable.value,
);
/** Tampilkan 404 bila tanpa id setelah load. */
const showNotFound = computed(() => !loading.value && !usulanId.value);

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

/** Muat profil + meta flag. */
async function loadProfile() {
  if (!usulanId.value) {
    detail.value = null;
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    const meta = await module(MODULE_ID, 'data', 'list', {});
    summary.value = meta?.result ?? meta;
    const res = await module(MODULE_ID, 'usulan', 'get', { usulan_id: usulanId.value });
    detail.value = res?.result ?? res;
  } catch (e) {
    detail.value = null;
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Ajukan dari profil. */
async function submitUsulan() {
  if (!detail.value) return;
  const ok = await confirm(
    'Ajukan usulan?',
    'Setelah diajukan, usulan terkunci sampai dikembalikan atau diputuskan.',
  );
  if (!ok) return;
  loading.value = true;
  try {
    const res = await module(MODULE_ID, 'usulan', 'submit', { usulan_id: detail.value.usulan_id });
    toast.success(res.message || 'Usulan diajukan.');
    window.dispatchEvent(
      new CustomEvent('fw:usulan-saved', { detail: { usulan_id: detail.value.usulan_id } }),
    );
    await loadProfile();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    loading.value = false;
  }
}

/** Refresh bila wizard di modal selesai. */
function onUsulanSaved(ev) {
  const id = String(ev?.detail?.usulan_id ?? '');
  if (id && id === usulanId.value) {
    loadProfile();
  }
}

watch(usulanId, () => {
  loadProfile();
});

onMounted(() => {
  loadProfile();
  window.addEventListener('fw:usulan-saved', onUsulanSaved);
});

onUnmounted(() => {
  window.removeEventListener('fw:usulan-saved', onUsulanSaved);
});
</script>

<template>
  <div class="module-usulan-view">
    <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

    <div v-if="showNotFound" class="uv-missing">
      <p>Usulan tidak ditemukan. Buka dari daftar usulan.</p>
    </div>

    <template v-else-if="detail">
      <header class="uv-hero">
        <div class="uv-hero-top">
          <div>
            <p class="uv-kicker">Usulan pengadaan</p>
            <h2>{{ detail.usulan_judul }}</h2>
            <p class="uv-lead">{{ detail.usulan_deskripsi || 'Tidak ada deskripsi.' }}</p>
          </div>
          <div class="uv-actions">
            <Tag
              :value="statusLabel(detail.usulan_status)"
              :severity="statusSeverity[detail.usulan_status] || 'secondary'"
            />
            <Button
              v-if="canEdit('usulan_update') && editable && standaloneActive"
              label="Ubah"
              icon="pi pi-pencil"
              severity="secondary"
              outlined
              @click="openUsulanEdit(detail)"
            />
            <Button
              v-if="canSubmit"
              label="Ajukan"
              icon="pi pi-send"
              :loading="loading"
              @click="submitUsulan"
            />
          </div>
        </div>
        <div class="uv-kpis">
          <div class="uv-kpi">
            <span>HPS</span>
            <strong>{{ money(detail.usulan_hps) }}</strong>
          </div>
          <div class="uv-kpi">
            <span>Unit</span>
            <strong>{{ detail.unit_id || '—' }}</strong>
          </div>
          <div class="uv-kpi">
            <span>Lampiran</span>
            <strong>{{ (detail.dokumen || []).length }}</strong>
          </div>
          <div class="uv-kpi">
            <span>Tim</span>
            <strong>{{ (detail.tim || []).length }}</strong>
          </div>
          <div class="uv-kpi">
            <span>Penyedia</span>
            <strong>{{ (detail.vendors || []).length }}</strong>
          </div>
        </div>
      </header>

      <div class="uv-body">
        <Tabs v-model:value="activeTab">
          <TabList>
            <Tab value="ringkasan">
              <span class="inline-flex align-items-center gap-2">
                <i class="pi pi-file" aria-hidden="true" /> Ringkasan
              </span>
            </Tab>
            <Tab value="lingkup">
              <span class="inline-flex align-items-center gap-2">
                <i class="pi pi-list" aria-hidden="true" /> Lingkup
              </span>
            </Tab>
            <Tab value="lampiran">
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
                <i class="pi pi-building" aria-hidden="true" /> Penyedia
              </span>
            </Tab>
          </TabList>
          <TabPanels>
            <TabPanel value="ringkasan">
              <dl class="uv-dl">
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
            </TabPanel>
            <TabPanel value="lingkup">
              <dl class="uv-dl">
                <dt>Ruang lingkup</dt>
                <dd>{{ detail.detail?.usulan_ruang_lingkup || '—' }}</dd>
                <dt>Justifikasi</dt>
                <dd>{{ detail.detail?.usulan_justifikasi || '—' }}</dd>
                <dt>Penunjukan ke</dt>
                <dd>{{ detail.detail?.usulan_penunjukan_ke || '—' }}</dd>
                <dt>Potensi kenaikan</dt>
                <dd>{{ detail.detail?.usulan_potensi_kenaikan_harga || '—' }}</dd>
              </dl>
            </TabPanel>
            <TabPanel value="lampiran">
              <DataTable :value="detail.dokumen || []" data-key="usulan_dokumen_id" size="small">
                <template #empty>
                  <div class="uv-empty">Belum ada lampiran.</div>
                </template>
                <Column field="usulan_dokumen_jenis" header="Jenis" />
                <Column field="usulan_dokumen_nama" header="Nama">
                  <template #body="{ data }">{{ data.usulan_dokumen_nama || '—' }}</template>
                </Column>
                <Column field="usulan_dokumen_url" header="Tautan" />
              </DataTable>
            </TabPanel>
            <TabPanel value="tim">
              <DataTable :value="detail.tim || []" data-key="usulan_tim_id" size="small">
                <template #empty>
                  <div class="uv-empty">Belum ada anggota tim.</div>
                </template>
                <Column field="user_id" header="User" />
                <Column field="usulan_tim_peran" header="Peran" />
                <Column field="usulan_tim_otomatis" header="Otomatis" style="width: 7rem">
                  <template #body="{ data }">
                    <Tag
                      :value="data.usulan_tim_otomatis ? 'Ya' : 'Tidak'"
                      :severity="data.usulan_tim_otomatis ? 'info' : 'secondary'"
                    />
                  </template>
                </Column>
              </DataTable>
            </TabPanel>
            <TabPanel value="vendor">
              <DataTable :value="detail.vendors || []" data-key="usulan_vendor_id" size="small">
                <template #empty>
                  <div class="uv-empty">Belum ada undangan penyedia.</div>
                </template>
                <Column field="vendor_nama" header="Nama">
                  <template #body="{ data }">{{ data.vendor_nama || data.vendor_id }}</template>
                </Column>
                <Column field="vendor_npwp" header="NPWP">
                  <template #body="{ data }">{{ data.vendor_npwp || '—' }}</template>
                </Column>
              </DataTable>
            </TabPanel>
          </TabPanels>
        </Tabs>
        <p class="uv-note">Setelah disetujui, usulan menjadi sumber satu paket (modul paket).</p>
      </div>
    </template>
  </div>
</template>
