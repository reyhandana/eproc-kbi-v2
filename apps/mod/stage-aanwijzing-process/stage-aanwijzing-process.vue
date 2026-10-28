<script setup>
/**
 * Ruang kerja E-Aanwijzing: bahan, peserta, forum (poll saat berlangsung).
 */
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import ProgressSpinner from 'primevue/progressspinner';
import Tag from 'primevue/tag';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useStageAanwijzingBa } from '@/composables/useStageAanwijzingBa';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useFwRealtime } from '@/composables/useFwRealtime';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import { METODE_LABEL } from '../_shared/eprocAanwijzingStageConfig.js';
import BahanPanel from './components/BahanPanel.vue';
import ForumPanel from './components/ForumPanel.vue';
import PesertaPanel from './components/PesertaPanel.vue';
import './stage-aanwijzing-process.css';

const props = defineProps({
  /** Payload tab: paket_id, paket_tahap_id. */
  payload: { type: Object, default: null },
});

const MODULE_ID = 'stage-aanwijzing-process';
/** Interval poll cadangan saat realtime tidak tersambung (ms). */
const POLL_MS = 8000;
/** Interval poll cadangan saat realtime tersambung (ms). */
const POLL_REALTIME_MS = 30000;
/** Interval heartbeat kehadiran online (ms). */
const PING_MS = 20000;

const { module } = useApi();
const { can, canModule } = useRbac(MODULE_ID);
// Buka penyusunan berita acara (modul stage-aanwijzing-ba) sebagai dialog
const { openStageAanwijzingBa } = useStageAanwijzingBa(MODULE_ID);
const toast = useToast();
const swal = useSwal();
const { formatDate, formatUserFacingError } = useUtils();
const modulesStore = useModulesStore();
// Realtime: event ruang (chat/sesi/presence) + status koneksi
const { on: onRealtime, connected: rtConnected } = useFwRealtime();

/** Hasil proses_get. */
const data = ref(null);
const loading = ref(false);
const busy = ref(false);
const pageError = ref('');
/** Timer poll. */
let pollTimer = null;
/** Timer heartbeat kehadiran. */
let pingTimer = null;
/** Timer debounce muat ulang dari event realtime. */
let reloadTimer = null;
/** Unsubscribe handler realtime ruang. */
let offRealtime = null;
/** Timer detik untuk durasi sesi berjalan. */
let tickTimer = null;
/** Waktu sekarang (ms) yang diperbarui tiap detik saat sesi dibuka. */
const nowMs = ref(Date.now());

/** Gabungkan payload tab/prop. */
function resolvePayload() {
  const fromProps = props.payload && typeof props.payload === 'object' ? { ...props.payload } : {};
  const tab = modulesStore.tabs.find((t) => t.id === modulesStore.activeTab);
  const fromTab =
    tab?.module_id === MODULE_ID && tab.payload && typeof tab.payload === 'object' ? { ...tab.payload } : {};
  return Object.assign({}, fromTab, fromProps);
}

