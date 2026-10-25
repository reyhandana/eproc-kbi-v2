<script setup>
/**
 * Panel tahap Beauty Contest di kertas kerja: sesi dibuat per penyedia (banyak sesi aktif sekaligus),
 * riwayat sesi (selesai/dibatalkan) tetap tersimpan, dan checklist penutupan tahap.
 * Setup → stage-beauty-contest-edit; ruang kerja → -process; berita acara → -ba; detail riwayat → -view.
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import Textarea from 'primevue/textarea';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useStageBeautyContestBa } from '@/composables/useStageBeautyContestBa';
import { useStageBeautyContestEdit } from '@/composables/useStageBeautyContestEdit';
import { useStageBeautyContestProcess } from '@/composables/useStageBeautyContestProcess';
import { useStageBeautyContestView } from '@/composables/useStageBeautyContestView';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import TahapAktualDialog from '../TahapAktualDialog.vue';
import TahapSummaryAction from '../TahapSummaryAction.vue';
import TahapTutupDialog from '../TahapTutupDialog.vue';
import { useTahapLifecycle } from '../useTahapLifecycle.js';

const props = defineProps({
  /** Baris tahap aktif. */
  tahap: { type: Object, required: true },
  /** Header paket. */
  paket: { type: Object, default: null },
  /** Seluruh tahap paket (untuk konfirmasi tetangga). */
  tahapList: { type: Array, default: () => [] },
});

const emit = defineEmits(['changed']);

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'procurement-process';

/** Label status sesi, metode, dan kehadiran. */
const STATUS_LABEL = { dijadwalkan: 'Dijadwalkan', berlangsung: 'Berlangsung', selesai: 'Selesai', dibatalkan: 'Dibatalkan' };
const METODE_LABEL = { offline: 'Onsite', online: 'Online', hybrid: 'E-Beauty Contest' };
const HADIR_LABEL = { hadir: 'Hadir', menunggu: 'Menunggu verifikasi', tidak_hadir: 'Tidak hadir', ditolak: 'Ditolak' };

// Dispatcher API, RBAC, pembuka modul turunan, toast, util
const { module } = useApi();
const { can, canModule } = useRbac(MODULE_ID);
const { openStageBeautyContestEdit } = useStageBeautyContestEdit(MODULE_ID);
const { openStageBeautyContestProcess } = useStageBeautyContestProcess(MODULE_ID);
const { openStageBeautyContestBa } = useStageBeautyContestBa(MODULE_ID);
const { openStageBeautyContestView } = useStageBeautyContestView(MODULE_ID);
const toast = useToast();
const { formatDate, formatUserFacingError } = useUtils();

/** Hasil beauty_contest_ringkas. */
const ringkas = ref(null);
/** Sedang memuat ringkasan. */
const loading = ref(false);
/** Galat muat ringkasan. */
const loadError = ref('');
/** Dialog batalkan sesi: sesi target, alasan, galat. */
const showBatal = ref(false);
const batalSesi = ref(null);
const batalAlasan = ref('');
const batalError = ref('');

/** Sesi aktif (satu per penyedia, bisa banyak). */
const aktif = computed(() => (Array.isArray(ringkas.value?.aktif) ? ringkas.value.aktif : []));
/** Riwayat sesi (selesai / dibatalkan). */
const riwayat = computed(() => (Array.isArray(ringkas.value?.riwayat) ? ringkas.value.riwayat : []));
/** Penyedia peserta yang belum punya sesi aktif. */
const pesertaBelum = computed(() => (Array.isArray(ringkas.value?.peserta_belum) ? ringkas.value.peserta_belum : []));
/** Status tahap. */
const tahapStatus = computed(() => String(ringkas.value?.tahap?.status || props.tahap?.status || 'pending'));
/** Tahap ditutup: sesi hanya tampil di riwayat. */
const tahapDitutup = computed(() => tahapStatus.value === 'closed');
/** Sesi aktif diurut nama — kartu Sesi Aktif hanya ini. */
const sesiAktif = computed(() =>
  [...aktif.value].sort((a, b) => String(a.vendor_nama || '').localeCompare(String(b.vendor_nama || ''), 'id')),
);
/** Semua penyedia paket + status sesi (untuk kartu Status Vendor). */
const statusVendor = computed(() => {
  const rows = new Map();
  for (const s of aktif.value) {
    rows.set(s.vendor_id, {
      vendor_id: s.vendor_id,
      nama: s.vendor_nama || 'Penyedia',
      status: s.status,
      bisaJadwal: false,
    });
  }
  for (const r of riwayat.value) {
    if (rows.has(r.vendor_id)) continue;
    rows.set(r.vendor_id, {
      vendor_id: r.vendor_id,
      nama: r.vendor_nama || 'Penyedia',
      status: r.status,
      bisaJadwal: !tahapDitutup.value,
    });
  }
  for (const p of pesertaBelum.value) {
    if (rows.has(p.vendor_id)) continue;
    rows.set(p.vendor_id, {
      vendor_id: p.vendor_id,
      nama: p.nama || 'Penyedia',
      status: 'belum',
      bisaJadwal: !tahapDitutup.value,
    });
  }
  return [...rows.values()].sort((a, b) => String(a.nama).localeCompare(String(b.nama), 'id'));
});
/** Label status di tabel Status Vendor. */
const VENDOR_STATUS_LABEL = { ...STATUS_LABEL, belum: 'Belum dijadwalkan' };

