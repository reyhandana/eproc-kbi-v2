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
import { useModulesStore } from '@/stores/modules';
import './pemasukan-penawaran-dialog.css';
import RefStatusTag from './RefStatusTag.vue';
import SphWizard from './SphWizard.vue';
import { RONDE_LABEL, pemeriksaanLabel, pemeriksaanTone } from './sphStatus.js';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** paket_tahap_id tahap Bidding yang dibuka. */
  paketTahapId: { type: String, required: true },
  /** Grup menu + label breadcrumb dari metadata fw_modules. */
  breadcrumbGroup: { type: String, default: '' },
  breadcrumbCurrent: { type: String, default: '' },
});
const emit = defineEmits(['back', 'changed']);

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + RBAC modul ini + toast + konfirmasi + formatter
const { module } = useApi();
const { can } = useRbac(props.moduleId);
const toast = useToast();
const { confirm } = useSwal();
const { formatDate, formatRupiah, formatUserFacingError } = useUtils();
/** Buka tab pemeriksaan di stage-bidding-edit. */
const modulesStore = useModulesStore();

// ============================================================
// STATE
// ============================================================
/** Hasil penawaran.get (panitia). */
const data = ref(null);
/** Spinner muat + galat muat. */
const loading = ref(true);
const loadError = ref('');
/** Tab: peserta | ronde. */
const tab = ref('peserta');
/** Sedang membuka penawaran (unseal). */
const opening = ref(false);
/** Wizard pemeriksaan lokal: terbuka + penyedia terpilih. */
const wizard = ref({ visible: false, vendorId: '' });

// ============================================================
// COMPUTED
// ============================================================
/** Ringkas paket (judul, kode, status). */
const paket = computed(() => data.value?.paket ?? null);
/** Peserta + ronde. */
const peserta = computed(() => data.value?.peserta ?? []);
const ronde = computed(() => data.value?.ronde ?? []);
/** Jumlah lengkap dan masuk. */
const lengkap = computed(() => peserta.value.filter((p) => p.status === 'lengkap').length);
const masuk = computed(() => peserta.value.filter((p) => p.sudah_kirim).length);
/** Status tahap Bidding untuk pil hero. */
const statusSph = computed(() => {
  if (masuk.value <= 0) return 'belum';
  return lengkap.value >= masuk.value ? 'selesai' : 'diperiksa';
});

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

/** Panggil aksi modul ini (option `penawaran`). */
function call(action, payload = {}) {
  return module(props.moduleId, 'penawaran', action, { ...payload, paket_tahap_id: props.paketTahapId });
}

// ============================================================
// HANDLERS
// ============================================================
/** Muat detail tahap. */
async function load() {
  loadError.value = '';
  try {
    data.value = unwrap(await call('get'));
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

/** Buka (unseal) penawaran setelah konfirmasi. */
async function bukaPenawaran() {
  const ok = await confirm('Buka penawaran?', 'Harga dan dokumen semua penyedia akan terlihat panitia. Tindakan ini tidak dapat dibatalkan.', 'Ya, buka');
  if (!ok) return;
  opening.value = true;
  try {
    const res = await call('submission_buka');
    toast.success(res?.message || 'Penawaran dibuka');
    await onChanged();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    opening.value = false;
  }
}

/** Buka tab pemeriksaan (stage-bidding-edit); fallback dialog lokal bila gagal. */
function periksa(row) {
  const vendorId = String(row?.vendor_id ?? '').trim();
  if (!vendorId) return;
  try {
    void modulesStore.openModule(
      { module_id: 'stage-bidding-edit', name: 'Pemeriksaan Bidding', icon: 'pi pi-search' },
      false,
      { paket_tahap_id: props.paketTahapId, vendor_id: vendorId },
      true,
    );
  } catch {
    wizard.value = { visible: true, vendorId };
  }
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
      <strong>Detail Bidding</strong>
    </nav>

    <!-- ── Hero ── -->
    <section v-if="paket" class="pl-d-card pl-d-hero">
      <div class="pl-d-hero-main">
        <span class="pl-d-hero-icon"><i class="pi pi-inbox" aria-hidden="true"></i></span>
        <div class="min-w-0">
          <h1 class="pl-d-title">{{ paket.paket_judul }}</h1>
          <p v-if="paket.paket_kode" class="pl-d-kode">{{ paket.paket_kode }}</p>
          <p class="pl-d-sub">Bidding<template v-if="paket.paket_hps"> • HPS {{ rp(paket.paket_hps) }}</template></p>
          <RefStatusTag :status="statusSph" />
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

        <!-- ── Peserta & ronde ── -->
        <template v-else-if="data">
          <div class="aw-tabs" role="tablist" aria-label="Bidding">
            <button type="button" role="tab" class="aw-tab" :class="{ 'aw-tab--active': tab === 'peserta' }" :aria-selected="tab === 'peserta'" @click="tab = 'peserta'"><i class="pi pi-users" aria-hidden="true"></i>Peserta &amp; Pemeriksaan</button>
            <button type="button" role="tab" class="aw-tab" :class="{ 'aw-tab--active': tab === 'ronde' }" :aria-selected="tab === 'ronde'" @click="tab = 'ronde'"><i class="pi pi-history" aria-hidden="true"></i>Ronde</button>
          </div>

          <div v-show="tab === 'peserta'">
            <div class="pd-panel-head">
              <p class="pd-sub" style="margin: 0">{{ masuk }} penyedia mengirim penawaran · {{ lengkap }} dinyatakan lengkap</p>
              <Button v-if="data.bisa_dibuka && can('penawaran_submission_buka')" label="Buka Penawaran" icon="pi pi-lock-open" size="small" :loading="opening" @click="bukaPenawaran" />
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
                    <td class="aw-row-actions"><Button v-if="p.sudah_kirim && can('penawaran_periksa_get')" icon="pi pi-search" text rounded size="small" aria-label="Periksa penawaran" @click="periksa(p)" /></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div v-show="tab === 'ronde'">
            <p class="pd-sub" style="margin-top: 0">Ronde penawaran paket ini</p>
            <p v-if="!ronde.length" class="pd-empty">Belum ada ronde. Atur ronde di kertas kerja pengadaan.</p>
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
    </section>
  </div>
</template>