const paketId = computed(() => String(resolvePayload().paket_id ?? '').trim() || null);
const paket = computed(() => data.value?.paket ?? null);
const tahap = computed(() => data.value?.tahap ?? null);
const aw = computed(() => data.value?.aanwijzing ?? null);
const bahan = computed(() => data.value?.bahan ?? []);
const hadir = computed(() => data.value?.hadir ?? []);
const forum = computed(() => data.value?.forum ?? []);
/** Peserta yang sedang membuka ruang ini (dari server). */
const online = computed(() => data.value?.online ?? []);
const metodeLabel = computed(() => (aw.value?.metode ? METODE_LABEL[aw.value.metode] || aw.value.metode : '—'));
/** E-Aanwijzing (metode hybrid) memakai ruang chat + sesi; offline/online hanya berita acara. */
const eAanwijzing = computed(() => aw.value?.metode === 'hybrid');
/** Ringkasan berita acara (khusus staf). */
const beritaAcara = computed(() => data.value?.berita_acara ?? { ada: false });
/** Status sesi: belum | dibuka | ditutup (dari server). */
const sesi = computed(() => String(aw.value?.sesi || 'belum'));
/** Label + severity tag sesi di header. */
const sesiTag = computed(() => {
  if (sesi.value === 'dibuka') return { label: 'Sesi dibuka', severity: 'success' };
  if (sesi.value === 'ditutup') return { label: 'Sesi ditutup', severity: 'secondary' };
  return { label: 'Sesi belum dibuka', severity: 'warn' };
});
/** Forum hanya aktif saat sesi dibuka (setelah ditutup tidak ada yang bisa chat). */
const forumAktif = computed(() => sesi.value === 'dibuka');
const canTanya = computed(() => can('aanwijzing_tanya_insert') && forumAktif.value);
const canJawab = computed(() => can('aanwijzing_jawab') && forumAktif.value);
/** Panitia boleh kirim pesan bebas (hak akses + sesi dibuka). */
const canPesan = computed(() => can('pesan_kirim') && forumAktif.value);
/** Tombol buka/tutup sesi (hanya panitia ber-hak; meeting tidak dibatalkan/selesai). */
const meetingAktif = computed(() => ['dijadwalkan', 'berlangsung'].includes(String(aw.value?.status || '')));
const canBukaSesi = computed(() => eAanwijzing.value && can('sesi_buka') && meetingAktif.value && sesi.value !== 'dibuka');
/** Label tombol buka: "Buka Lagi" bila sesi pernah ditutup. */
const bukaLabel = computed(() => (sesi.value === 'ditutup' ? 'Buka Lagi' : 'Buka Sesi'));
/** Riwayat periode sesi (urut lama → baru). */
const riwayatSesi = computed(() => data.value?.riwayat_sesi ?? []);
const canTutupSesi = computed(() => eAanwijzing.value && can('sesi_tutup') && meetingAktif.value && sesi.value === 'dibuka');
/** Sesi sudah ditandai selesai: E-Aanwijzing = ditutup; tatap muka/daring = Tandai Selesai (atau status selesai). */
const sesiSelesai = computed(() => sesi.value === 'ditutup' || String(aw.value?.status || '') === 'selesai');
/** Jadwal acara sudah lewat waktu mulai (syarat Tandai Selesai). */
const jadwalSudahMulai = computed(() => {
  const t = aw.value?.mulai ? new Date(aw.value.mulai).getTime() : NaN;
  return Number.isFinite(t) && t <= Date.now();
});
/** Tandai selesai (tatap muka/daring) setelah jadwal mulai. */
const canTandaiSelesai = computed(() => !eAanwijzing.value && can('sesi_tandai_selesai') && meetingAktif.value && !sesiSelesai.value && jadwalSudahMulai.value);
/**
 * Berita acara hanya setelah sesi ditandai selesai.
 * Modul penyusunan berita acara (stage-aanwijzing-ba) harus dapat diakses pengguna.
 */
const bisaBa = computed(() => canModule('stage-aanwijzing-ba') && sesiSelesai.value);
/** Label tombol berita acara menurut keberadaan dokumen. */
const baLabel = computed(() => (beritaAcara.value.ada ? 'Ubah Berita Acara' : 'Buat Berita Acara'));

/** Buka dialog berita acara (modul stage-aanwijzing-ba). */
function onBukaBa() {
  if (!aw.value?.aanwijzing_id) return;
  openStageAanwijzingBa({
    aanwijzing_id: aw.value.aanwijzing_id,
    paket_id: paketId.value,
    paket_tahap_id: tahap.value?.paket_tahap_id,
    paket_kode: paket.value?.paket_kode,
    paket_judul: paket.value?.paket_judul,
  });
}

/** Muat ulang setelah berita acara disimpan (kartu unduh). */
function onBaSaved(ev) {
  if (ev?.detail?.aanwijzing_id && ev.detail.aanwijzing_id !== aw.value?.aanwijzing_id) return;
  void load(true);
}

/** Format selisih ms → JJ:MM:DD (jam:menit:detik). */
function formatDurasi(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const d = total % 60;
  return [h, m, d].map((n) => String(n).padStart(2, '0')).join(':');
}

/** Lama sesi: berjalan (live) saat dibuka; total saat sudah ditutup; kosong bila belum dibuka. */
const sesiDurasi = computed(() => {
  const mulai = aw.value?.sesi_dibuka_pada ? new Date(aw.value.sesi_dibuka_pada).getTime() : NaN;
  if (Number.isNaN(mulai)) return '';
  if (sesi.value === 'ditutup') {
    const selesai = aw.value?.sesi_ditutup_pada ? new Date(aw.value.sesi_ditutup_pada).getTime() : NaN;
    return Number.isNaN(selesai) ? '' : formatDurasi(selesai - mulai);
  }
  return formatDurasi(nowMs.value - mulai);
});

