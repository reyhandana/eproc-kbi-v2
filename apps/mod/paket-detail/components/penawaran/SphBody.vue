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
import SphWizard from './SphWizard.vue';
import { RONDE_LABEL, pemeriksaanLabel, pemeriksaanTone } from './sphStatus.js';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher (penawaran-harga atau paket-detail). */
  moduleId: { type: String, required: true },
  /** paket_tahap_id tahap penawaran_harga. */
  paketTahapId: { type: String, required: true },
});
const emit = defineEmits(['changed']);

// ============================================================
// COMPOSABLES & PEMETAAN ENDPOINT
// ============================================================
// Dispatcher API + RBAC + toast + konfirmasi + formatter
const { module } = useApi();
const { can } = useRbac(props.moduleId);
const toast = useToast();
const { confirm } = useSwal();
const { formatDate, formatRupiah, formatUserFacingError } = useUtils();

/** Pemetaan aksi → [option, action, hak RBAC] menurut modul pemanggil. */
const EP = props.moduleId === 'paket-detail'
  ? { get: ['penawaran', 'get', 'penawaran_get'], buka: ['penawaran', 'submission_buka', 'penawaran_submission_buka'] }
  : { get: ['tahap', 'get', 'tahap_get'], buka: ['submission', 'buka', 'submission_buka'] };

// ============================================================
// STATE
// ============================================================
/** Tab dalam aktif: peserta | ronde. */
const tab = ref('peserta');
/** Hasil tahap get. */
const data = ref(null);
/** Spinner muat + galat muat. */
const loading = ref(true);
const loadError = ref('');
/** Sedang membuka penawaran. */
const opening = ref(false);
/** Wizard pemeriksaan: terbuka + penyedia terpilih. */
const wizard = ref({ visible: false, vendorId: '' });

// ============================================================
// COMPUTED
// ============================================================
/** Peserta terurut dari server. */
const peserta = computed(() => data.value?.peserta ?? []);
/** Ronde paket. */
const ronde = computed(() => data.value?.ronde ?? []);
/** Jumlah yang sudah lengkap. */
const lengkap = computed(() => peserta.value.filter((p) => p.status === 'lengkap').length);
/** Jumlah yang sudah mengirim penawaran. */
const masuk = computed(() => peserta.value.filter((p) => p.sudah_kirim).length);

