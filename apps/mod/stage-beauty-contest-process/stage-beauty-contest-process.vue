<script setup>
/**
 * Ruang kerja satu sesi Beauty Contest (per penyedia): mulai/selesai, kehadiran, penilaian, berkas, berita acara.
 */
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import DatePicker from 'primevue/datepicker';
import FileUpload from 'primevue/fileupload';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import ProgressSpinner from 'primevue/progressspinner';
import Select from 'primevue/select';
import Tag from 'primevue/tag';
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useFwRealtime } from '@/composables/useFwRealtime';
import { useStageBeautyContestBa } from '@/composables/useStageBeautyContestBa';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import ChatPanel from './components/ChatPanel.vue';
import './stage-beauty-contest-process.css';

/** Payload tab: beauty_contest_sesi_id (wajib), paket_id, paket_tahap_id. */
const props = defineProps({
  payload: { type: Object, default: null },
});

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'stage-beauty-contest-process';

/** Interval poll cadangan saat realtime tidak tersambung (ms). */
const POLL_MS = 8000;
/** Interval poll cadangan saat realtime tersambung (ms). */
const POLL_REALTIME_MS = 30000;
/** Interval heartbeat kehadiran online (ms). */
const PING_MS = 20000;

/** Label metode, status sesi, kehadiran, dan jenis berkas. */
const METODE_LABEL = { offline: 'Onsite', online: 'Online', hybrid: 'E-Beauty Contest' };
const STATUS_LABEL = { dijadwalkan: 'Dijadwalkan', berlangsung: 'Berlangsung', selesai: 'Selesai', dibatalkan: 'Dibatalkan' };
const STATUS_SEVERITY = { dijadwalkan: 'info', berlangsung: 'warn', selesai: 'success', dibatalkan: 'danger' };
const HADIR_LABEL = { hadir: 'Hadir', menunggu: 'Menunggu verifikasi', tidak_hadir: 'Tidak hadir', ditolak: 'Ditolak' };
/** Pilihan keputusan verifikasi kehadiran. */
const VERIF_OPTIONS = [
  { value: 'hadir', label: 'Hadir' },
  { value: 'tidak_hadir', label: 'Tidak hadir' },
  { value: 'ditolak', label: 'Ditolak' },
];

// Dispatcher API (+ unggah), RBAC modul, buka dialog BA, konfirmasi, toast, util, store modul
const { module, moduleWithFiles } = useApi();
const { can, canModule } = useRbac(MODULE_ID);
const { openStageBeautyContestBa } = useStageBeautyContestBa(MODULE_ID);
const swal = useSwal();
const toast = useToast();
const { formatDate, formatUserFacingError } = useUtils();
const modulesStore = useModulesStore();
// Realtime: event ruang (chat/sesi/presence) + status koneksi
const { on: onRealtime, connected: rtConnected } = useFwRealtime();

/** Timer poll cadangan. */
let pollTimer = null;
/** Timer heartbeat kehadiran online. */
let pingTimer = null;
/** Timer debounce muat ulang dari event realtime. */
let reloadTimer = null;
/** Unsubscribe handler realtime ruang. */
let offRealtime = null;

/** Hasil beauty_contest_get. */
const data = ref(null);
/** Sedang memuat penuh. */
const loading = ref(false);
/** Sedang menjalankan aksi. */
const busy = ref(false);
/** Galat muat halaman. */
const pageError = ref('');
/** Keputusan verifikasi kehadiran + alasan. */
const verifStatus = ref('hadir');
const verifAlasan = ref('');
/** Isian penilaian. */
const skor = ref(null);
const jadwalPresentasi = ref(null);
const catatanNilai = ref('');

/** Gabungkan payload tab/prop. */
function resolvePayload() {
  const fromProps = props.payload && typeof props.payload === 'object' ? { ...props.payload } : {};
  const tab = modulesStore.tabs.find((t) => t.id === modulesStore.activeTab);
  const fromTab = tab?.module_id === MODULE_ID && tab.payload && typeof tab.payload === 'object' ? { ...tab.payload } : {};
  return Object.assign({}, fromTab, fromProps);
}