/** Durasi satu periode sesi: tetap bila sudah ditutup, berjalan bila masih terbuka. */
function durasiBaris(r) {
  const mulai = r?.dibuka_pada ? new Date(r.dibuka_pada).getTime() : NaN;
  if (Number.isNaN(mulai)) return '—';
  const selesai = r?.ditutup_pada ? new Date(r.ditutup_pada).getTime() : nowMs.value;
  return formatDurasi(selesai - mulai);
}

/** Jalankan/hentikan ticker detik sesuai status sesi. */
function syncTick() {
  if (tickTimer) {
    clearInterval(tickTimer);
    tickTimer = null;
  }
  if (sesi.value === 'dibuka') {
    nowMs.value = Date.now();
    tickTimer = setInterval(() => {
      nowMs.value = Date.now();
    }, 1000);
  }
}

/** Muat bundel; `diam` = tanpa spinner (poll). */
async function load(diam = false) {
  await nextTick();
  const p = resolvePayload();
  const id = String(p.paket_id ?? '').trim();
  if (!id) {
    data.value = null;
    return;
  }
  if (!diam) {
    loading.value = true;
    pageError.value = '';
  }
  try {
    const res = await module(MODULE_ID, 'proses', 'get', {
      paket_id: id,
      paket_tahap_id: p.paket_tahap_id || undefined,
    });
    data.value = res?.result?.result ?? res?.result ?? res;
  } catch (e) {
    if (!diam) {
      pageError.value = formatUserFacingError(e);
      data.value = null;
    }
  } finally {
    if (!diam) loading.value = false;
  }
}

/** Atur poll forum/sesi. */
function syncPoll() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  // Poll selama meeting aktif (peserta melihat sesi dibuka/ditutup/dibuka lagi & chat baru).
  if (eAanwijzing.value && meetingAktif.value) {
    pollTimer = setInterval(() => {
      if (!document.hidden) void load(true);
    }, rtConnected.value ? POLL_REALTIME_MS : POLL_MS);
  }
}

watch(aw, () => syncPoll(), { deep: true });
watch(rtConnected, () => syncPoll());

/** Muat ulang berkala-ringan setelah event realtime (gabungkan event beruntun). */
function scheduleReload() {
  if (reloadTimer) return;
  reloadTimer = setTimeout(() => {
    reloadTimer = null;
    void load(true);
  }, 250);
}

/** Heartbeat kehadiran; `aktif=false` = keluar ruang. Galat diabaikan (fitur tambahan). */
async function ping(aktif = true) {
  const id = aw.value?.aanwijzing_id;
  if (!id || !eAanwijzing.value) return;
  try {
    const res = await module(MODULE_ID, 'presence', 'ping', { aanwijzing_id: id, aktif });
    const r = res?.result?.result ?? res?.result ?? res;
    if (aktif && data.value && Array.isArray(r?.online)) data.value = { ...data.value, online: r.online };
  } catch {
    /* abaikan — poll tetap berjalan */
  }
}

/** Mulai heartbeat saat ruang tersedia. */
function syncPing() {
  if (pingTimer) {
    clearInterval(pingTimer);
    pingTimer = null;
  }
  // Kehadiran online hanya relevan untuk ruang E-Aanwijzing.
  if (!aw.value?.aanwijzing_id || !eAanwijzing.value) return;
  void ping(true);
  pingTimer = setInterval(() => void ping(true), PING_MS);
}
watch(() => [aw.value?.aanwijzing_id, eAanwijzing.value], () => syncPing());
watch(sesi, () => syncTick(), { immediate: true });

/** Kirim pertanyaan forum. */
async function onTanya(teks) {
  if (!aw.value?.aanwijzing_id) return;
  busy.value = true;
  try {
    await module(MODULE_ID, 'aanwijzing', 'tanya_insert', {
      aanwijzing_id: aw.value.aanwijzing_id,
      pertanyaan: teks,
    });
    await load(true);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    busy.value = false;
  }
}

/** Jawab butir forum. */
async function onJawab(payload) {
  busy.value = true;
  try {
    await module(MODULE_ID, 'aanwijzing', 'jawab', payload);
    await load(true);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    busy.value = false;
  }
}

/** Pesan bebas panitia (bukan jawaban atas pertanyaan tertentu). */
async function onPesan(teks) {
  if (!aw.value?.aanwijzing_id) return;
  busy.value = true;
  try {
    await module(MODULE_ID, 'pesan', 'kirim', { aanwijzing_id: aw.value.aanwijzing_id, pesan: teks });
    await load(true);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    busy.value = false;
  }
}