// ============================================================
// HELPERS
// ============================================================
/** Tanggal+jam atau strip. */
function tglJam(v) {
  return v ? formatDate(v, 'HARI_DMY_JAM') : '—';
}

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
/** Muat detail tahap. */
async function load() {
  loadError.value = '';
  try {
    data.value = unwrap(await module(props.moduleId, EP.get[0], EP.get[1], { paket_tahap_id: props.paketTahapId }));
  } catch (e) {
    loadError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Buka (unseal) penawaran setelah konfirmasi. */
async function bukaPenawaran() {
  const ok = await confirm('Buka penawaran?', 'Harga dan dokumen semua penyedia akan terlihat panitia. Tindakan ini tidak dapat dibatalkan.', 'Ya, buka');
  if (!ok) return;
  opening.value = true;
  try {
    const res = await module(props.moduleId, EP.buka[0], EP.buka[1], { paket_tahap_id: props.paketTahapId });
    toast.success(res?.message || 'Penawaran dibuka');
    await load();
    emit('changed');
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    opening.value = false;
  }
}

/** Buka wizard pemeriksaan untuk satu penyedia. */
function periksa(row) {
  wizard.value = { visible: true, vendorId: row.vendor_id };
}

/** Setelah perubahan di wizard: muat ulang dan kabari induk. */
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
      <div class="aw-tabs" role="tablist" aria-label="Pemasukan SPH">
        <button type="button" role="tab" class="aw-tab" :class="{ 'aw-tab--active': tab === 'peserta' }" :aria-selected="tab === 'peserta'" @click="tab = 'peserta'"><i class="pi pi-users" aria-hidden="true"></i>Peserta &amp; Pemeriksaan</button>
        <button type="button" role="tab" class="aw-tab" :class="{ 'aw-tab--active': tab === 'ronde' }" :aria-selected="tab === 'ronde'" @click="tab = 'ronde'"><i class="pi pi-history" aria-hidden="true"></i>Ronde</button>
      </div>

      <!-- ── Peserta & pemeriksaan ── -->
      <div v-show="tab === 'peserta'">
        <div class="pd-panel-head">
          <p class="pd-sub" style="margin: 0">{{ masuk }} penyedia mengirim penawaran · {{ lengkap }} dinyatakan lengkap</p>
          <Button v-if="data.bisa_dibuka && can(EP.buka[2])" label="Buka Penawaran" icon="pi pi-lock-open" size="small" :loading="opening" @click="bukaPenawaran" />
        </div>
        <Message v-if="data.bisa_dibuka" severity="info" :closable="false">Ronde sudah ditutup. Buka penawaran agar panitia dapat memeriksa harga dan dokumen.</Message>
        <p v-if="!peserta.length" class="pd-empty">Belum ada penyedia yang diundang atau mengirim penawaran.</p>
        <div v-else class="pl-table-scroll">
          <table class="pd-table">
            <thead><tr><th>Penyedia</th><th>NIB</th><th>Dikirim</th><th>Harga</th><th>% HPS</th><th>TKDN</th><th>Dokumen</th><th>Status</th><th></th></tr></thead>
            <tbody>
              <tr v-for="p in peserta" :key="p.vendor_id">
                <td>{{ p.vendor_nama }}<div class="pd-empty">{{ p.alasan || '' }}</div></td>
                <td>{{ p.vendor_nib || '—' }}</td>
                <td>{{ p.sudah_kirim ? tglJam(p.dikirim_pada) : '—' }}</td>
                <td>{{ !p.sudah_kirim ? '—' : p.terbuka ? rp(p.harga) : 'Tertutup' }}</td>
                <td>{{ p.terbuka && p.persen_hps != null ? `${p.persen_hps}%` : '—' }}</td>
                <td>{{ p.terbuka && p.tkdn != null ? `${p.tkdn}%` : '—' }}</td>
                <td>{{ p.sudah_kirim ? `${p.dokumen_ok}/${p.dokumen_total}` : '—' }}</td>
                <td><span class="drc-status-tag" :class="`drc-status-tag--${pemeriksaanTone(p)}`">{{ pemeriksaanLabel(p) }}</span></td>
                <td class="aw-row-actions"><Button v-if="p.sudah_kirim" icon="pi pi-search" text rounded size="small" aria-label="Periksa penawaran" @click="periksa(p)" /></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- ── Ronde ── -->
      <div v-show="tab === 'ronde'">
        <p class="pd-sub" style="margin-top: 0">Ronde penawaran paket ini</p>
        <p v-if="!ronde.length" class="pd-empty">Belum ada ronde. Atur ronde di e-Bidding.</p>
        <table v-else class="pd-table">
          <thead><tr><th>Ronde</th><th>Status</th><th>Mulai</th><th>Selesai</th><th>Penawaran</th><th>Tersegel</th></tr></thead>
          <tbody>
            <tr v-for="r in ronde" :key="r.bidding_ronde_id"><td>{{ r.label }}</td><td>{{ RONDE_LABEL[r.status] || r.status }}</td><td>{{ tglJam(r.mulai) }}</td><td>{{ tglJam(r.selesai) }}</td><td>{{ r.jumlah_penawaran }}</td><td>{{ r.jumlah_tersegel }}</td></tr>
          </tbody>
        </table>
      </div>
    </template>

    <SphWizard v-model:visible="wizard.visible" :module-id="moduleId" :paket-tahap-id="paketTahapId" :vendor-id="wizard.vendorId" @changed="onChanged" />
  </div>
</template>