/** Nada badge status penyedia. */
function vendorStatusBadgeClass(status) {
  if (status === 'selesai' || status === 'berlangsung' || status === 'dijadwalkan') return 'pp-pg-info-badge--ok';
  if (status === 'dibatalkan') return 'pp-pg-info-badge--danger';
  return '';
}
/** Angka ringkasan. */
const rk = computed(() => ringkas.value?.ringkasan ?? {});
/** Aksi yang diizinkan server. */
const aksi = computed(() => ringkas.value?.aksi ?? {});
/** Hambatan tutup yang ditampilkan sebagai peringatan. */
const closeBlockers = computed(() => aksi.value.close_blockers || []);

/** Tombol lifecycle tahap. */
const canOpenBtn = computed(() => aksi.value.can_open && can('tahap_buka'));
const canCloseBtn = computed(() => aksi.value.can_close && can('tahap_tutup'));
/** Boleh menambah sesi penyedia baru. */
const canTambah = computed(() => aksi.value.can_buat && canModule('stage-beauty-contest-edit'));
/** Checklist tutup tahap (item wajib vs disarankan) dari server. */
const closeChecklist = computed(() => (Array.isArray(ringkas.value?.checklist) ? ringkas.value.checklist : []));

/** Tanggal singkat. */
function tgl(v, fmt = 'DM3Y_JAM') {
  return v ? formatDate(v, fmt) : '—';
}

/** Muat ringkasan. */
async function loadRingkas() {
  const paketId = String(props.paket?.paket_id || '').trim();
  const tahapId = String(props.tahap?.paket_tahap_id || '').trim();
  if (!paketId || !tahapId) {
    ringkas.value = null;
    return;
  }
  loading.value = true;
  loadError.value = '';
  try {
    const res = await module(MODULE_ID, 'beauty_contest', 'ringkas', { paket_id: paketId, paket_tahap_id: tahapId });
    ringkas.value = res?.result?.result ?? res?.result ?? res;
  } catch (e) {
    loadError.value = formatUserFacingError(e);
    ringkas.value = null;
  } finally {
    loading.value = false;
  }
}

// Lifecycle buka/tutup bersama semua tahap (tutup otomatis membuka tahap berikutnya).
const { busy, showAktual, showTutup, tahapNomor, tahapTotal, bukaBerikutnyaNama, onBuka, onTutup, onAktualConfirm, onTutupConfirm } = useTahapLifecycle({
  moduleId: MODULE_ID,
  getPaket: () => props.paket,
  getTahap: () => props.tahap,
  getTahapList: () => props.tahapList,
  sendKode: true,
  reload: loadRingkas,
  onChanged: () => emit('changed'),
});

/** Konteks paket/tahap yang diteruskan ke modul turunan. */
function ctxBase() {
  return {
    paket_id: props.paket?.paket_id,
    paket_tahap_id: props.tahap?.paket_tahap_id,
    paket_kode: props.paket?.paket_kode,
    paket_judul: props.paket?.paket_judul,
  };
}

/** Jadwalkan sesi untuk satu penyedia (penyedia terpilih otomatis di form). */
function onJadwalkan(vendorId) {
  openStageBeautyContestEdit({ ...ctxBase(), vendor_id: vendorId });
}

