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
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import NegoDialog from './NegoDialog.vue';
import './negosiasi-dialog.css';
import RefStatusTag from './RefStatusTag.vue';
import { BA_LABEL, BA_TONE, STATUS_LABEL, STATUS_TONE } from './negoStatus.js';
import { paketAktif as isPaketAktif } from './negoListStatus.js';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** paket_tahap_id tahap klarifikasi_negosiasi yang dibuka. */
  paketTahapId: { type: String, required: true },
  /** Grup menu + label breadcrumb dari metadata fw_modules. */
  breadcrumbGroup: { type: String, default: '' },
  breadcrumbCurrent: { type: String, default: '' },
});
const emit = defineEmits(['back', 'changed']);

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + RBAC + toast + konfirmasi + formatter
const { module } = useApi();
const { can: canRbac } = useRbac(props.moduleId);
/** Klien API modul ini: semua aksi = option `negosiasi` (action_id negosiasi_{aksi}). */
const stageApi = {
  call: (action, payload = {}) => module(props.moduleId, 'negosiasi', action, { ...payload, paket_tahap_id: payload.paket_tahap_id ?? props.paketTahapId }),
};
/** Hak UI: nama aksi lama (nego_*) → action_id modul ini (negosiasi_*). */
const can = (name) => canRbac(String(name).replace(/^nego_/, 'negosiasi_'));
const toast = useToast();
const { confirm } = useSwal();
const { formatRupiah, formatUserFacingError } = useUtils();

// ============================================================
// STATE
// ============================================================
/** Hasil nego get (paket + peserta). */
const data = ref(null);
/** Spinner muat + galat muat. */
const loading = ref(true);
const loadError = ref('');
/** Sedang mengajukan BA (vendor_id yang diproses). */
const ajukanId = ref('');
/** Dialog negosiasi: terbuka + penyedia. */
const dlg = ref({ visible: false, vendorId: '', ronde: 0 });

// ============================================================
// COMPUTED
// ============================================================
/** Paket sudah diumumkan dan belum selesai/dibatalkan. */
const paketAktif = computed(() => isPaketAktif(data.value?.paket?.paket_status));
/** Status negosiasi paket untuk pil hero. */
const statusHero = computed(() => {
  if (!peserta.value.some((p) => p.negosiasi_id)) return 'belum';
  return peserta.value.filter((p) => p.negosiasi_id).every((p) => ['pending_ba', 'approved'].includes(p.status_ba)) ? 'selesai' : 'berlangsung';
});
/** Peserta urut peringkat. */
const peserta = computed(() => data.value?.peserta ?? []);

// ============================================================
// HELPERS
// ============================================================
/** Rupiah atau strip. */
function rp(v) {
  return v == null || v === '' ? '—' : formatRupiah(Number(v));
}

/** Payload result dari respons dispatcher. */
function unwrap(res) {
  return res?.result?.result ?? res?.result;
}

