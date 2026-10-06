<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useUtils } from '@/composables/useUtils';
import SanggahDialog from './SanggahDialog.vue';
import { STATUS_LABEL, STATUS_TONE } from './sanggahStatus.js';
import './sph-dialog.css';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** paket_tahap_id tahap masa_sanggah. */
  paketTahapId: { type: String, required: true },
  /** Paket sudah diumumkan dan belum selesai/dibatalkan. */
  paketAktif: { type: Boolean, default: true },
});
const emit = defineEmits(['changed']);

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + RBAC + formatter
const { module } = useApi();
const { can } = useRbac(props.moduleId);
const { formatDate, formatUserFacingError } = useUtils();

// ============================================================
// STATE
// ============================================================
/** Hasil sanggah get. */
const data = ref(null);
/** Spinner muat + galat muat. */
const loading = ref(true);
const loadError = ref('');
/** Dialog: terbuka + sanggah yang ditinjau ('' = catat baru). */
const dlg = ref({ visible: false, sanggahId: '' });

// ============================================================
// COMPUTED
// ============================================================
/** Daftar sanggah. */
const sanggah = computed(() => data.value?.sanggah ?? []);
/** Hitungan per status. */
const counts = computed(() => data.value?.status_counts ?? {});
/** Masa sanggah sedang berjalan (pencatatan baru diizinkan). */
const masaBerjalan = computed(() => data.value?.tahap_status === 'ongoing');
/** Boleh mencatat sanggah baru. */
const bisaCatat = computed(() => props.paketAktif && masaBerjalan.value && can('sanggah_catat'));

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

// ============================================================
// HANDLERS
// ============================================================
/** Muat daftar sanggah. */
async function load() {
  loadError.value = '';
  try {
    data.value = unwrap(await module(props.moduleId, 'sanggah', 'get', { paket_tahap_id: props.paketTahapId }));
  } catch (e) {
    loadError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Buka dialog catat baru. */
function catat() {
  dlg.value = { visible: true, sanggahId: '' };
}

/** Buka dialog tinjau satu sanggah. */
function tinjau(row) {
  dlg.value = { visible: true, sanggahId: row.sanggah_id };
}

/** Setelah sanggah baru dicatat: muat ulang lalu lanjut ke tinjauan agar dokumen bisa ditambahkan. */
async function onCreated(id) {
  await load();
  emit('changed');
  dlg.value = { visible: true, sanggahId: id };
}

/** Setelah perubahan di dialog: muat ulang dan kabari induk. */
async function onChanged() {
  await load();
  emit('changed');
}

// ============================================================
// LIFECYCLE
// ============================================================
onMounted(load);
watch(() => props.paketTahapId, () => {
  loading.value = true;
  void load();
});
defineExpose({ reload: load });
</script>

<template>
  <div class="aw">
    <div v-if="loading" class="pl-loading"><ProgressSpinner style="width: 1.75rem; height: 1.75rem" /></div>
    <Message v-else-if="loadError" severity="error" :closable="false">{{ loadError }}</Message>

    <template v-else-if="data">
      <div class="pd-panel-head">
        <p class="pd-sub" style="margin: 0">
          Sanggah
          <span class="drc-status-tag" :class="masaBerjalan ? 'drc-status-tag--active' : 'drc-status-tag--inactive'">{{ masaBerjalan ? 'Masa sanggah berjalan' : 'Masa sanggah tidak berjalan' }}</span>
        </p>
        <Button v-if="bisaCatat" label="Catat Sanggah" icon="pi pi-plus" size="small" @click="catat" />
      </div>
      <p class="pd-empty">
        {{ sanggah.length }} sanggah · diajukan {{ counts.diajukan ?? 0 }} · ditinjau {{ counts.diproses ?? 0 }} · diterima {{ counts.diterima ?? 0 }} · ditolak {{ counts.ditolak ?? 0 }}
      </p>
      <Message v-if="!masaBerjalan && can('sanggah_catat')" severity="info" :closable="false">Sanggah baru hanya dapat dicatat selama masa sanggah berjalan (buka tahap Masa Sanggah terlebih dahulu).</Message>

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
              <td class="aw-row-actions"><Button v-if="can('sanggah_detail')" label="Tinjau" icon="pi pi-search" size="small" outlined @click="tinjau(s)" /></td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>

    <SanggahDialog v-model:visible="dlg.visible" :module-id="moduleId" :paket-tahap-id="paketTahapId" :sanggah-id="dlg.sanggahId" :peserta="data?.peserta || []" @created="onCreated" @changed="onChanged" />
  </div>
</template>
