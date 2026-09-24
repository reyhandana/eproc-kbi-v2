<script setup>
/**
 * Profil request (baca) — tab multi-instance dari daftar (`payload.request_id`).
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
import { useRequestEdit } from '@/composables/useRequestEdit';
import { useUtils } from '@/composables/useUtils';
import './request-view.css';

/** Payload dari openModule — sumber PK multi-instance. */
const props = defineProps({
  payload: { type: Object, default: null },
});

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'request-view';

// Dispatcher API + RBAC view/edit + toast + konfirmasi + formatter
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const { can: canEdit } = useRbac('request-edit');
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError, formatCurrency, formatDateOnly } = useUtils();
const { openRequestEdit } = useRequestEdit(MODULE_ID);

/** PK request dari payload tab. */
const requestId = computed(() => String(props.payload?.request_id ?? '').trim() || null);
/** Loading bundel profil. */
const loading = ref(false);
/** Error muat profil. */
const pageError = ref('');
/** Bundel request_get. */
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
  const s = detail.value?.request_status;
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
    can('request_submit') &&
    editable.value,
);
/** Tampilkan 404 bila tanpa id setelah load. */
const showNotFound = computed(() => !loading.value && !requestId.value);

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

/** Teks kosong → em dash. */
function dash(val) {
  const s = val == null ? '' : String(val).trim();
  return s || '—';
}

/** Tanggal pengajuan tampilan. */
function tanggalRequest(val) {
  if (!val) return '—';
  try {
    return formatDateOnly(val) || dash(val);
  } catch {
    return dash(val);
  }
}

/** Jumlah subtotal rincian satu lingkup. */
function lingkupTotal(row) {
  return (row?.items || []).reduce((sum, it) => sum + Number(it.request_lingkup_item_subtotal || 0), 0);
}

