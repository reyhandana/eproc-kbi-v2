<script setup>
/**
 * Ringkasan operasional tahap Aanwijzing di kertas kerja (informatif).
 * Setup jadwal → stage-aanwijzing-edit; daftar/operasi lengkap → modul aanwijzing.
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import Textarea from 'primevue/textarea';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useStageAanwijzingBa } from '@/composables/useStageAanwijzingBa';
import { useStageAanwijzingEdit } from '@/composables/useStageAanwijzingEdit';
import { useStageAanwijzingProcess } from '@/composables/useStageAanwijzingProcess';
import { useStageAanwijzingView } from '@/composables/useStageAanwijzingView';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import {
  METODE_HINT,
  METODE_LABEL,
  STATUS_LABEL,
  evaluateCloseChecklist,
} from '../../../_shared/eprocAanwijzingStageConfig.js';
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

const MODULE_ID = 'procurement-process';

const { module } = useApi();
const { can, canModule } = useRbac(MODULE_ID);
const { openStageAanwijzingEdit } = useStageAanwijzingEdit(MODULE_ID);
const { openStageAanwijzingProcess } = useStageAanwijzingProcess(MODULE_ID);
const { openStageAanwijzingBa } = useStageAanwijzingBa(MODULE_ID);
const { openStageAanwijzingView } = useStageAanwijzingView(MODULE_ID);
const toast = useToast();
const swal = useSwal();
const { formatDate, formatUserFacingError } = useUtils();

/** Hasil aanwijzing_ringkas. */
const ringkas = ref(null);
const loading = ref(false);
const loadError = ref('');
/** Dialog batalkan meeting aktif. */
const showBatal = ref(false);
/** Alasan pembatalan (wajib). */
const batalAlasan = ref('');
/** Galat validasi/dialog batal. */
const batalError = ref('');

const aw = computed(() => ringkas.value?.aanwijzing ?? null);
const aksi = computed(() => ringkas.value?.aksi ?? {});
/** Riwayat meeting non-aktif (dibatalkan / selesai). */
const riwayat = computed(() => (Array.isArray(ringkas.value?.riwayat) ? ringkas.value.riwayat : []));
/** Bahan setup (materi). */
const bahan = computed(() => (Array.isArray(ringkas.value?.bahan) ? ringkas.value.bahan : []));
const kehadiran = computed(() => ringkas.value?.kehadiran ?? {});
const berkas = computed(() => ringkas.value?.berkas ?? {});
const tahapStatus = computed(() => String(ringkas.value?.tahap?.status || props.tahap?.status || 'pending'));
const metode = computed(() => aw.value?.metode || null);
/** Tahap sudah ditutup: kartu setup hilang, sesi hanya tampil di riwayat. */
const tahapDitutup = computed(() => tahapStatus.value === 'closed');
const metodeLabel = computed(() => (metode.value ? METODE_LABEL[metode.value] || metode.value : '—'));

/** Hambatan tutup yang ditampilkan sebagai peringatan; «jadwal belum diatur» sudah terlihat di kartu Setup. */
const closeBlockersTampil = computed(() =>
  (aksi.value.close_blockers || []).filter((b) => !String(b).startsWith('Jadwal aanwijzing belum diatur')),
);

const canOpenBtn = computed(() => aksi.value.can_open && can('tahap_buka'));
const canCloseBtn = computed(() => aksi.value.can_close && can('tahap_tutup'));
/** Ubah setup hanya sebelum sesi berlangsung. */
const canUbahBtn = computed(() => !!aksi.value.can_ubah);
/** Tandai selesai (tatap muka/daring) — syarat berita acara. */
const canTandaiSelesaiBtn = computed(() => !!aksi.value.can_tandai_selesai && can('aanwijzing_tandai_selesai'));
/** Berita acara hanya setelah sesi ditandai selesai. */
const canBuatBaBtn = computed(() => !!aksi.value.can_buat_ba && canModule('stage-aanwijzing-ba'));
/** Label tombol berita acara: buat, atau ubah bila sudah ada. */
const baBtnLabel = computed(() => ((berkas.value.berita_acara || 0) > 0 ? 'Ubah BA' : 'Buat BA'));
const canBatalBtn = computed(() => aksi.value.can_batal && can('aanwijzing_batal'));
const canBuatBaruBtn = computed(() => aksi.value.can_buat_baru && aksi.value.paket_aktif);
const canBukaProcess = computed(() => aksi.value.can_buka_process || (metode.value === 'hybrid' && !!aw.value?.ada));
/** Label tombol setup: ubah aktif, atau buat baru setelah batal. */
const setupBtnLabel = computed(() => {
  if (aw.value?.ada) return 'Ubah Setup';
  if (riwayat.value.length) return 'Buat Aanwijzing Baru';
  return 'Atur Setup';
});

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
    const res = await module(MODULE_ID, 'aanwijzing', 'ringkas', {
      paket_id: paketId,
      paket_tahap_id: tahapId,
    });
    ringkas.value = res?.result?.result ?? res?.result ?? res;
  } catch (e) {
    loadError.value = formatUserFacingError(e);
    ringkas.value = null;
  } finally {
    loading.value = false;
  }
}

