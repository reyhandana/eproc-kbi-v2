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
import { BA_LABEL, BA_TONE, STATUS_LABEL, STATUS_TONE } from './negoStatus.js';
import './sph-dialog.css';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** paket_tahap_id tahap klarifikasi_negosiasi. */
  paketTahapId: { type: String, required: true },
  /** Paket sudah diumumkan dan belum selesai/dibatalkan. */
  paketAktif: { type: Boolean, default: true },
});
const emit = defineEmits(['changed']);

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + RBAC + toast + konfirmasi + formatter
const { module } = useApi();
const { can } = useRbac(props.moduleId);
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
    data.value = unwrap(await module(props.moduleId, 'nego', 'get', { paket_tahap_id: props.paketTahapId }));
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
    const res = await module(props.moduleId, 'nego', 'ba_ajukan', { paket_tahap_id: props.paketTahapId, vendor_id: row.vendor_id, ronde: row.ronde_terakhir });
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
defineExpose({ reload: load });
</script>

<template>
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
</template>