// ============================================================
// HANDLERS
// ============================================================
/** Muat peserta negosiasi. */
async function load() {
  loadError.value = '';
  try {
    data.value = unwrap(await stageApi.call('get', { paket_tahap_id: props.paketTahapId }));
  } catch (e) {
    loadError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Buka dialog negosiasi untuk satu penyedia (ronde terakhir). */
function buka(row) {
  dlg.value = { visible: true, vendorId: row.vendor_id, ronde: row.ronde_terakhir || 0 };
}

/** Ajukan berita acara setelah konfirmasi. */
async function ajukan(row) {
  const ok = await confirm('Ajukan berita acara?', `Data negosiasi ${row.vendor_nama} akan dikunci setelah diajukan.`, 'Ya, ajukan');
  if (!ok) return;
  ajukanId.value = row.vendor_id;
  try {
    const res = await stageApi.call('ba_ajukan', { paket_tahap_id: props.paketTahapId, vendor_id: row.vendor_id, ronde: row.ronde_terakhir });
    toast.success(res?.message || 'Berita acara diajukan');
    await load();
    emit('changed');
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    ajukanId.value = '';
  }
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
</script>

<template>
  <div class="pl-page">
    <!-- ── Breadcrumb ── -->
    <nav class="pl-crumbs" aria-label="Breadcrumb">
      <span v-if="breadcrumbGroup">{{ breadcrumbGroup }}</span>
      <i v-if="breadcrumbGroup" class="pi pi-angle-right" aria-hidden="true"></i>
      <button type="button" class="pl-crumb-link" @click="emit('back')">{{ breadcrumbCurrent }}</button>
      <i class="pi pi-angle-right" aria-hidden="true"></i>
      <strong>Detail Negosiasi</strong>
    </nav>

    <!-- ── Hero ── -->
    <section v-if="data?.paket" class="pl-d-card pl-d-hero">
      <div class="pl-d-hero-main">
        <span class="pl-d-hero-icon"><i class="pi pi-comments" aria-hidden="true"></i></span>
        <div class="min-w-0">
          <h1 class="pl-d-title">{{ data.paket.paket_judul }}</h1>
          <p v-if="data.paket.paket_kode" class="pl-d-kode">{{ data.paket.paket_kode }}</p>
          <p class="pl-d-sub">Klarifikasi &amp; Negosiasi</p>
          <RefStatusTag :status="statusHero" />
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

    <template v-else-if="data">
      <p class="pd-sub" style="margin-top: 0">Negosiasi dengan penyedia peringkat teratas</p>
      <Message v-if="!paketAktif" severity="info" :closable="false">Negosiasi dapat dicatat setelah paket diumumkan.</Message>
      <p v-if="!peserta.length" class="pd-empty">Belum ada penyedia yang dapat dinegosiasi. Penyedia muncul setelah hasil evaluasi tersedia.</p>
      <div v-else class="pl-table-scroll">
        <table class="pd-table">
          <thead><tr><th>Peringkat</th><th>Penyedia</th><th>Ronde</th><th>Penawaran</th><th>Harga setelah nego</th><th>Hemat</th><th>Status</th><th>Berita acara</th><th></th></tr></thead>
          <tbody>
            <tr v-for="p in peserta" :key="p.vendor_id">
              <td>{{ p.peringkat ?? '—' }}</td>
              <td>{{ p.vendor_nama }}</td>
              <td>{{ p.ronde_terakhir ? `${p.ronde_terakhir} dari ${p.jumlah_ronde}` : '—' }}</td>
              <td>{{ rp(p.penawaran) }}</td>
              <td>{{ rp(p.harga_akhir) }}</td>
              <td>{{ p.hemat ? `${p.hemat.persen}%` : '—' }}</td>
              <td><span class="drc-status-tag" :class="`drc-status-tag--${STATUS_TONE[p.status] || 'inactive'}`">{{ STATUS_LABEL[p.status] || p.status }}</span></td>
              <td><span class="drc-status-tag" :class="`drc-status-tag--${BA_TONE[p.status_ba] || 'inactive'}`">{{ p.status_ba === 'draft' && p.ada_ba ? 'Berkas terunggah' : BA_LABEL[p.status_ba] || p.status_ba }}</span></td>
              <td class="aw-row-actions">
                <Button v-if="can('nego_detail')" :label="p.negosiasi_id ? 'Detail' : 'Negosiasi'" icon="pi pi-pencil" size="small" outlined @click="buka(p)" />
                <Button v-if="p.ada_ba && ['draft', 'rejected'].includes(p.status_ba) && can('nego_ba_ajukan')" label="Ajukan BA" icon="pi pi-send" size="small" :loading="ajukanId === p.vendor_id" @click="ajukan(p)" />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>

    <NegoDialog v-model:visible="dlg.visible" :module-id="moduleId" :paket-tahap-id="paketTahapId" :vendor-id="dlg.vendorId" :ronde="dlg.ronde" @changed="onChanged" />
  </div>
    </section>
  </div>
</template>