/** Ubah sesi aktif. */
function onUbah(s) {
  openStageBeautyContestEdit({ ...ctxBase(), beauty_contest_sesi_id: s.beauty_contest_sesi_id });
}

/** Buka ruang kerja sesi. */
function onRuangKerja(s) {
  openStageBeautyContestProcess({ ...ctxBase(), beauty_contest_sesi_id: s.beauty_contest_sesi_id });
}

/** Buka dialog berita acara sesi. */
function onBa(s) {
  openStageBeautyContestBa({ ...ctxBase(), beauty_contest_sesi_id: s.beauty_contest_sesi_id });
}

/** Buka detail sesi riwayat. */
function onLihat(s) {
  openStageBeautyContestView({ ...ctxBase(), beauty_contest_sesi_id: s.beauty_contest_sesi_id });
}

/** Berita acara hanya untuk sesi yang sudah dimulai. */
function bisaBa(s) {
  return s.status === 'selesai' && canModule('stage-beauty-contest-ba');
}

/** Buka dialog batalkan sesi. */
function onBatalOpen(s) {
  batalSesi.value = s;
  batalAlasan.value = '';
  batalError.value = '';
  showBatal.value = true;
}

/** Konfirmasi batalkan → sesi jadi riwayat; penyedia boleh dibuatkan sesi baru. */
async function onBatalConfirm() {
  const alasan = String(batalAlasan.value || '').trim();
  if (!alasan) {
    batalError.value = 'Alasan pembatalan wajib diisi.';
    return;
  }
  busy.value = true;
  batalError.value = '';
  try {
    const res = await module(MODULE_ID, 'beauty_contest', 'batal', {
      beauty_contest_sesi_id: batalSesi.value?.beauty_contest_sesi_id,
      alasan,
    });
    toast.success(res?.message || 'Sesi dibatalkan.');
    showBatal.value = false;
    emit('changed');
    await loadRingkas();
  } catch (e) {
    batalError.value = formatUserFacingError(e);
  } finally {
    busy.value = false;
  }
}

/** Muat ulang setelah modul turunan menyimpan sesuatu. */
function onSavedEvent(ev) {
  const d = ev?.detail || {};
  const pid = String(d.paket_id || '');
  const tid = String(d.paket_tahap_id || '');
  if (pid && pid !== String(props.paket?.paket_id || '')) return;
  if (tid && tid !== String(props.tahap?.paket_tahap_id || '')) return;
  void loadRingkas();
  emit('changed');
}

watch(() => [props.tahap?.paket_tahap_id, props.paket?.paket_id], () => loadRingkas());
onMounted(() => {
  loadRingkas();
  window.addEventListener('fw:beauty-contest-saved', onSavedEvent);
});
onUnmounted(() => window.removeEventListener('fw:beauty-contest-saved', onSavedEvent));
</script>