/** Buka sesi: forum aktif, waktu buka tercatat. */
async function onBukaSesi() {
  if (!aw.value?.aanwijzing_id) return;
  const ok = await swal.confirm('Buka sesi E-Aanwijzing?', 'Forum tanya-jawab akan aktif dan waktu pembukaan dicatat.', 'Ya, Buka');
  if (!ok) return;
  busy.value = true;
  try {
    const res = await module(MODULE_ID, 'sesi', 'buka', { aanwijzing_id: aw.value.aanwijzing_id });
    toast.success(res?.message || 'Sesi dibuka.');
    await load(true);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    busy.value = false;
  }
}

/** Tandai selesai (tatap muka/daring): berita acara baru dapat disusun. */
async function onTandaiSelesai() {
  if (!aw.value?.aanwijzing_id) return;
  const ok = await swal.confirm(
    'Tandai sesi aanwijzing selesai?',
    'Setelah ditandai selesai, berita acara dapat disusun. Pastikan acara sudah berakhir.',
    'Ya, Tandai Selesai',
  );
  if (!ok) return;
  busy.value = true;
  try {
    const res = await module(MODULE_ID, 'sesi', 'tandai_selesai', { aanwijzing_id: aw.value.aanwijzing_id });
    toast.success(res?.message || 'Sesi ditandai selesai.');
    await load(true);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    busy.value = false;
  }
}

/** Tutup sesi: forum terkunci untuk semua orang, waktu tutup tercatat (tidak dapat dibuka lagi). */
async function onTutupSesi() {
  if (!aw.value?.aanwijzing_id) return;
  const ok = await swal.confirm(
    'Tutup sesi E-Aanwijzing?',
    'Setelah ditutup tidak ada yang dapat mengirim pertanyaan atau jawaban, dan sesi tidak dapat dibuka lagi.',
    'Ya, Tutup',
  );
  if (!ok) return;
  busy.value = true;
  try {
    const res = await module(MODULE_ID, 'sesi', 'tutup', { aanwijzing_id: aw.value.aanwijzing_id });
    toast.success(res?.message || 'Sesi ditutup.');
    await load(true);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    busy.value = false;
  }
}

/** Tutup tab. */
function onClose() {
  const tabId = modulesStore.activeTab;
  if (tabId) modulesStore.closeTab(tabId);
}

/** Tanggal singkat. */
function tgl(v) {
  return v ? formatDate(v, 'DM3Y_JAM') : '—';
}

onMounted(() => {
  void load().then(() => syncPoll());
  window.addEventListener('fw:aanwijzing-ba-saved', onBaSaved);
  // Event realtime ruang ini → muat ulang (chat/sesi/presence)
  offRealtime = onRealtime('aanwijzing', 'aanwijzing.room.changed', (d) => {
    if (d?.aanwijzing_id && d.aanwijzing_id === aw.value?.aanwijzing_id) scheduleReload();
  });
});
onUnmounted(() => {
  void ping(false);
  window.removeEventListener('fw:aanwijzing-ba-saved', onBaSaved);
  if (offRealtime) offRealtime();
  if (reloadTimer) clearTimeout(reloadTimer);
  if (pingTimer) clearInterval(pingTimer);
  if (pollTimer) clearInterval(pollTimer);
  if (tickTimer) clearInterval(tickTimer);
});
watch(paketId, () => {
  void load().then(() => syncPoll());
});
</script>