/** Id sesi target. */
const sesiId = computed(() => String(resolvePayload().beauty_contest_sesi_id ?? '').trim());
/** Baris sesi. */
const sesi = computed(() => data.value?.sesi ?? null);
/** Header paket. */
const paket = computed(() => data.value?.paket ?? null);
/** Kehadiran + penilaian penyedia. */
const hadir = computed(() => data.value?.kehadiran ?? null);
/** Berkas sesi. */
const berkas = computed(() => data.value?.berkas ?? []);
/** Bahan paparan yang diunggah penyedia (E-Beauty Contest). */
const paparan = computed(() => berkas.value.filter((b) => b.berkas_jenis === 'paparan'));
/** Lampiran panitia + berkas lain selain paparan. */
const lampiran = computed(() => berkas.value.filter((b) => b.berkas_jenis !== 'paparan'));
/** Sesi E-Beauty Contest (penyedia mengunggah bahan paparan). */
const isEBc = computed(() => String(sesi.value?.sesi_metode ?? '') === 'hybrid');
/** Berita acara terbaru (berkas jenis berita_acara). */
const baBerkas = computed(() => berkas.value.find((b) => b.berkas_jenis === 'berita_acara') ?? null);
/** Status sesi. */
const status = computed(() => String(sesi.value?.sesi_status ?? ''));
/** Sesi masih bisa dimulai / diselesaikan. */
const canMulai = computed(() => can('beauty_contest_mulai') && status.value === 'dijadwalkan');
const canSelesai = computed(() => can('beauty_contest_selesai') && status.value === 'berlangsung');
/** Sesi aktif (boleh verifikasi kehadiran dan diubah). */
const aktif = computed(() => ['dijadwalkan', 'berlangsung'].includes(status.value));
/** Penilaian boleh diisi selama bukan dibatalkan. */
const bisaNilai = computed(() => status.value !== 'dibatalkan' && can('beauty_contest_skor_set'));
/** Berita acara dapat disusun setelah sesi ditandai selesai. */
const bisaBa = computed(() => canModule('stage-beauty-contest-ba') && status.value === 'selesai');
/** Label tombol berita acara menurut keberadaan dokumen. */
const baLabel = computed(() => (baBerkas.value ? 'Ubah Berita Acara' : 'Buat Berita Acara'));
/** Label metode. */
const metodeLabel = computed(() => METODE_LABEL[sesi.value?.sesi_metode] || '—');
/** Pemirsa adalah penyedia pemilik sesi (tanpa panel penilaian/verifikasi). */
const sebagaiPenyedia = computed(() => String(data.value?.saya?.vendor_id ?? '') !== '');
/** Keadaan chat dari server: aktif | belum | selesai | dibatalkan | tidak_tersedia. */
const chatState = computed(() => String(data.value?.chat?.state ?? 'tidak_tersedia'));
/** Chat hanya tampil pada sesi E-Beauty Contest. */
const adaChat = computed(() => isEBc.value && chatState.value !== 'tidak_tersedia');
/** Chat sedang aktif (sesi E-Beauty Contest berlangsung). */
const chatAktif = computed(() => chatState.value === 'aktif');
/** Hak kirim di chat (hak akses + chat aktif). */
const canTanya = computed(() => can('chat_tanya') && chatAktif.value);
const canJawab = computed(() => can('chat_jawab') && chatAktif.value);
const canPesan = computed(() => can('chat_pesan') && chatAktif.value);
/** Peserta yang sedang membuka ruang ini (dari server). */
const online = computed(() => data.value?.online ?? []);

/** Tanggal singkat. */
function tgl(v) {
  return v ? formatDate(v, 'DM3Y_JAM') : '—';
}