/** Muat profil + meta flag. */
async function loadProfile() {
  if (!requestId.value) {
    detail.value = null;
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    const meta = await module(MODULE_ID, 'data', 'list', {});
    summary.value = meta?.result ?? meta;
    const res = await module(MODULE_ID, 'request', 'get', { request_id: requestId.value });
    detail.value = res?.result ?? res;
  } catch (e) {
    detail.value = null;
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Ajukan dari profil. */
async function submitRequest() {
  if (!detail.value) return;
  const ok = await confirm(
    'Ajukan request?',
    'Setelah diajukan, request terkunci sampai dikembalikan atau diputuskan.',
  );
  if (!ok) return;
  loading.value = true;
  try {
    const res = await module(MODULE_ID, 'request', 'submit', { request_id: detail.value.request_id });
    toast.success(res.message || 'Request diajukan.');
    window.dispatchEvent(
      new CustomEvent('fw:request-saved', { detail: { request_id: detail.value.request_id } }),
    );
    await loadProfile();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    loading.value = false;
  }
}

/** Refresh bila wizard di modal selesai. */
function onRequestSaved(ev) {
  const id = String(ev?.detail?.request_id ?? '');
  if (id && id === requestId.value) {
    loadProfile();
  }
}

watch(requestId, () => {
  loadProfile();
});

onMounted(() => {
  loadProfile();
  window.addEventListener('fw:request-saved', onRequestSaved);
});

onUnmounted(() => {
  window.removeEventListener('fw:request-saved', onRequestSaved);
});
</script>

<template>
  <div class="module-request-view">
    <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

    <div v-if="showNotFound" class="uv-missing">
      <p>Request tidak ditemukan. Buka dari daftar request.</p>
    </div>

    <template v-else-if="detail">
      <header class="uv-hero">
        <div class="uv-hero-top">
          <div>
            <p class="uv-kicker">{{ detail.request_nomor ? `Request ${detail.request_nomor}` : 'Request pengadaan' }}</p>
            <h2>{{ detail.request_judul }}</h2>
            <p class="uv-lead">{{ detail.request_deskripsi || 'Tidak ada deskripsi.' }}</p>
          </div>
          <div class="uv-actions">
            <Tag
              :value="statusLabel(detail.request_status)"
              :severity="statusSeverity[detail.request_status] || 'secondary'"
            />
            <Button
              v-if="canEdit('request_update') && editable && standaloneActive"
              label="Ubah"
              icon="pi pi-pencil"
              severity="secondary"
              outlined
              @click="openRequestEdit(detail)"
            />
            <Button
              v-if="canSubmit"
              label="Ajukan"
              icon="pi pi-send"
              :loading="loading"
              @click="submitRequest"
            />
          </div>
        </div>
        <div class="uv-kpis">
          <div class="uv-kpi">
            <span>HPS</span>
            <strong>{{ money(detail.request_hps) }}</strong>
          </div>
          <div class="uv-kpi">
            <span>Unit</span>
            <strong>{{ detail.unit_id || '—' }}</strong>
          </div>
          <div class="uv-kpi">
            <span>Lampiran</span>
            <strong>{{ (detail.dokumen || []).length }}</strong>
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
          </TabList>
          <TabPanels>
            <TabPanel value="ringkasan">
              <dl class="uv-dl">
                <dt>Plan Umum Pengadaan</dt>
                <dd>
                  {{
                    detail.plan_item
                      ? `${detail.plan_item.plan_item_nama} · saldo ${money(detail.plan_item.plan_item_saldo)}`
                      : dash(detail.plan_item_id)
                  }}
                </dd>
                <dt>Nomor pengajuan</dt>
                <dd>{{ dash(detail.request_nomor) }}</dd>
                <dt>Tanggal pengajuan</dt>
                <dd>{{ tanggalRequest(detail.request_tanggal) }}</dd>
                <dt>Unit/departemen pemohon</dt>
                <dd>{{ dash(detail.unit_id) }}</dd>
                <dt>Pemohon / PIC</dt>
                <dd>{{ dash(detail.request_pic) }}</dd>
                <dt>Nama kegiatan</dt>
                <dd>{{ dash(detail.request_judul) }}</dd>
                <dt>Jenis pengadaan</dt>
                <dd>{{ dash(detail.jenis_pengadaan?.jenis_pengadaan_nama) }}</dd>
                <dt>Kategori pengadaan</dt>
                <dd>{{ dash(detail.request_kategori) }}</dd>
                <dt>Metode pengadaan</dt>
                <dd>
                  {{
                    detail.metode
                      ? `${detail.metode.metode_nama} (${detail.metode.metode_kode})`
                      : dash(detail.metode_id)
                  }}
                </dd>
                <dt>Sumber anggaran</dt>
                <dd>{{ dash(detail.request_sumber_anggaran) }}</dd>
                <dt>Kode anggaran</dt>
                <dd>{{ dash(detail.request_kode_anggaran) }}</dd>
                <dt>Pagu anggaran</dt>
                <dd>{{ money(detail.request_pagu) }}</dd>
                <dt>HPS / OE</dt>
                <dd>{{ money(detail.request_hps) }}</dd>
                <dt>Lokasi pekerjaan</dt>
                <dd>{{ dash(detail.request_lokasi) }}</dd>
                <dt>Target pelaksanaan</dt>
                <dd>{{ dash(detail.detail?.request_target_pelaksanaan) }}</dd>
                <dt>Jangka waktu pelaksanaan</dt>
                <dd>{{ dash(detail.detail?.request_jangka_waktu) }}</dd>
                <dt>Jenis kontrak</dt>
                <dd>{{ dash(detail.detail?.request_jenis_kontrak) }}</dd>
                <dt>Cara pembayaran</dt>
                <dd>{{ dash(detail.detail?.request_cara_pembayaran) }}</dd>
                <dt>Kebutuhan TKDN</dt>
                <dd>{{ dash(detail.detail?.request_tkdn) }}</dd>
                <dt>PIC teknis</dt>
                <dd>{{ dash(detail.detail?.request_pic_teknis) }}</dd>
                <dt>Mode ikatan</dt>
                <dd>{{ detail.plan_binding || summary?.plan_binding || 'loose' }}</dd>
                <dt>Status</dt>
                <dd>{{ statusLabel(detail.request_status) }}</dd>
              </dl>
            </TabPanel>
            <TabPanel value="lingkup">
              <p v-if="!(detail.lingkup || []).length" class="uv-empty">Belum ada ruang lingkup.</p>
              <article
                v-for="(row, i) in detail.lingkup || []"
                :key="row.request_lingkup_id || i"
                class="uv-lingkup-card"
              >
                <h4>{{ row.request_lingkup_nama || `Lingkup ${i + 1}` }}</h4>
                <p class="uv-uraian">{{ row.request_lingkup_uraian || '—' }}</p>
                <DataTable :value="row.items || []" data-key="request_lingkup_item_id" size="small">
                  <template #empty>
                    <div class="uv-empty">Belum ada rincian.</div>
                  </template>
                  <Column header="No" style="width: 3rem">
                    <template #body="{ index }">{{ index + 1 }}</template>
                  </Column>
                  <Column field="request_lingkup_item_nama" header="Barang/Jasa" />
                  <Column field="request_lingkup_item_qty" header="Qty" />
                  <Column field="request_lingkup_item_satuan" header="Satuan" />
                  <Column header="Estimasi harga satuan">
                    <template #body="{ data }">{{ money(data.request_lingkup_item_harga_satuan) }}</template>
                  </Column>
                  <Column header="Subtotal">
                    <template #body="{ data }">{{ money(data.request_lingkup_item_subtotal) }}</template>
                  </Column>
                </DataTable>
                <p class="uv-lingkup-total">Subtotal: {{ money(lingkupTotal(row)) }}</p>
              </article>
              <dl class="uv-dl">
                <dt>Justifikasi</dt>
                <dd>{{ detail.detail?.request_justifikasi || '—' }}</dd>
                <dt>Penunjukan ke</dt>
                <dd>{{ detail.detail?.request_penunjukan_ke || '—' }}</dd>
                <dt>Potensi kenaikan</dt>
                <dd>{{ detail.detail?.request_potensi_kenaikan_harga || '—' }}</dd>
                <dt>Total HPS/OE</dt>
                <dd>{{ money(detail.request_hps) }}</dd>
              </dl>
            </TabPanel>
            <TabPanel value="lampiran">
              <DataTable :value="detail.dokumen || []" data-key="request_dokumen_id" size="small">
                <template #empty>
                  <div class="uv-empty">Belum ada lampiran.</div>
                </template>
                <Column field="request_dokumen_jenis" header="Jenis" />
                <Column field="request_dokumen_nama" header="Nama">
                  <template #body="{ data }">{{ data.request_dokumen_nama || '—' }}</template>
                </Column>
                <Column field="request_dokumen_url" header="Tautan" />
              </DataTable>
            </TabPanel>
          </TabPanels>
        </Tabs>
        <p class="uv-note">Setelah disetujui, request menjadi sumber satu paket (modul paket).</p>
      </div>
    </template>
  </div>
</template>
