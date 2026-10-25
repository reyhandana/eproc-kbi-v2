<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useUtils } from '@/composables/useUtils';
import './masa-sanggah-dialog.css';
import RefStatusTag from './RefStatusTag.vue';
import SanggahDialog from './SanggahDialog.vue';
import { STATUS_LABEL, STATUS_TONE, bisaCatat } from './sanggahStatus.js';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** paket_tahap_id tahap masa sanggah yang dibuka. */
  paketTahapId: { type: String, required: true },
  /** Grup menu + label breadcrumb dari metadata fw_modules. */
  breadcrumbGroup: { type: String, default: '' },
  breadcrumbCurrent: { type: String, default: '' },
  /** Buka dialog catat otomatis setelah data termuat (aksi cepat dari daftar). */
  autoOpenCatat: { type: Boolean, default: false },
});
const emit = defineEmits(['back', 'changed']);

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + RBAC modul ini + formatter
const { module } = useApi();
const { can } = useRbac(props.moduleId);
const { formatDate, formatUserFacingError } = useUtils();

// ============================================================
// STATE
// ============================================================
/** Hasil masa_sanggah.get (tampilan panitia). */
const data = ref(null);
/** Spinner muat + galat muat. */
const loading = ref(true);
const loadError = ref('');
/** Dialog panitia: terbuka + sanggah yang ditinjau ('' = catat baru). */
const staf = reactive({ visible: false, sanggahId: '' });
/** Dialog otomatis sudah dibuka sekali (hindari muncul lagi saat muat ulang). */
const opened = ref(false);

// ============================================================
// COMPUTED
// ============================================================
/** Ringkas paket (judul, kode, status). */
const paket = computed(() => data.value?.paket ?? null);
/** Daftar sanggah. */
const sanggah = computed(() => data.value?.sanggah ?? []);
/** Hitungan per status. */
const counts = computed(() => data.value?.status_counts ?? {});
/** Masa sanggah sedang berjalan (pencatatan baru diizinkan). */
const masaBerjalan = computed(() => bisaCatat(data.value?.tahap_status));
/** Paket sudah diumumkan dan belum selesai/dibatalkan. */
const paketAktif = computed(() => ['published', 'berjalan', 'evaluasi'].includes(String(paket.value?.paket_status ?? '')));
/** Panitia boleh mencatat sanggah baru. */
const bisaCatatBaru = computed(() => paketAktif.value && masaBerjalan.value && can('masa_sanggah_catat'));

// ============================================================
// HELPERS
// ============================================================
/** Payload result dari respons dispatcher. */
function unwrap(res) {
  return res?.result?.result ?? res?.result;
}

/** Alasan diringkas satu baris. */
function ringkas(t) {
  const s = String(t ?? '').trim();
  return s.length > 70 ? `${s.slice(0, 70)}…` : s || '—';
}

/** Panggil aksi modul ini (option `masa_sanggah`). */
function call(action, payload = {}) {
  return module(props.moduleId, 'masa_sanggah', action, { ...payload, paket_tahap_id: props.paketTahapId });
}

