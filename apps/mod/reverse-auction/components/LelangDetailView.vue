<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import InputNumber from 'primevue/inputnumber';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import './reverse-auction-dialog.css';
import LelangConfigDialog from './LelangConfigDialog.vue';
import RefStatusTag from './RefStatusTag.vue';
import { FORMAT_LABEL, KODE, VISIBILITAS_LABEL, formatSisa } from './lelangStatus.js';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** paket_tahap_id tahap reverse auction yang dibuka. */
  paketTahapId: { type: String, required: true },
  /** Grup menu + label breadcrumb dari metadata fw_modules. */
  breadcrumbGroup: { type: String, default: '' },
  breadcrumbCurrent: { type: String, default: '' },
  /** Buka dialog konfigurasi (panitia) otomatis setelah data termuat. */
  autoOpen: { type: Boolean, default: false },
});
const emit = defineEmits(['back', 'changed']);

/** Jeda polling leaderboard (ms) selama lelang berjalan. */
const POLL_MS = 4000;

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + RBAC modul ini + toast + konfirmasi + formatter
const { module } = useApi();
const { can } = useRbac(props.moduleId);
const toast = useToast();
const { confirm } = useSwal();
const { formatDate, formatRupiah, formatUserFacingError } = useUtils();

// ============================================================
// STATE
// ============================================================
/** Hasil lelang.get (konfigurasi + leaderboard + izin). */
const data = ref(null);
/** Spinner muat awal + galat muat. */
const loading = ref(true);
const loadError = ref('');
/** Sedang menjalankan aksi (konfigurasi/buka/tutup/bid). */
const saving = ref(false);
/** Dialog konfigurasi + galat di dalam dialog. */
const dlgConfig = ref(false);
const dlgError = ref('');
/** Nilai bid yang diketik penyedia. */
const bid = ref(null);
/** Selisih jam server terhadap jam peramban (ms) dan detik berjalan untuk hitung mundur. */
const offsetMs = ref(0);
const tick = ref(Date.now());
/** Pengatur waktu polling dan hitung mundur. */
let pollTimer = null;
let tickTimer = null;
/** Dialog otomatis sudah dibuka sekali (hindari muncul lagi saat muat ulang). */
const opened = ref(false);

// ============================================================
// COMPUTED
// ============================================================
/** Ringkas paket (judul, kode, status). */
const paket = computed(() => data.value?.paket ?? null);
/** Pemanggil penyedia (own-data). */
const isPenyedia = computed(() => data.value?.peran === 'penyedia');
/** Konfigurasi lelang (null = belum dikonfigurasi). */
const lelang = computed(() => data.value?.lelang ?? null);
/** Leaderboard sesuai visibilitas. */
const view = computed(() => data.value?.view ?? null);
/** Baris leaderboard. */
const bids = computed(() => view.value?.bids ?? []);
/** Lelang sedang berjalan. */
const berjalan = computed(() => lelang.value?.lelang_status === 'ongoing');
/** Sisa waktu hitung mundur (ms) menurut jam server. */
const sisaMs = computed(() => (lelang.value?.lelang_selesai_aktual ? new Date(lelang.value.lelang_selesai_aktual).getTime() - (tick.value + offsetMs.value) : null));
/** Bid yang diketik valid: angka lebih rendah dari batas bid. */
const bidValid = computed(() => bid.value != null && (data.value?.batas_bid == null || Number(bid.value) < Number(data.value.batas_bid)));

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

/** Panggil aksi modul ini (option = lelang). */
function call(action, payload = {}) {
  return module(props.moduleId, KODE, action, { ...payload, paket_tahap_id: props.paketTahapId });
}

/** Nama peserta pada baris leaderboard (panitia: nama; penyedia: milik sendiri / anonim). */
function namaBid(b) {
  if (!isPenyedia.value) return b.vendor_nama || '—';
  return b.milik_saya ? 'Anda' : b.vendor_id ? 'Peserta' : 'Peserta (anonim)';
}