// Lifecycle buka/tutup bersama semua tahap (tutup otomatis membuka tahap berikutnya).
const {
  busy,
  showAktual,
  showTutup,
  tahapNomor,
  tahapTotal,
  bukaBerikutnyaNama,
  onBuka,
  onTutup,
  onAktualConfirm,
  onTutupConfirm,
} = useTahapLifecycle({
  moduleId: MODULE_ID,
  getPaket: () => props.paket,
  getTahap: () => props.tahap,
  getTahapList: () => props.tahapList,
  sendKode: true,
  reload: loadRingkas,
  onChanged: () => emit('changed'),
});

/** Checklist tutup tahap (item wajib vs disarankan). */
const closeChecklist = computed(() => evaluateCloseChecklist(ringkas.value || {}));

/** Buka form setup (aktif) atau buat baru setelah batal. */
function openSetup() {
  openStageAanwijzingEdit({
    paket_id: props.paket?.paket_id,
    paket_tahap_id: props.tahap?.paket_tahap_id,
    paket_kode: props.paket?.paket_kode,
    paket_judul: props.paket?.paket_judul,
  });
}

/** Buka ruang kerja E-Aanwijzing. */
function openProcess() {
  openStageAanwijzingProcess({
    paket_id: props.paket?.paket_id,
    paket_tahap_id: props.tahap?.paket_tahap_id,
    paket_kode: props.paket?.paket_kode,
    paket_judul: props.paket?.paket_judul,
  });
}

/** Tandai sesi tatap muka/daring selesai (syarat berita acara). */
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
    const res = await module(MODULE_ID, 'aanwijzing', 'tandai_selesai', { aanwijzing_id: aw.value.aanwijzing_id });
    toast.success(res?.message || 'Sesi ditandai selesai.');
    emit('changed');
    await loadRingkas();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    busy.value = false;
  }
}

/** Buka dialog berita acara aanwijzing (modul stage-aanwijzing-ba; semua metode). */
function openBeritaAcara() {
  openStageAanwijzingBa({
    aanwijzing_id: aw.value?.aanwijzing_id,
    paket_id: props.paket?.paket_id,
    paket_tahap_id: props.tahap?.paket_tahap_id,
    paket_kode: props.paket?.paket_kode,
    paket_judul: props.paket?.paket_judul,
  });
}

/** Riwayat yang terlaksana (selesai) ditampilkan lengkap; yang dibatalkan tetap ringkas. */
function riwayatLengkap(r) {
  return r?.status === 'selesai';
}

/** Buka detail sesi (modal stage-aanwijzing-view) dari item riwayat. */
function openRiwayatView(r) {
  openStageAanwijzingView({
    aanwijzing_id: r?.aanwijzing_id,
    paket_id: props.paket?.paket_id,
    paket_tahap_id: props.tahap?.paket_tahap_id,
    paket_kode: props.paket?.paket_kode,
    paket_judul: props.paket?.paket_judul,
  });
}

/** Buka dialog batalkan meeting aktif. */
function onBatalOpen() {
  batalAlasan.value = '';
  batalError.value = '';
  showBatal.value = true;
}