// ============================================================
// HANDLERS
// ============================================================
/** Muat detail masa sanggah. */
async function load() {
  loadError.value = '';
  try {
    data.value = unwrap(await call('get'));
    if (props.autoOpenCatat && !opened.value) {
      opened.value = true;
      if (bisaCatatBaru.value) catat();
    }
  } catch (e) {
    loadError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Setelah perubahan: muat ulang dan kabari induk. */
async function onChanged() {
  await load();
  emit('changed');
}

/** Panitia: buka dialog catat baru. */
function catat() {
  Object.assign(staf, { visible: true, sanggahId: '' });
}

/** Panitia: buka dialog tinjau satu sanggah. */
function tinjau(row) {
  Object.assign(staf, { visible: true, sanggahId: row.sanggah_id });
}

/** Panitia: setelah sanggah dicatat, lanjut ke tinjauan agar dokumen bisa ditambahkan. */
async function onCreated(id) {
  await onChanged();
  Object.assign(staf, { visible: true, sanggahId: id });
}

// ============================================================
// LIFECYCLE
// ============================================================
onMounted(load);
watch(() => props.paketTahapId, () => {
  loading.value = true;
  void load();
});
</script>

<template>
  <div class="pl-page">
    <!-- ── Breadcrumb ── -->
    <nav class="pl-crumbs" aria-label="Breadcrumb">
      <span v-if="breadcrumbGroup">{{ breadcrumbGroup }}</span>
      <i v-if="breadcrumbGroup" class="pi pi-angle-right" aria-hidden="true"></i>
      <button type="button" class="pl-crumb-link" @click="emit('back')">{{ breadcrumbCurrent }}</button>
      <i class="pi pi-angle-right" aria-hidden="true"></i>
      <strong>Detail Masa Sanggah</strong>
    </nav>

    <!-- ── Hero ── -->
    <section v-if="paket" class="pl-d-card pl-d-hero">
      <div class="pl-d-hero-main">
        <span class="pl-d-hero-icon"><i class="pi pi-megaphone" aria-hidden="true"></i></span>
        <div class="min-w-0">
          <h1 class="pl-d-title">{{ paket.paket_judul }}</h1>
          <p v-if="paket.paket_kode" class="pl-d-kode">{{ paket.paket_kode }}</p>
          <p class="pl-d-sub">Masa Sanggah</p>
          <RefStatusTag :status="data.tahap_status" />
        </div>
      </div>
      <div class="pl-d-hero-side">
        <div class="pl-d-actions">
          <Button label="Kembali" icon="pi pi-arrow-left" severity="secondary" outlined size="small" @click="emit('back')" />
        </div>
      </div>
    </section>

    <section class="pl-d-card">
      <div class="aw">
        <div v-if="loading" class="pl-loading"><ProgressSpinner style="width: 1.75rem; height: 1.75rem" /></div>
        <Message v-else-if="loadError" severity="error" :closable="false">{{ loadError }}</Message>

        <!-- ── Panitia: seluruh sanggah ── -->
        <template v-else-if="data">
          <div class="pd-panel-head">
            <p class="pd-sub" style="margin: 0">
              Sanggah
              <span class="drc-status-tag" :class="masaBerjalan ? 'drc-status-tag--active' : 'drc-status-tag--inactive'">{{ masaBerjalan ? 'Masa sanggah berjalan' : 'Masa sanggah tidak berjalan' }}</span>
            </p>
            <Button v-if="bisaCatatBaru" label="Catat Sanggah" icon="pi pi-plus" size="small" @click="catat" />
          </div>
          <p class="pd-empty">
            {{ sanggah.length }} sanggah · diajukan {{ counts.diajukan ?? 0 }} · ditinjau {{ counts.diproses ?? 0 }} · diterima {{ counts.diterima ?? 0 }} · ditolak {{ counts.ditolak ?? 0 }}
          </p>
          <Message v-if="!masaBerjalan && can('masa_sanggah_catat')" severity="info" :closable="false">Sanggah baru hanya dapat dicatat selama masa sanggah berjalan (buka tahap Masa Sanggah di Detail Paket terlebih dahulu).</Message>

          <p v-if="!sanggah.length" class="pd-empty">Belum ada sanggah.</p>
          <div v-else class="pl-table-scroll">
            <table class="pd-table">
              <thead><tr><th>Penyedia</th><th>NIB</th><th>Alasan</th><th>Dokumen</th><th>Tanggal</th><th>Status</th><th></th></tr></thead>
              <tbody>
                <tr v-for="s in sanggah" :key="s.sanggah_id">
                  <td>{{ s.vendor_nama }}</td>
                  <td>{{ s.vendor_nib || '—' }}</td>
                  <td>{{ ringkas(s.sanggah_alasan) }}<div v-if="s.sanggah_tindak_lanjut" class="pd-empty">Keputusan: {{ ringkas(s.sanggah_tindak_lanjut) }}</div></td>
                  <td>{{ s.jumlah_dokumen }}</td>
                  <td>{{ formatDate(s.created_at, 'DMY') }}</td>
                  <td><span class="drc-status-tag" :class="`drc-status-tag--${STATUS_TONE[s.sanggah_status] || 'inactive'}`">{{ STATUS_LABEL[s.sanggah_status] || s.sanggah_status }}</span></td>
                  <td class="aw-row-actions"><Button v-if="can('masa_sanggah_detail')" label="Tinjau" icon="pi pi-search" size="small" outlined @click="tinjau(s)" /></td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>

        <!-- ── Dialog ── -->
        <SanggahDialog v-model:visible="staf.visible" :module-id="moduleId" :paket-tahap-id="paketTahapId" :sanggah-id="staf.sanggahId" :peserta="data?.peserta || []" @created="onCreated" @changed="onChanged" />
      </div>
    </section>
  </div>
</template>