<template>
  <div class="pp-pg-info">
    <div v-if="loading && !ringkas" class="pp-pg-info-loading"><ProgressSpinner style="width: 1.75rem; height: 1.75rem" /></div>
    <Message v-else-if="loadError" severity="error" :closable="false">{{ loadError }}</Message>

    <template v-else>
      <section class="pp-pg-info-hero" :class="{ 'pp-pg-info-hero--live': aktif.some((s) => s.status === 'berlangsung') }">
        <div class="pp-pg-info-hero-text">
          <span class="pp-pg-info-eyebrow">Beauty Contest · Per penyedia · Tahap {{ tahapStatus }}</span>
          <h3>
            <template v-if="tahapDitutup">Tahap Beauty Contest telah ditutup</template>
            <template v-else-if="aktif.length">{{ aktif.length }} sesi aktif</template>
            <template v-else-if="riwayat.length">Tidak ada sesi aktif</template>
            <template v-else>Belum ada sesi beauty contest</template>
          </h3>
          <p>
            <template v-if="tahapDitutup">Sesi tersimpan di <strong>Riwayat Beauty Contest</strong>; buka detailnya lewat tombol Lihat.</template>
            <template v-else-if="aktif.length">
              Setiap penyedia punya sesi sendiri. Kelola jadwal, kehadiran, penilaian, dan berita acara per sesi.
            </template>
            <template v-else>Tambahkan sesi untuk tiap penyedia yang akan presentasi. Beberapa sesi boleh aktif bersamaan.</template>
          </p>
        </div>
        <div class="pp-pg-info-actions">
          <Button v-if="canOpenBtn" label="Buka Tahap" icon="pi pi-play" size="small" :loading="busy" @click="onBuka" />
          <Button v-if="canCloseBtn" label="Tutup Tahap" icon="pi pi-check" size="small" severity="success" :loading="busy" @click="onTutup(aksi.close_blockers || [])" />
          <TahapSummaryAction
            v-if="tahapDitutup"
            title="Beauty Contest"
            icon="pi pi-trophy"
            :checklist="closeChecklist"
            :catatan="tahap.keterangan"
            :dibuka-pada="ringkas?.tahap?.dibuka_pada || tahap.dibuka_pada"
            :ditutup-pada="ringkas?.tahap?.ditutup_pada || tahap.ditutup_pada"
            :tahap-nomor="tahapNomor"
            :tahap-total="tahapTotal"
          />
        </div>
      </section>

      <Message v-if="!aksi.paket_aktif" severity="info" :closable="false">Tahap dapat dibuka setelah paket diumumkan.</Message>
      <Message v-else-if="aksi.open_blockers?.length && tahapStatus === 'pending'" severity="warn" :closable="false">
        {{ aksi.open_blockers.join(' ') }}
      </Message>
      <Message v-else-if="closeBlockers.length && tahapStatus === 'ongoing'" severity="warn" :closable="false">
        {{ closeBlockers.join(' ') }}
      </Message>

      <!-- Sesi aktif: hanya sesi yang masih dijadwalkan / berlangsung -->
      <section v-if="!tahapDitutup && sesiAktif.length" class="pp-pg-info-card pp-pg-setup-card" aria-label="Sesi beauty contest aktif">
        <header class="pp-pg-info-card-head">
          <h4><i class="pi pi-trophy" aria-hidden="true"></i> Sesi Aktif</h4>
          <span class="pp-pg-info-muted">{{ sesiAktif.length }} sesi</span>
        </header>

        <ul class="pp-pg-riwayat-list">
          <li v-for="s in sesiAktif" :key="s.beauty_contest_sesi_id" class="pp-pg-riwayat-item">
            <div class="pp-pg-setup-badge-row">
              <strong>{{ s.vendor_nama || 'Penyedia' }}</strong>
              <span class="pp-pg-info-badge pp-pg-info-badge--ok">{{ STATUS_LABEL[s.status] || s.status }}</span>
              <span class="pp-pg-info-badge">{{ METODE_LABEL[s.metode] || s.metode }}</span>
              <span v-if="s.nomor" class="pp-pg-info-muted">{{ s.nomor }}</span>
            </div>
            <dl class="pp-pg-setup-dl">
              <div>
                <dt>Jadwal</dt>
                <dd>{{ tgl(s.mulai) }} – {{ tgl(s.selesai) }}</dd>
              </div>
              <div v-if="s.link">
                <dt>Tautan meet</dt>
                <dd><a :href="s.link" target="_blank" rel="noopener">{{ s.link }}</a></dd>
              </div>
              <div v-if="s.lokasi">
                <dt>Lokasi</dt>
                <dd>
                  {{ s.lokasi }}
                  <a v-if="s.map_url" :href="s.map_url" target="_blank" rel="noopener"> · Buka di Maps</a>
                </dd>
              </div>
              <div>
                <dt>PIC</dt>
                <dd>{{ s.pic || '—' }}<template v-if="s.pic_wa"> · {{ s.pic_wa }}</template></dd>
              </div>
              <div>
                <dt>Kehadiran</dt>
                <dd>{{ HADIR_LABEL[s.presensi] || 'Belum presensi' }}</dd>
              </div>
              <div>
                <dt>Skor</dt>
                <dd>{{ s.skor ?? '—' }}</dd>
              </div>
              <div v-if="s.keterangan" class="pp-pg-setup-dl-wide">
                <dt>Keterangan</dt>
                <dd>{{ s.keterangan }}</dd>
              </div>
            </dl>
            <div class="pp-pg-info-actions" style="margin-top: 0.5rem">
              <Button v-if="canModule('stage-beauty-contest-process')" label="Ruang Kerja" icon="pi pi-desktop" size="small" @click="onRuangKerja(s)" />
              <Button v-if="canModule('stage-beauty-contest-edit')" label="Ubah" icon="pi pi-pencil" size="small" outlined @click="onUbah(s)" />
              <Button v-if="bisaBa(s)" label="Berita Acara" icon="pi pi-file-edit" size="small" severity="success" outlined @click="onBa(s)" />
              <Button
                v-if="s.status === 'dijadwalkan' && can('beauty_contest_batal')"
                label="Batalkan"
                icon="pi pi-times"
                size="small"
                severity="danger"
                outlined
                :loading="busy"
                @click="onBatalOpen(s)"
              />
            </div>
          </li>
        </ul>
      </section>

      <!-- Status seluruh penyedia paket -->
      <section v-if="statusVendor.length" class="pp-pg-info-card" aria-label="Status vendor beauty contest">
        <header class="pp-pg-info-card-head">
          <h4><i class="pi pi-users" aria-hidden="true"></i> Status Vendor</h4>
          <span class="pp-pg-info-muted">{{ statusVendor.length }} penyedia</span>
        </header>
        <div class="pp-pg-table-wrap">
          <table class="pp-pg-info-table">
            <thead>
              <tr>
                <th>Vendor</th>
                <th>Status</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="v in statusVendor" :key="v.vendor_id">
                <td>{{ v.nama }}</td>
                <td>
                  <span class="pp-pg-info-badge" :class="vendorStatusBadgeClass(v.status)">
                    {{ VENDOR_STATUS_LABEL[v.status] || v.status }}
                  </span>
                </td>
                <td>
                  <Button
                    v-if="v.bisaJadwal && canTambah"
                    label="Jadwalkan"
                    icon="pi pi-calendar-plus"
                    size="small"
                    :aria-label="`Jadwalkan sesi untuk ${v.nama}`"
                    @click="onJadwalkan(v.vendor_id)"
                  />
                  <span v-else class="pp-pg-info-muted">—</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- Riwayat sesi: satu baris per entri; detail di Lihat -->
      <section v-if="riwayat.length" class="pp-pg-info-card pp-pg-riwayat-card" aria-label="Riwayat beauty contest">
        <header class="pp-pg-info-card-head">
          <h4><i class="pi pi-history" aria-hidden="true"></i> Riwayat Beauty Contest</h4>
          <span class="pp-pg-info-muted">{{ riwayat.length }} entri</span>
        </header>
        <ul class="pp-pg-riwayat-list pp-pg-riwayat-list--compact">
          <li v-for="r in riwayat" :key="r.beauty_contest_sesi_id" class="pp-pg-riwayat-item pp-pg-riwayat-item--compact">
            <div class="pp-pg-riwayat-compact">
              <div class="pp-pg-riwayat-compact-text">
                <div class="pp-pg-setup-badge-row">
                  <strong>{{ r.vendor_nama || 'Penyedia' }}</strong>
                  <span class="pp-pg-info-badge" :class="{ 'pp-pg-info-badge--danger': r.status === 'dibatalkan', 'pp-pg-info-badge--ok': r.status === 'selesai' }">
                    {{ STATUS_LABEL[r.status] || r.status || '—' }}
                  </span>
                  <span v-if="r.metode" class="pp-pg-info-badge">{{ METODE_LABEL[r.metode] || r.metode }}</span>
                </div>
                <p class="pp-pg-riwayat-meta">
                  <template v-if="r.status === 'dibatalkan'">
                    Dibatalkan {{ tgl(r.dibatalkan_pada) }}
                    <template v-if="r.dibatalkan_alasan"> — {{ r.dibatalkan_alasan }}</template>
                  </template>
                  <template v-else>
                    {{ tgl(r.mulai) }}
                    <template v-if="r.presensi"> · {{ HADIR_LABEL[r.presensi] || r.presensi }}</template>
                    <template v-if="r.skor != null"> · Skor {{ r.skor }}</template>
                  </template>
                </p>
              </div>
              <div class="pp-pg-riwayat-compact-aksi">
                <Button
                  v-if="canModule('stage-beauty-contest-view')"
                  icon="pi pi-eye"
                  size="small"
                  severity="secondary"
                  outlined
                  :aria-label="`Lihat detail sesi ${r.vendor_nama || ''}`"
                  @click="onLihat(r)"
                />
                <Button
                  v-if="bisaBa(r)"
                  :label="r.berita_acara ? 'Ubah BA' : 'BA'"
                  icon="pi pi-file-edit"
                  size="small"
                  severity="success"
                  outlined
                  :aria-label="`Berita acara sesi ${r.vendor_nama || ''}`"
                  @click="onBa(r)"
                />
              </div>
            </div>
          </li>
        </ul>
      </section>

      <section v-if="rk.sesi_total" class="pp-pg-info-kpi">
        <article>
          <span class="pp-pg-info-eyebrow">Sesi</span>
          <strong>{{ rk.sesi_total || 0 }}</strong>
          <span class="pp-pg-info-muted">{{ rk.sesi_aktif || 0 }} aktif · {{ rk.peserta_total || 0 }} peserta</span>
        </article>
        <article>
          <span class="pp-pg-info-eyebrow">Kehadiran</span>
          <strong>{{ rk.hadir || 0 }}</strong>
          <span class="pp-pg-info-muted">{{ rk.menunggu || 0 }} menunggu verifikasi</span>
        </article>
        <article>
          <span class="pp-pg-info-eyebrow">Skor terisi</span>
          <strong>{{ rk.skor_terisi || 0 }} / {{ rk.sesi_total || 0 }}</strong>
          <span class="pp-pg-info-muted">Sesi non-batal</span>
        </article>
        <article>
          <span class="pp-pg-info-eyebrow">Tahap</span>
          <strong>{{ tahapStatus }}</strong>
          <span class="pp-pg-info-muted">Jadwal tahap {{ tgl(tahap?.mulai, 'DM3Y') }}</span>
        </article>
      </section>

      <p v-if="!tahapDitutup" class="pp-pg-info-note">
        Kelola sesi lewat kartu di atas. Checklist tahap dicek saat <strong>Tutup Tahap</strong>.
      </p>
    </template>

    <TahapAktualDialog
      v-model:visible="showAktual"
      mode="buka"
      tahap-nama="Beauty Contest"
      :jadwal-mulai="tahap?.mulai"
      :jadwal-selesai="tahap?.selesai"
      :loading="busy"
      @confirm="onAktualConfirm"
    />

    <TahapTutupDialog
      v-model:visible="showTutup"
      title="Beauty Contest"
      icon="pi pi-trophy"
      :checklist="closeChecklist"
      :info="`${rk.sesi_aktif || 0} sesi aktif · ${rk.skor_terisi || 0} skor terisi`"
      footer-note="Sesi yang masih aktif tercatat sebagai riwayat"
      :tahap-nomor="tahapNomor"
      :tahap-total="tahapTotal"
      :buka-berikutnya="bukaBerikutnyaNama"
      :loading="busy"
      @confirm="onTutupConfirm"
    />

    <AppModalDialog
      v-model:visible="showBatal"
      variant="danger"
      icon="pi pi-times-circle"
      title="Batalkan Sesi Beauty Contest"
      subtitle="Sesi menjadi riwayat; penyedia ini bisa dibuatkan sesi baru."
      size="md"
    >
      <Message severity="warn" :closable="false" class="mb-3">
        Jadwal dan data sesi <strong>{{ batalSesi?.vendor_nama }}</strong> tetap tersimpan sebagai riwayat, tetapi tidak lagi aktif.
      </Message>
      <label class="pp-pg-batal-label" for="pp-bc-batal-alasan">Alasan pembatalan <span aria-hidden="true">*</span></label>
      <Textarea
        id="pp-bc-batal-alasan"
        v-model="batalAlasan"
        rows="3"
        class="w-full"
        maxlength="1000"
        placeholder="Contoh: penyedia berhalangan, jadwal bentrok, lokasi berubah…"
        :disabled="busy"
      />
      <Message v-if="batalError" severity="error" :closable="false" class="mt-2">{{ batalError }}</Message>
      <template #footer>
        <Button label="Tutup" severity="secondary" outlined size="small" :disabled="busy" @click="showBatal = false" />
        <Button label="Ya, Batalkan" icon="pi pi-times" severity="danger" size="small" :loading="busy" @click="onBatalConfirm" />
      </template>
    </AppModalDialog>
  </div>
</template>