/** Isi form penilaian dari data terbaru. */
function seedNilai() {
  const h = hadir.value;
  skor.value = h?.skor == null ? null : Number(h.skor);
  jadwalPresentasi.value = h?.jadwal ? new Date(h.jadwal) : null;
  catatanNilai.value = String(h?.catatan ?? '');
  verifStatus.value = ['hadir', 'tidak_hadir', 'ditolak'].includes(h?.status) ? h.status : 'hadir';
  verifAlasan.value = String(h?.alasan ?? '');
}

/** Muat ruang kerja; `diam` = tanpa spinner; `isiForm` = isi ulang form penilaian (false untuk poll/realtime agar ketikan tidak tertimpa). */
async function load(diam = false, isiForm = true) {
  await nextTick();
  if (!sesiId.value) {
    data.value = null;
    return;
  }
  if (!diam) {
    loading.value = true;
    pageError.value = '';
  }
  try {
    const res = await module(MODULE_ID, 'beauty_contest', 'get', { beauty_contest_sesi_id: sesiId.value });
    data.value = res?.result?.result ?? res?.result ?? res;
    if (isiForm) seedNilai();
  } catch (e) {
    if (!diam) {
      pageError.value = formatUserFacingError(e);
      data.value = null;
    }
  } finally {
    loading.value = false;
  }
}

/** Beri tahu kertas kerja agar memuat ulang ringkasan. */
function notifySaved() {
  window.dispatchEvent(
    new CustomEvent('fw:beauty-contest-saved', {
      detail: { paket_id: paket.value?.paket_id ?? data.value?.paket_id, paket_tahap_id: data.value?.paket_tahap_id },
    }),
  );
}

/** Jalankan aksi mutasi: panggil API, tampilkan pesan, muat ulang, beri tahu kertas kerja. */
async function jalankan(action, payload, okMsg) {
  busy.value = true;
  try {
    const res = await module(MODULE_ID, 'beauty_contest', action, { beauty_contest_sesi_id: sesiId.value, ...payload });
    toast.success(res?.message || okMsg);
    await load(true);
    notifySaved();
    return true;
  } catch (e) {
    toast.error(formatUserFacingError(e));
    return false;
  } finally {
    busy.value = false;
  }
}

/** Mulai sesi (konfirmasi dulu). */
async function onMulai() {
  const ok = await swal.confirm('Mulai sesi beauty contest?', 'Waktu mulai aktual dicatat dan penilaian dapat dilakukan.', 'Ya, Mulai');
  if (ok) await jalankan('mulai', {}, 'Sesi dimulai.');
}

/** Selesaikan sesi (konfirmasi dulu). */
async function onSelesai() {
  const ok = await swal.confirm('Selesaikan sesi?', 'Waktu selesai aktual dicatat. Penilaian masih dapat dikoreksi sebelum tahap ditutup.', 'Ya, Selesaikan');
  if (ok) await jalankan('selesai', {}, 'Sesi diselesaikan.');
}

/** Simpan keputusan verifikasi kehadiran. */
async function onVerifikasi() {
  if (verifStatus.value !== 'hadir' && !verifAlasan.value.trim()) {
    toast.warning('Alasan wajib diisi untuk keputusan selain Hadir.');
    return;
  }
  await jalankan('presensi_verifikasi', { status: verifStatus.value, alasan: verifAlasan.value }, 'Verifikasi kehadiran disimpan.');
}

/** Simpan skor, jadwal presentasi, dan catatan penilaian. */
async function onSimpanNilai() {
  await jalankan(
    'skor_set',
    {
      skor: skor.value === null || skor.value === undefined ? '' : skor.value,
      jadwal: jadwalPresentasi.value ? jadwalPresentasi.value.toISOString() : null,
      catatan: catatanNilai.value,
    },
    'Penilaian disimpan.',
  );
}