// ============================================================
// HANDLERS
// ============================================================
/** Muat detail; `diam` = polling tanpa spinner dan tanpa menimpa galat. */
async function load(diam = false) {
  if (!diam) loadError.value = '';
  try {
    const d = unwrap(await call('get'));
    data.value = d;
    if (d?.server_now) offsetMs.value = new Date(d.server_now).getTime() - Date.now();
    if (!diam && props.autoOpen && !opened.value) {
      opened.value = true;
      if (!isPenyedia.value && d?.bisa_konfigurasi && can(`${KODE}_konfigurasi`)) bukaConfig();
    }
  } catch (e) {
    if (!diam) loadError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Setelah perubahan: muat ulang dan kabari induk. */
async function onChanged() {
  await load();
  emit('changed');
}

/** Panitia: buka dialog konfigurasi. */
function bukaConfig() {
  dlgError.value = '';
  dlgConfig.value = true;
}

/** Panitia: simpan konfigurasi. */
async function simpanConfig(values) {
  saving.value = true;
  dlgError.value = '';
  try {
    const res = await call('konfigurasi', values);
    toast.success(res?.message || 'Konfigurasi disimpan');
    dlgConfig.value = false;
    await onChanged();
  } catch (e) {
    dlgError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Panitia: buka atau tutup lelang setelah konfirmasi. */
async function ubahStatus(aksi) {
  const buka = aksi === 'buka';
  const ok = await confirm(buka ? 'Buka lelang?' : 'Tutup lelang?', buka ? 'Penyedia dapat mulai mengirim bid.' : 'Bid tidak dapat dikirim lagi setelah lelang ditutup.', buka ? 'Ya, buka' : 'Ya, tutup');
  if (!ok) return;
  saving.value = true;
  try {
    const res = await call(aksi);
    toast.success(res?.message || 'Berhasil');
    await onChanged();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Penyedia: kirim bid. */
async function kirimBid() {
  if (!bidValid.value) return;
  saving.value = true;
  try {
    const res = await call('bid_submit', { lelang_bid_harga: bid.value });
    toast.success(res?.message || 'Bid tercatat');
    bid.value = null;
    await onChanged();
  } catch (e) {
    toast.error(formatUserFacingError(e));
    await load(true);
  } finally {
    saving.value = false;
  }
}

/** Atur ulang polling: hanya berjalan saat lelang `ongoing` dan tab terlihat. */
function aturPolling() {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = berjalan.value ? setInterval(() => { if (!document.hidden) void load(true); }, POLL_MS) : null;
}

// ============================================================
// LIFECYCLE
// ============================================================
onMounted(async () => {
  await load();
  tickTimer = setInterval(() => { tick.value = Date.now(); }, 1000);
});
onBeforeUnmount(() => {
  if (pollTimer) clearInterval(pollTimer);
  if (tickTimer) clearInterval(tickTimer);
});
watch(berjalan, aturPolling);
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
      <strong>Detail Lelang</strong>
    </nav>

    <!-- ── Hero ── -->
    <section v-if="paket" class="pl-d-card pl-d-hero">
      <div class="pl-d-hero-main">
        <span class="pl-d-hero-icon"><i class="pi pi-hammer" aria-hidden="true"></i></span>
        <div class="min-w-0">
          <h1 class="pl-d-title">{{ paket.paket_judul }}</h1>
          <p v-if="paket.paket_kode" class="pl-d-kode">{{ paket.paket_kode }}</p>
          <p class="pl-d-sub">Reverse Auction{{ lelang ? ` • ${FORMAT_LABEL[lelang.lelang_format] || lelang.lelang_format}` : '' }}</p>
          <RefStatusTag :status="lelang?.lelang_status ?? null" />
        </div>
      </div>
      <div class="pl-d-hero-side">
        <div class="pl-d-actions">
          <Button label="Kembali" icon="pi pi-arrow-left" severity="secondary" outlined size="small" @click="emit('back')" />
          <template v-if="!isPenyedia">
            <Button v-if="data?.bisa_konfigurasi && can(`${KODE}_konfigurasi`)" :label="lelang ? 'Ubah Konfigurasi' : 'Atur Lelang'" icon="pi pi-cog" outlined size="small" @click="bukaConfig" />
            <Button v-if="data?.bisa_buka && can(`${KODE}_buka`)" label="Buka Lelang" icon="pi pi-play" size="small" :loading="saving" @click="ubahStatus('buka')" />
            <Button v-if="data?.bisa_tutup && can(`${KODE}_tutup`)" label="Tutup Lelang" icon="pi pi-stop-circle" severity="danger" size="small" :loading="saving" @click="ubahStatus('tutup')" />
          </template>
        </div>
      </div>
    </section>

    <section class="pl-d-card">
      <div class="aw">
        <div v-if="loading" class="pl-loading"><ProgressSpinner style="width: 1.75rem; height: 1.75rem" /></div>
        <Message v-else-if="loadError" severity="error" :closable="false">{{ loadError }}</Message>

        <template v-else-if="data">
          <Message v-if="!lelang" severity="info" :closable="false">{{ isPenyedia ? 'Lelang belum dikonfigurasi panitia.' : 'Lelang belum dikonfigurasi. Klik "Atur Lelang" untuk menetapkan harga pembuka, penurunan minimal, dan jadwal.' }}</Message>

          <template v-else>
            <!-- ── Ringkasan konfigurasi + hitung mundur ── -->
            <dl class="pl-d-dl">
              <dt>Harga pembuka</dt><dd>{{ rp(lelang.lelang_harga_pembuka) }}</dd>
              <dt v-if="!isPenyedia">Harga reserve</dt><dd v-if="!isPenyedia">{{ rp(lelang.lelang_harga_reserve) }}</dd>
              <dt>Penurunan minimal</dt><dd>{{ lelang.lelang_penurunan_tipe === 'persentase' ? `${Number(lelang.lelang_penurunan_minimal)}%` : rp(lelang.lelang_penurunan_minimal) }}</dd>
              <dt>Jadwal</dt><dd>{{ tglJam(lelang.lelang_mulai) }} – {{ tglJam(lelang.lelang_selesai_aktual) }}</dd>
              <dt>Anti-sniping</dt><dd>{{ Number(lelang.lelang_perpanjangan_menit) > 0 ? `Perpanjang ${lelang.lelang_perpanjangan_menit} menit bila ada bid di menit terakhir` : 'Tidak ada perpanjangan' }}</dd>
              <dt>Visibilitas penyedia</dt><dd>{{ VISIBILITAS_LABEL[lelang.lelang_mode_visibilitas] || lelang.lelang_mode_visibilitas }}</dd>
              <dt v-if="berjalan && sisaMs != null">Sisa waktu</dt><dd v-if="berjalan && sisaMs != null"><strong>{{ formatSisa(sisaMs) }}</strong></dd>
            </dl>

            <!-- ── Penyedia: kirim bid ── -->
            <section v-if="isPenyedia" class="pl-d-card">
              <h2 class="pl-d-card-title"><i class="pi pi-hammer" aria-hidden="true"></i>Bid Saya</h2>
              <p v-if="view?.bid_saya != null" class="pd-empty">Bid terendah Anda: <strong>{{ rp(view.bid_saya) }}</strong> • Peringkat {{ view.rank_saya ?? '—' }}</p>
              <Message v-if="data.eligible === false" severity="warn" :closable="false">Hanya penyedia yang lolos evaluasi yang dapat mengikuti lelang ini.</Message>
              <Message v-else-if="!berjalan" severity="info" :closable="false">{{ lelang.lelang_status === 'closed' ? 'Lelang sudah selesai.' : 'Lelang belum dibuka.' }}</Message>
              <div v-else-if="data.bisa_bid && can(`${KODE}_bid_submit`)" class="aw-reply aw-compose">
                <div class="flex-1">
                  <label for="ra-bid" class="pd-sub" style="display: block; margin-top: 0">Harga bid (Rp){{ data.batas_bid != null ? ` — harus kurang dari ${rp(data.batas_bid)}` : ' — harus lebih rendah dari penawaran terendah saat ini dikurangi penurunan minimal' }}</label>
                  <InputNumber v-model="bid" input-id="ra-bid" :min="0" locale="id-ID" size="small" class="w-full" @keydown.enter="kirimBid" />
                </div>
                <Button label="Kirim Bid" icon="pi pi-send" size="small" :loading="saving" :disabled="!bidValid" @click="kirimBid" />
              </div>
            </section>

            <!-- ── Leaderboard ── -->
            <div class="pd-panel-head">
              <p class="pd-sub" style="margin: 0">Leaderboard{{ view?.harga_terendah != null ? ` • terendah ${rp(view.harga_terendah)}` : '' }}</p>
              <span v-if="berjalan" class="pd-empty"><i class="pi pi-sync" aria-hidden="true"></i> diperbarui otomatis</span>
            </div>
            <p v-if="!bids.length" class="pd-empty">Belum ada bid.</p>
            <div v-else class="pl-table-scroll">
              <table class="pd-table">
                <thead><tr><th>Peringkat</th><th>Peserta</th><th>Harga</th><th v-if="!isPenyedia">Waktu</th></tr></thead>
                <tbody>
                  <tr v-for="(b, i) in bids" :key="i">
                    <td>{{ b.lelang_bid_rank ?? i + 1 }}</td>
                    <td>{{ namaBid(b) }}</td>
                    <td>{{ b.lelang_bid_harga != null ? rp(b.lelang_bid_harga) : '—' }}</td>
                    <td v-if="!isPenyedia">{{ tglJam(b.lelang_bid_waktu) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </template>
        </template>

        <!-- ── Dialog ── -->
        <LelangConfigDialog v-model:visible="dlgConfig" :value="lelang" :saving="saving" :error="dlgError" @save="simpanConfig" />
      </div>
    </section>
  </div>
</template>