<template>
  <div class="module-stage-aanwijzing-process">
    <div class="sap-page">
      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
      <div v-if="loading && !data" class="sap-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>

      <div v-else-if="!paketId" class="sap-empty-page">
        <i class="pi pi-desktop" aria-hidden="true"></i>
        <p>Buka E-Aanwijzing dari kertas kerja tahap Aanwijzing.</p>
      </div>

      <!-- Dua kolom: kiri = judul, jejak sesi, bahan, peserta; kanan = chat forum -->
      <div v-else-if="data && aw" class="sap-cols" :class="{ 'sap-cols--single': !eAanwijzing }">
        <div class="sap-col sap-col--info">
        <header class="sap-hero">
          <div>
            <span class="sap-eyebrow">{{ eAanwijzing ? 'E-Aanwijzing' : 'Aanwijzing' }} · {{ metodeLabel }}</span>
            <h2>{{ paket?.paket_judul || 'Aanwijzing' }}</h2>
            <p class="sap-muted">
              {{ paket?.paket_kode || '—' }}
              <span aria-hidden="true"> · </span>
              {{ aw.nomor || 'Tanpa nomor' }}
              <span aria-hidden="true"> · </span>
              {{ tgl(aw.mulai) }} – {{ tgl(aw.selesai) }}
            </p>
          </div>
          <div class="sap-hero-actions">
            <Tag v-if="eAanwijzing" :value="sesiTag.label" :severity="sesiTag.severity" />
            <Button v-if="canBukaSesi" :label="bukaLabel" icon="pi pi-play" size="small" :loading="busy" @click="onBukaSesi" />
            <Button
              v-if="canTutupSesi"
              label="Tutup Sesi"
              icon="pi pi-stop-circle"
              severity="danger"
              size="small"
              :loading="busy"
              @click="onTutupSesi"
            />
            <Button
              v-if="canTandaiSelesai"
              label="Tandai Selesai"
              icon="pi pi-check-circle"
              severity="success"
              size="small"
              :loading="busy"
              @click="onTandaiSelesai"
            />
            <Button
              v-if="bisaBa"
              :label="baLabel"
              icon="pi pi-file-edit"
              size="small"
              :severity="beritaAcara.ada ? 'secondary' : 'success'"
              :outlined="beritaAcara.ada"
              @click="onBukaBa"
            />
            <Button label="Tutup" severity="secondary" outlined size="small" @click="onClose" />
            <Button label="Muat ulang" icon="pi pi-refresh" size="small" text :loading="loading" @click="() => load()" />
          </div>
        </header>

        <!-- Berita acara yang sudah dibuat: tautan unduh -->
        <section v-if="beritaAcara.ada" class="sap-ba-info">
          <i class="pi pi-file-word" aria-hidden="true"></i>
          <div>
            <strong>Berita Acara {{ beritaAcara.nomor }}</strong>
            <div class="sap-muted">Diperbarui {{ tgl(beritaAcara.diperbarui_pada) }}</div>
          </div>
          <a v-if="beritaAcara.url" class="p-button p-component p-button-sm p-button-outlined" :href="beritaAcara.url" target="_blank" rel="noopener" download>
            <i class="pi pi-download" aria-hidden="true"></i> Unduh
          </a>
        </section>

        <BahanPanel :items="bahan" />
        <PesertaPanel :items="hadir" :online="online" :tampil-online="eAanwijzing" />

        <!-- Riwayat sesi: setiap buka → tutup tercatat; dapat dibuka lagi -->
        <section v-if="eAanwijzing && riwayatSesi.length" class="sap-panel sap-riwayat">
          <header class="sap-panel-head">
            <h3><i class="pi pi-history" aria-hidden="true"></i> Riwayat Sesi</h3>
            <span class="sap-muted">{{ riwayatSesi.length }} sesi</span>
          </header>
          <p v-if="sesi === 'dibuka' && sesiDurasi" class="sap-sesi-durasi">
            <i class="pi pi-clock" aria-hidden="true"></i>
            Sesi sudah berjalan selama <strong class="sap-durasi">{{ sesiDurasi }}</strong>
          </p>
          <div class="sap-riwayat-scroll">
            <table class="sap-riwayat-table">
              <thead>
                <tr><th>Sesi</th><th>Dibuka</th><th>Ditutup</th><th>Durasi</th></tr>
              </thead>
              <tbody>
                <tr v-for="r in riwayatSesi" :key="r.sesi_ke" :class="{ 'is-open': !r.ditutup_pada }">
                  <td>#{{ r.sesi_ke }}</td>
                  <td>{{ tgl(r.dibuka_pada) }}<small v-if="r.dibuka_oleh"> · {{ r.dibuka_oleh }}</small></td>
                  <td>
                    <template v-if="r.ditutup_pada">{{ tgl(r.ditutup_pada) }}<small v-if="r.ditutup_oleh"> · {{ r.ditutup_oleh }}</small></template>
                    <span v-else class="sap-pill">Berjalan</span>
                  </td>
                  <td class="sap-durasi">{{ durasiBaris(r) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
        </div>

        <div v-if="eAanwijzing" class="sap-col sap-col--chat">
          <ForumPanel
            :items="forum"
            :pesan-panitia="data?.pesan ?? []"
            :can-tanya="canTanya"
            :can-jawab="canJawab"
            :can-pesan="canPesan"
            :sesi="sesi"
            :sesi-riwayat="riwayatSesi"
            :saya="data?.saya ?? {}"
            :online="online"
            :busy="busy"
            @tanya="onTanya"
            @jawab="onJawab"
            @pesan="onPesan"
          />
        </div>
      </div>
    </div>
  </div>
</template>