/** Unggah berkas (FileUpload customUpload). */
async function onUpload(e) {
  busy.value = true;
  try {
    for (const file of e?.files ?? []) {
      await moduleWithFiles(
        MODULE_ID,
        'beauty_contest',
        'berkas_upload',
        { beauty_contest_sesi_id: sesiId.value, jenis: 'lampiran', nama: file.name },
        { file },
      );
    }
    toast.success('Berkas diunggah.');
    await load(true);
  } catch (err) {
    toast.error(formatUserFacingError(err));
  } finally {
    busy.value = false;
  }
}

/** Hapus berkas. */
async function onHapusBerkas(b) {
  const ok = await swal.confirm('Hapus berkas?', b.berkas_nama || '', 'Ya, Hapus');
  if (!ok) return;
  await jalankan('berkas_delete', { beauty_contest_berkas_id: b.beauty_contest_berkas_id }, 'Berkas dihapus.');
}

/** Buka dialog berita acara. */
function onBukaBa() {
  openStageBeautyContestBa({
    beauty_contest_sesi_id: sesiId.value,
    paket_id: paket.value?.paket_id ?? data.value?.paket_id,
    paket_tahap_id: data.value?.paket_tahap_id,
    paket_kode: paket.value?.paket_kode,
    paket_judul: paket.value?.paket_judul,
  });
}

/** Muat ulang setelah berita acara tersimpan. */
function onBaSaved(ev) {
  if (ev?.detail?.beauty_contest_sesi_id && ev.detail.beauty_contest_sesi_id !== sesiId.value) return;
  void load(true);
  notifySaved();
}

/** Tutup tab. */
function onClose() {
  const tabId = modulesStore.activeTab;
  if (tabId) modulesStore.closeTab(tabId);
}

/** Muat ulang senyap (poll/realtime): tanpa spinner dan tanpa menimpa isian form penilaian. */
function muatSenyap() {
  void load(true, false);
}

/** Muat ulang ringan setelah event realtime (gabungkan event beruntun). */
function scheduleReload() {
  if (reloadTimer) return;
  reloadTimer = setTimeout(() => {
    reloadTimer = null;
    muatSenyap();
  }, 250);
}

/** Kirim aksi chat (tanya/jawab/pesan) lalu muat ulang senyap; galat tampil sebagai toast. */
async function kirimChat(action, payload) {
  if (!sesiId.value) return;
  busy.value = true;
  try {
    await module(MODULE_ID, 'chat', action, { beauty_contest_sesi_id: sesiId.value, ...payload });
    muatSenyap();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    busy.value = false;
  }
}

/** Penyedia mengajukan pertanyaan. */
function onTanya(teks) {
  return kirimChat('tanya', { pesan: teks });
}

/** Panitia menjawab satu pertanyaan (`{ balas_ke, pesan }`). */
function onJawab(payload) {
  return kirimChat('jawab', payload);
}

/** Panitia mengirim pesan bebas. */
function onPesan(teks) {
  return kirimChat('pesan', { pesan: teks });
}

/** Heartbeat kehadiran online; `aktif=false` = keluar ruang. Galat diabaikan (fitur tambahan). */
async function ping(aktif = true) {
  if (!sesiId.value || !adaChat.value) return;
  try {
    const res = await module(MODULE_ID, 'presence', 'ping', { beauty_contest_sesi_id: sesiId.value, aktif });
    const r = res?.result?.result ?? res?.result ?? res;
    if (aktif && data.value && Array.isArray(r?.online)) data.value = { ...data.value, online: r.online };
  } catch {
    /* abaikan — poll tetap berjalan */
  }
}

/** Atur poll cadangan: selama sesi E-Beauty Contest masih aktif (status & chat segar). */
function syncPoll() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  if (adaChat.value && aktif.value) {
    pollTimer = setInterval(() => {
      if (!document.hidden) muatSenyap();
    }, rtConnected.value ? POLL_REALTIME_MS : POLL_MS);
  }
}

/** Atur heartbeat kehadiran saat ruang chat tersedia. */
function syncPing() {
  if (pingTimer) {
    clearInterval(pingTimer);
    pingTimer = null;
  }
  if (!sesiId.value || !adaChat.value) return;
  void ping(true);
  pingTimer = setInterval(() => void ping(true), PING_MS);
}