/** Konfirmasi batalkan → meeting jadi riwayat; boleh buat baru. */
async function onBatalConfirm() {
  const alasan = String(batalAlasan.value || '').trim();
  if (!alasan) {
    batalError.value = 'Alasan pembatalan wajib diisi.';
    return;
  }
  busy.value = true;
  batalError.value = '';
  try {
    const res = await module(MODULE_ID, 'aanwijzing', 'batal', {
      paket_tahap_id: props.tahap?.paket_tahap_id,
      aanwijzing_id: aw.value?.aanwijzing_id,
      alasan,
    });
    toast.success(res?.message || 'Aanwijzing dibatalkan.');
    showBatal.value = false;
    emit('changed');
    await loadRingkas();
  } catch (e) {
    batalError.value = formatUserFacingError(e);
  } finally {
    busy.value = false;
  }
}

/** Muat ulang setelah setup form menyimpan. */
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
  window.addEventListener('fw:aanwijzing-saved', onSavedEvent);
});
onUnmounted(() => window.removeEventListener('fw:aanwijzing-saved', onSavedEvent));
</script>

<template>
  <div class="pp-pg-info">
    <div v-if="loading && !ringkas" class="pp-pg-info-loading"><ProgressSpinner style="width: 1.75rem; height: 1.75rem" /></div>
    <Message v-else-if="loadError" severity="error" :closable="false">{{ loadError }}</Message>

    <template v-else>
      <section class="pp-pg-info-hero" :class="{ 'pp-pg-info-hero--live': aw?.status === 'berlangsung' }">
        <div class="pp-pg-info-hero-text">
          <span class="pp-pg-info-eyebrow">Aanwijzing · {{ metodeLabel }} · Tahap {{ tahapStatus }}</span>
          <h3>
            <template v-if="aw?.ada">{{ STATUS_LABEL[aw.status] || aw.status || 'Terjadwal' }}</template>
            <template v-else-if="tahapDitutup">Tahap Aanwijzing telah ditutup</template>
            <template v-else-if="riwayat.length">Tidak ada aanwijzing aktif</template>
            <template v-else>Belum ada jadwal aanwijzing</template>
          </h3>
          <p>
            <template v-if="aw?.ada">
              <strong>{{ aw.nomor || 'Tanpa nomor' }}</strong>
              <span> · {{ tgl(aw.mulai) }} – {{ tgl(aw.selesai) }}</span>
            </template>
            <template v-else-if="tahapDitutup">
              Sesi aanwijzing tersimpan di <strong>Riwayat Aanwijzing</strong>; buka detailnya lewat tombol Lihat.
            </template>
            <template v-else-if="riwayat.length">
              Ada {{ riwayat.length }} riwayat. Buat jadwal pengganti lewat <strong>Buat Aanwijzing Baru</strong>.
            </template>
            <template v-else>Atur jadwal, metode (onsite / online / e-aanwijzing), dan lokasi lewat Setup.</template>
          </p>
          <p v-if="metode && METODE_HINT[metode]" class="pp-pg-info-muted">{{ METODE_HINT[metode] }}</p>
        </div>
        <div class="pp-pg-info-actions">
          <Button v-if="canOpenBtn" label="Buka Tahap" icon="pi pi-play" size="small" :loading="busy" @click="onBuka" />
          <Button v-if="canCloseBtn" label="Tutup Tahap" icon="pi pi-check" size="small" severity="success" :loading="busy" @click="onTutup(aksi.close_blockers || [])" />
          <TahapSummaryAction
            v-if="tahapDitutup"
            title="Aanwijzing"
            icon="pi pi-comments"
            :checklist="closeChecklist"
            :info="metodeLabel"
            :catatan="tahap.keterangan"
            :dibuka-pada="ringkas?.tahap?.dibuka_pada || tahap.dibuka_pada"
            :ditutup-pada="ringkas?.tahap?.ditutup_pada || tahap.ditutup_pada"
            :tahap-nomor="tahapNomor"
            :tahap-total="tahapTotal"
          />
        </div>
      </section>

      <Message v-if="!aksi.paket_aktif" severity="info" :closable="false">
        Tahap dapat dibuka setelah paket diumumkan.
      </Message>
      <Message v-else-if="aksi.open_blockers?.length && tahapStatus === 'pending'" severity="warn" :closable="false">
        {{ aksi.open_blockers.join(' ') }}
      </Message>
      <Message v-else-if="closeBlockersTampil.length && tahapStatus === 'ongoing'" severity="warn" :closable="false">
        {{ closeBlockersTampil.join(' ') }}
      </Message>

      <!-- Kartu setup aanwijzing (hasil form stage-aanwijzing-edit) -->
      <section v-if="!tahapDitutup" class="pp-pg-info-card pp-pg-setup-card" aria-label="Setup aanwijzing">
        <header class="pp-pg-info-card-head">
          <h4><i class="pi pi-calendar" aria-hidden="true"></i> Setup Aanwijzing</h4>
          <div class="pp-pg-info-actions">
            <Button
              v-if="(aw?.ada && canUbahBtn) || canBuatBaruBtn"
              :label="setupBtnLabel"
              :icon="aw?.ada ? 'pi pi-pencil' : 'pi pi-plus'"
              size="small"
              :outlined="!!aw?.ada"
              @click="openSetup"
            />
            <Button
              v-if="canBukaProcess"
              label="Buka E-Aanwijzing"
              icon="pi pi-desktop"
              size="small"
              @click="openProcess"
            />
            <Button
              v-if="canTandaiSelesaiBtn"
              label="Tandai Selesai"
              icon="pi pi-check-circle"
              size="small"
              severity="success"
              :loading="busy"
              @click="onTandaiSelesai"
            />
            <Button
              v-if="canBuatBaBtn"
              :label="baBtnLabel"
              icon="pi pi-file-edit"
              size="small"
              severity="success"
              outlined
              @click="openBeritaAcara"
            />
            <Button
              v-if="canBatalBtn"
              label="Batalkan"
              icon="pi pi-times"
              size="small"
              severity="danger"
              outlined
              :loading="busy"
              @click="onBatalOpen"
            />
          </div>
        </header>

        <div v-if="aw?.ada" class="pp-pg-setup-body">
          <div class="pp-pg-setup-badge-row">
            <span class="pp-pg-info-badge pp-pg-info-badge--ok">{{ STATUS_LABEL[aw.status] || aw.status || 'Terjadwal' }}</span>
            <span class="pp-pg-info-badge">{{ metodeLabel }}</span>
            <span v-if="aw.nomor" class="pp-pg-info-muted">{{ aw.nomor }}</span>
          </div>
          <dl class="pp-pg-setup-dl">
            <div>
              <dt>Jadwal acara</dt>
              <dd>{{ tgl(aw.mulai) }} – {{ tgl(aw.selesai) }}</dd>
            </div>
            <div v-if="metode === 'online'">
              <dt>Tautan meet</dt>
              <dd>
                <a v-if="aw.link" :href="aw.link" target="_blank" rel="noopener">{{ aw.link }}</a>
                <span v-else>—</span>
              </dd>
            </div>
            <template v-else-if="metode === 'offline'">
              <div>
                <dt>Lokasi</dt>
                <dd>{{ aw.lokasi || '—' }}</dd>
              </div>
              <div>
                <dt>Peta</dt>
                <dd>
                  <a v-if="aw.map_url" :href="aw.map_url" target="_blank" rel="noopener">Buka di Maps</a>
                  <span v-else>—</span>
                </dd>
              </div>
            </template>
            <div v-else-if="metode === 'hybrid'">
              <dt>Akses</dt>
              <dd>Ruang E-Aanwijzing (tombol di atas)</dd>
            </div>
            <div>
              <dt>PIC</dt>
              <dd>{{ aw.pic || '—' }}<template v-if="aw.pic_wa"> · {{ aw.pic_wa }}</template></dd>
            </div>
            <div>
              <dt>Aktual tahap</dt>
              <dd>
                Dibuka {{ tgl(ringkas?.tahap?.dibuka_pada) }}
                <span aria-hidden="true"> · </span>
                Ditutup {{ tgl(ringkas?.tahap?.ditutup_pada) }}
              </dd>
            </div>
            <div v-if="aw.keterangan" class="pp-pg-setup-dl-wide">
              <dt>Keterangan</dt>
              <dd>{{ aw.keterangan }}</dd>
            </div>
            <div v-if="aw.catatan" class="pp-pg-setup-dl-wide">
              <dt>Catatan</dt>
              <dd>{{ aw.catatan }}</dd>
            </div>
            <div v-if="bahan.length" class="pp-pg-setup-dl-wide">
              <dt>Bahan ({{ bahan.length }})</dt>
              <dd>
                <ul class="pp-pg-bahan-mini">
                  <li v-for="b in bahan" :key="b.aanwijzing_berkas_id">
                    <a v-if="b.url" :href="b.url" target="_blank" rel="noopener">{{ b.nama }}</a>
                    <span v-else>{{ b.nama }}</span>
                  </li>
                </ul>
              </dd>
            </div>
          </dl>
        </div>

        <div v-else class="pp-pg-info-empty">
          <span class="pp-pg-info-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
          <p v-if="riwayat.length">
            Tidak ada aanwijzing aktif. Riwayat sebelumnya tersimpan — buat aanwijzing baru bila jadwal diganti.
          </p>
          <p v-else>Belum ada setup. Atur metode (Onsite / Online / E-Aanwijzing), jadwal, lokasi, dan PIC.</p>
        </div>
      </section>

      <!-- Riwayat meeting yang dibatalkan / selesai -->
      <section v-if="riwayat.length" class="pp-pg-info-card pp-pg-riwayat-card" aria-label="Riwayat aanwijzing">
        <header class="pp-pg-info-card-head">
          <h4><i class="pi pi-history" aria-hidden="true"></i> Riwayat Aanwijzing</h4>
          <span class="pp-pg-info-muted">{{ riwayat.length }} entri</span>
        </header>
        <ul class="pp-pg-riwayat-list">
          <li v-for="r in riwayat" :key="r.aanwijzing_id" class="pp-pg-riwayat-item">
            <div class="pp-pg-setup-badge-row">
              <span
                class="pp-pg-info-badge"
                :class="{ 'pp-pg-info-badge--danger': r.status === 'dibatalkan', 'pp-pg-info-badge--ok': r.status === 'selesai' }"
              >
                {{ STATUS_LABEL[r.status] || r.status || '—' }}
              </span>
              <span v-if="r.metode" class="pp-pg-info-badge">{{ METODE_LABEL[r.metode] || r.metode }}</span>
              <span v-if="r.nomor" class="pp-pg-info-muted">{{ r.nomor }}</span>
              <Button
                v-if="canModule('stage-aanwijzing-view')"
                class="pp-pg-riwayat-view"
                label="Lihat"
                icon="pi pi-eye"
                size="small"
                severity="secondary"
                outlined
                :aria-label="`Lihat detail sesi aanwijzing ${r.nomor || ''}`"
                @click="openRiwayatView(r)"
              />
            </div>

            <!-- Terlaksana: data lengkap seperti kartu setup, tombol buka detail di bawah -->
            <template v-if="riwayatLengkap(r)">
              <dl class="pp-pg-setup-dl">
                <div>
                  <dt>Jadwal acara</dt>
                  <dd>{{ tgl(r.mulai) }} – {{ tgl(r.selesai) }}</dd>
                </div>
                <div v-if="r.metode === 'online'">
                  <dt>Tautan meet</dt>
                  <dd>
                    <a v-if="r.link" :href="r.link" target="_blank" rel="noopener">{{ r.link }}</a>
                    <span v-else>—</span>
                  </dd>
                </div>
                <template v-else-if="r.metode === 'offline'">
                  <div>
                    <dt>Lokasi</dt>
                    <dd>{{ r.lokasi || '—' }}</dd>
                  </div>
                  <div>
                    <dt>Peta</dt>
                    <dd>
                      <a v-if="r.map_url" :href="r.map_url" target="_blank" rel="noopener">Buka di Maps</a>
                      <span v-else>—</span>
                    </dd>
                  </div>
                </template>
                <div v-else-if="r.metode === 'hybrid'">
                  <dt>Akses</dt>
                  <dd>Ruang E-Aanwijzing</dd>
                </div>
                <div>
                  <dt>PIC</dt>
                  <dd>{{ r.pic || '—' }}<template v-if="r.pic_wa"> · {{ r.pic_wa }}</template></dd>
                </div>
                <div>
                  <dt>Kehadiran</dt>
                  <dd>
                    {{ r.kehadiran?.hadir || 0 }} / {{ r.kehadiran?.total || 0 }} hadir
                    <template v-if="r.berita_acara"> · {{ r.berita_acara }} berita acara</template>
                  </dd>
                </div>
                <div v-if="r.keterangan" class="pp-pg-setup-dl-wide">
                  <dt>Keterangan</dt>
                  <dd>{{ r.keterangan }}</dd>
                </div>
                <div v-if="r.catatan" class="pp-pg-setup-dl-wide">
                  <dt>Catatan</dt>
                  <dd>{{ r.catatan }}</dd>
                </div>
                <div v-if="r.bahan?.length" class="pp-pg-setup-dl-wide">
                  <dt>Bahan ({{ r.bahan.length }})</dt>
                  <dd>
                    <ul class="pp-pg-bahan-mini">
                      <li v-for="b in r.bahan" :key="b.aanwijzing_berkas_id">
                        <a v-if="b.url" :href="b.url" target="_blank" rel="noopener">{{ b.nama }}</a>
                        <span v-else>{{ b.nama }}</span>
                      </li>
                    </ul>
                  </dd>
                </div>
              </dl>
            </template>

            <template v-else>
              <p class="pp-pg-riwayat-meta">
                {{ tgl(r.mulai) }} – {{ tgl(r.selesai) }}
                <template v-if="r.lokasi"> · {{ r.lokasi }}</template>
              </p>
              <p v-if="r.status === 'dibatalkan'" class="pp-pg-riwayat-batal">
                Dibatalkan {{ tgl(r.dibatalkan_pada) }}
                <template v-if="r.dibatalkan_alasan"> — {{ r.dibatalkan_alasan }}</template>
              </p>
            </template>
          </li>
        </ul>
      </section>

      <section v-if="aw?.ada" class="pp-pg-info-kpi">
        <article>
          <span class="pp-pg-info-eyebrow">Kehadiran</span>
          <strong>{{ kehadiran.hadir || 0 }} / {{ kehadiran.total || 0 }}</strong>
          <span class="pp-pg-info-muted">{{ kehadiran.menunggu || 0 }} menunggu verifikasi</span>
        </article>
        <article>
          <span class="pp-pg-info-eyebrow">Berkas</span>
          <strong>{{ berkas.total || 0 }}</strong>
          <span class="pp-pg-info-muted">{{ berkas.berita_acara || 0 }} berita acara</span>
        </article>
        <article>
          <span class="pp-pg-info-eyebrow">Status acara</span>
          <strong>{{ STATUS_LABEL[aw.status] || aw.status || '—' }}</strong>
          <span class="pp-pg-info-muted">{{ metodeLabel }}</span>
        </article>
        <article>
          <span class="pp-pg-info-eyebrow">Tahap</span>
          <strong>{{ tahapStatus }}</strong>
          <span class="pp-pg-info-muted">Jadwal tahap {{ tgl(tahap?.mulai, 'DM3Y') }}</span>
        </article>
      </section>

      <p v-if="!tahapDitutup" class="pp-pg-info-note">
        Setup lewat kartu di atas (modal). Kehadiran, forum, dan berita acara dikelola di modul
        <strong>Aanwijzing</strong>. Checklist tahap dicek saat <strong>Tutup Tahap</strong>.
      </p>
    </template>

    <TahapAktualDialog
      v-model:visible="showAktual"
      mode="buka"
      tahap-nama="Aanwijzing"
      :jadwal-mulai="tahap?.mulai"
      :jadwal-selesai="tahap?.selesai"
      :loading="busy"
      @confirm="onAktualConfirm"
    />

    <TahapTutupDialog
      v-model:visible="showTutup"
      title="Aanwijzing"
      icon="pi pi-comments"
      :checklist="closeChecklist"
      :info="`Metode: ${metodeLabel}`"
      footer-note="Periksa BA bila wajib"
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
      title="Batalkan Aanwijzing"
      subtitle="Meeting aktif jadi riwayat; Anda bisa membuat aanwijzing baru."
      size="md"
    >
      <Message severity="warn" :closable="false" class="mb-3">
        Jadwal, kehadiran, dan berkas meeting ini tetap tersimpan sebagai riwayat, tetapi tidak lagi aktif.
      </Message>
      <label class="pp-pg-batal-label" for="pp-aanw-batal-alasan">Alasan pembatalan <span aria-hidden="true">*</span></label>
      <Textarea
        id="pp-aanw-batal-alasan"
        v-model="batalAlasan"
        rows="3"
        class="w-full"
        maxlength="1000"
        placeholder="Contoh: jadwal bentrok, lokasi berubah, diganti metode online…"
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