watch([adaChat, aktif, rtConnected], () => syncPoll());
watch([sesiId, adaChat], () => syncPing());

onMounted(() => {
  void load();
  window.addEventListener('fw:beauty-contest-ba-saved', onBaSaved);
  // Event realtime ruang ini → muat ulang (chat/sesi/presence)
  offRealtime = onRealtime('beauty-contest', 'beauty-contest.room.changed', (d) => {
    if (d?.beauty_contest_sesi_id && d.beauty_contest_sesi_id === sesiId.value) scheduleReload();
  });
});
onUnmounted(() => {
  void ping(false);
  window.removeEventListener('fw:beauty-contest-ba-saved', onBaSaved);
  if (offRealtime) offRealtime();
  if (reloadTimer) clearTimeout(reloadTimer);
  if (pingTimer) clearInterval(pingTimer);
  if (pollTimer) clearInterval(pollTimer);
});
watch(sesiId, () => void load());
</script>

<template>
  <div class="module-stage-beauty-contest-process">
    <div class="sbp-page">
      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
      <div v-if="loading && !data" class="sbp-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>

      <div v-else-if="!sesiId" class="sbp-empty-page">
        <i class="pi pi-desktop" aria-hidden="true"></i>
        <p>Buka ruang kerja dari kertas kerja tahap Beauty Contest.</p>
      </div>

      <!-- Dua kolom (E-Beauty Contest): kiri = info sesi, kanan = chat; metode lain: satu kolom -->
      <div v-else-if="data && sesi" class="sbp-cols" :class="{ 'sbp-cols--single': !adaChat }">
       <div class="sbp-col sbp-col--info">
        <header class="sbp-hero">
          <div>
            <span class="sbp-eyebrow">Beauty Contest · {{ metodeLabel }}</span>
            <h2>{{ sesi.vendor_nama || 'Penyedia' }}</h2>
            <p class="sbp-muted">
              {{ paket?.paket_kode || '—' }}
              <span aria-hidden="true"> · </span>
              {{ paket?.paket_judul || '—' }}
              <span aria-hidden="true"> · </span>
              {{ sesi.sesi_nomor || 'Tanpa nomor' }}
            </p>
          </div>
          <div class="sbp-hero-actions">
            <Tag :value="STATUS_LABEL[status] || status" :severity="STATUS_SEVERITY[status] || 'secondary'" />
            <Button v-if="canMulai" label="Mulai Sesi" icon="pi pi-play" size="small" :loading="busy" @click="onMulai" />
            <Button v-if="canSelesai" label="Selesaikan Sesi" icon="pi pi-check-circle" severity="success" size="small" :loading="busy" @click="onSelesai" />
            <Button
              v-if="bisaBa"
              :label="baLabel"
              icon="pi pi-file-edit"
              size="small"
              :severity="baBerkas ? 'secondary' : 'success'"
              :outlined="!!baBerkas"
              @click="onBukaBa"
            />
            <Button label="Tutup" severity="secondary" outlined size="small" @click="onClose" />
            <Button label="Muat ulang" icon="pi pi-refresh" size="small" text :loading="loading" @click="() => load()" />
          </div>
        </header>

        <!-- Berita acara yang sudah dibuat: tautan unduh -->
        <section v-if="baBerkas" class="sbp-ba-info">
          <i class="pi pi-file-word" aria-hidden="true"></i>
          <div>
            <strong>{{ baBerkas.berkas_nama }}</strong>
            <div class="sbp-muted">Dibuat {{ tgl(baBerkas.created_at) }}</div>
          </div>
          <a v-if="baBerkas.berkas_url" class="p-button p-component p-button-sm p-button-outlined" :href="baBerkas.berkas_url" target="_blank" rel="noopener" download>
            <i class="pi pi-download" aria-hidden="true"></i> Unduh
          </a>
        </section>

        <div class="sbp-grid">
          <!-- Jadwal & akses -->
          <section class="sbp-panel">
            <header class="sbp-panel-head"><h3><i class="pi pi-calendar" aria-hidden="true"></i> Jadwal Sesi</h3></header>
            <dl class="sbp-dl">
              <div><dt>Mulai (rencana)</dt><dd>{{ tgl(sesi.sesi_mulai) }}</dd></div>
              <div><dt>Selesai (rencana)</dt><dd>{{ tgl(sesi.sesi_selesai) }}</dd></div>
              <div><dt>Dimulai (aktual)</dt><dd>{{ tgl(sesi.sesi_dimulai_pada) }}</dd></div>
              <div><dt>Selesai (aktual)</dt><dd>{{ tgl(sesi.sesi_diselesaikan_pada) }}</dd></div>
              <div v-if="sesi.sesi_link" class="sbp-field--full">
                <dt>Tautan meet</dt>
                <dd><a :href="sesi.sesi_link" target="_blank" rel="noopener">{{ sesi.sesi_link }}</a></dd>
              </div>
              <div v-if="sesi.sesi_lokasi" class="sbp-field--full">
                <dt>Lokasi</dt>
                <dd>
                  {{ sesi.sesi_lokasi }}
                  <a v-if="sesi.sesi_map_url" :href="sesi.sesi_map_url" target="_blank" rel="noopener"> · Buka di Maps</a>
                </dd>
              </div>
              <div><dt>PIC</dt><dd>{{ sesi.sesi_pic || '—' }}<template v-if="sesi.sesi_pic_wa"> · {{ sesi.sesi_pic_wa }}</template></dd></div>
            </dl>
          </section>

          <!-- Kehadiran + verifikasi -->
          <section class="sbp-panel">
            <header class="sbp-panel-head">
              <h3><i class="pi pi-users" aria-hidden="true"></i> Kehadiran Penyedia</h3>
              <span class="sbp-pill">{{ HADIR_LABEL[hadir?.status] || 'Belum presensi' }}</span>
            </header>
            <dl class="sbp-dl">
              <div><dt>Waktu</dt><dd>{{ tgl(hadir?.waktu) }}</dd></div>
              <div><dt>Diverifikasi</dt><dd>{{ tgl(hadir?.diverifikasi_pada) }}</dd></div>
              <div v-if="hadir?.keterangan" class="sbp-field--full"><dt>Keterangan penyedia</dt><dd>{{ hadir.keterangan }}</dd></div>
              <div v-if="hadir?.bukti_url" class="sbp-field--full">
                <dt>Bukti</dt>
                <dd><a :href="hadir.bukti_url" target="_blank" rel="noopener">Lihat bukti kehadiran</a></dd>
              </div>
            </dl>
            <div v-if="aktif && can('beauty_contest_presensi_verifikasi')" class="sbp-form" style="margin-top: 0.7rem">
              <label class="sbp-field">
                <span>Keputusan</span>
                <Select v-model="verifStatus" :options="VERIF_OPTIONS" option-label="label" option-value="value" size="small" class="w-full" />
              </label>
              <label class="sbp-field">
                <span>Alasan<template v-if="verifStatus !== 'hadir'"> *</template></span>
                <InputText v-model="verifAlasan" size="small" class="w-full" />
              </label>
            </div>
            <div v-if="aktif && can('beauty_contest_presensi_verifikasi')" class="sbp-row-actions">
              <Button label="Simpan Verifikasi" icon="pi pi-check" size="small" :loading="busy" @click="onVerifikasi" />
            </div>
          </section>

          <!-- Penilaian (khusus panitia) -->
          <section v-if="!sebagaiPenyedia" class="sbp-panel">
            <header class="sbp-panel-head"><h3><i class="pi pi-star" aria-hidden="true"></i> Penilaian</h3></header>
            <div class="sbp-form">
              <label class="sbp-field">
                <span>Skor</span>
                <InputNumber v-model="skor" :min="0" :max-fraction-digits="2" size="small" class="w-full" :disabled="!bisaNilai" />
              </label>
              <label class="sbp-field">
                <span>Jadwal presentasi</span>
                <DatePicker v-model="jadwalPresentasi" show-time hour-format="24" date-format="dd/mm/yy" size="small" class="w-full" show-icon :disabled="!bisaNilai" />
              </label>
              <label class="sbp-field sbp-field--full">
                <span>Catatan penilaian</span>
                <Textarea v-model="catatanNilai" rows="3" class="w-full" auto-resize :disabled="!bisaNilai" />
              </label>
            </div>
            <div v-if="bisaNilai" class="sbp-row-actions">
              <Button label="Simpan Penilaian" icon="pi pi-save" size="small" :loading="busy" @click="onSimpanNilai" />
            </div>
          </section>

          <!-- Bahan paparan penyedia (hanya E-Beauty Contest) -->
          <section v-if="isEBc" class="sbp-panel">
            <header class="sbp-panel-head">
              <h3><i class="pi pi-desktop" aria-hidden="true"></i> Bahan Paparan Penyedia</h3>
              <span class="sbp-muted">{{ paparan.length }} berkas</span>
            </header>
            <p v-if="!paparan.length" class="sbp-empty">Penyedia belum mengunggah bahan paparan.</p>
            <ul v-else class="sbp-bahan-list">
              <li v-for="b in paparan" :key="b.beauty_contest_berkas_id">
                <a v-if="b.berkas_url" :href="b.berkas_url" target="_blank" rel="noopener">{{ b.berkas_nama }}</a>
                <span v-else>{{ b.berkas_nama }}</span>
              </li>
            </ul>
          </section>

          <!-- Lampiran -->
          <section class="sbp-panel">
            <header class="sbp-panel-head">
              <h3><i class="pi pi-folder-open" aria-hidden="true"></i> Lampiran</h3>
              <span class="sbp-muted">{{ lampiran.length }} berkas</span>
            </header>
            <p v-if="!lampiran.length" class="sbp-empty">Belum ada lampiran.</p>
            <ul v-else class="sbp-bahan-list">
              <li v-for="b in lampiran" :key="b.beauty_contest_berkas_id">
                <a v-if="b.berkas_url" :href="b.berkas_url" target="_blank" rel="noopener">{{ b.berkas_nama }}</a>
                <span v-else>{{ b.berkas_nama }}</span>
                <Button
                  v-if="b.berkas_jenis !== 'berita_acara' && can('beauty_contest_berkas_delete')"
                  icon="pi pi-trash"
                  severity="danger"
                  text
                  rounded
                  size="small"
                  aria-label="Hapus lampiran"
                  :disabled="busy"
                  @click="onHapusBerkas(b)"
                />
              </li>
            </ul>
            <FileUpload
              v-if="status !== 'dibatalkan' && can('beauty_contest_berkas_upload')"
              class="sbp-upload"
              mode="basic"
              name="file"
              auto
              custom-upload
              multiple
              choose-label="Unggah lampiran"
              :disabled="busy"
              :max-file-size="10 * 1024 * 1024"
              accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx"
              @uploader="onUpload"
            />
          </section>
        </div>
       </div>

        <!-- Chat sesi (E-Beauty Contest): aktif saat sesi berlangsung -->
        <div v-if="adaChat" class="sbp-col sbp-col--chat">
          <ChatPanel
            :items="data?.pesan ?? []"
            :can-tanya="canTanya"
            :can-jawab="canJawab"
            :can-pesan="canPesan"
            :state="chatState"
            :sesi-dimulai="sesi.sesi_dimulai_pada"
            :sesi-selesai="sesi.sesi_diselesaikan_pada"
            :saya="data?.saya ?? {}"
            :vendor-nama="sesi.vendor_nama || ''"
            :vendor-logo="data?.chat?.vendor_logo_url || ''"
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
