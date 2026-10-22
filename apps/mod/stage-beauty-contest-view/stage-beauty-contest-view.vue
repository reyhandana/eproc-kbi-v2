<script setup>
/**
 * Detail sesi Beauty Contest (hanya baca), dibuka sebagai modal dari Riwayat Beauty Contest di kertas kerja:
 * informasi, jadwal, aktual, penyedia, kehadiran, penilaian, berkas, dan pratinjau berita acara.
 */
import { computed, onMounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import ProgressSpinner from 'primevue/progressspinner';
import Tag from 'primevue/tag';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import './stage-beauty-contest-view.css';

/** Payload openModule: beauty_contest_sesi_id (wajib) + paket_kode/paket_judul (informasi awal). */
const props = defineProps({
  payload: { type: Object, default: null },
});

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'stage-beauty-contest-view';

/** PDF contoh untuk simulasi pratinjau dokumen (aset statis; nanti diganti PDF berita acara sebenarnya). */
const PREVIEW_PDF_URL = `${String(import.meta.env.BASE_URL || '/').replace(/\/?$/, '/')}sample/berita-acara-simulasi.pdf`;

/** Label status sesi & nada warna Tag. */
const STATUS_LABEL = { dijadwalkan: 'Dijadwalkan', berlangsung: 'Berlangsung', selesai: 'Selesai', dibatalkan: 'Dibatalkan' };
const STATUS_SEVERITY = { dijadwalkan: 'info', berlangsung: 'warn', selesai: 'success', dibatalkan: 'danger' };
/** Label status kehadiran. */
const HADIR_LABEL = { hadir: 'Hadir', menunggu: 'Menunggu verifikasi', tidak_hadir: 'Tidak hadir', ditolak: 'Ditolak' };
/** Label jenis berkas. */
const JENIS_LABEL = { materi: 'Lampiran', lampiran: 'Lampiran', paparan: 'Bahan paparan', berita_acara: 'Berita acara', bukti: 'Bukti' };

// Dispatcher API, util tampilan, store modul
const { module } = useApi();
const { formatDate, formatUserFacingError } = useUtils();
const modulesStore = useModulesStore();

/** Hasil beauty_contest_get. */
const data = ref(null);
/** Sedang memuat. */
const loading = ref(false);
/** Galat muat halaman. */
const error = ref('');

/** Gabungkan prop + payload modal/tab store. */
function resolvePayload() {
  const fromProps = props.payload && typeof props.payload === 'object' ? { ...props.payload } : {};
  const fromModal =
    modulesStore.modal?.module_id === MODULE_ID && modulesStore.modal.payload && typeof modulesStore.modal.payload === 'object'
      ? { ...modulesStore.modal.payload }
      : {};
  return Object.assign({}, fromModal, fromProps);
}

/** Id sesi target. */
const sesiId = computed(() => String(resolvePayload().beauty_contest_sesi_id ?? '').trim());
/** Informasi sesi. */
const bc = computed(() => data.value?.sesi ?? {});
/** Kehadiran penyedia. */
const hadir = computed(() => data.value?.kehadiran ?? {});
/** Penilaian (skor/catatan). */
const nilai = computed(() => data.value?.penilaian ?? {});
/** Berkas sesi. */
const berkas = computed(() => data.value?.berkas ?? []);
/** Berita acara. */
const ba = computed(() => data.value?.ba ?? { ada: false });

/** Tanggal singkat; kosong → tanda strip. */
function tgl(v, fmt = 'DM3Y_JAM') {
  return v ? formatDate(v, fmt) : '—';
}

/** Durasi menit → "1 jam 30 menit". */
function durasi(menit) {
  if (menit == null) return '—';
  const j = Math.floor(menit / 60);
  const m = menit % 60;
  if (!j) return `${m} menit`;
  return m ? `${j} jam ${m} menit` : `${j} jam`;
}

/** Muat detail sesi. */
async function muat() {
  if (!sesiId.value) return;
  loading.value = true;
  error.value = '';
  try {
    const res = await module(MODULE_ID, 'beauty_contest', 'get', { beauty_contest_sesi_id: sesiId.value });
    data.value = res?.result?.result ?? res?.result ?? res;
  } catch (e) {
    error.value = formatUserFacingError(e);
    data.value = null;
  } finally {
    loading.value = false;
  }
}

/** Tutup modal (atau tab bila dibuka non-modal). */
function tutup() {
  if (modulesStore.modal?.visible === true && modulesStore.modal?.module_id === MODULE_ID) {
    modulesStore.closeModal();
    return;
  }
  const tabId = modulesStore.activeTab;
  if (tabId) modulesStore.closeTab(tabId);
}

onMounted(muat);
watch(sesiId, () => muat());
</script>

<template>
  <div class="module-stage-beauty-contest-view">
    <div class="sbv-page">
      <div v-if="loading && !data" class="sbv-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>

      <div v-else-if="!sesiId" class="sbv-empty-page">
        <i class="pi pi-eye" aria-hidden="true"></i>
        <p>Buka detail sesi dari Riwayat Beauty Contest di kertas kerja.</p>
      </div>

      <AppPageAlert v-else-if="error">{{ error }}</AppPageAlert>

      <template v-else-if="data">
        <p class="sbv-sub">
          {{ data.paket?.kode || '—' }}
          <span aria-hidden="true"> · </span>
          {{ data.paket?.judul || '—' }}
          <Tag :value="STATUS_LABEL[bc.status] || bc.status || '—'" :severity="STATUS_SEVERITY[bc.status] || 'secondary'" />
        </p>

        <div class="sbv-layout">
          <!-- Kolom kiri: data sesi -->
          <div class="sbv-left">
            <div class="sbv-cols">
              <!-- Informasi -->
              <section class="sbv-card">
                <h4><i class="pi pi-info-circle" aria-hidden="true"></i> Informasi Sesi</h4>
                <dl class="sbv-dl">
                  <div><dt>Nomor</dt><dd>{{ bc.nomor || '—' }}</dd></div>
                  <div><dt>Penyedia</dt><dd>{{ data.vendor?.nama || '—' }}</dd></div>
                  <div><dt>Metode</dt><dd>{{ bc.metode_label || '—' }}</dd></div>
                  <div v-if="bc.link">
                    <dt>Tautan meet</dt>
                    <dd><a :href="bc.link" target="_blank" rel="noopener">{{ bc.link }}</a></dd>
                  </div>
                  <div v-if="bc.lokasi"><dt>Lokasi</dt><dd>{{ bc.lokasi }}</dd></div>
                  <div v-if="bc.map_url"><dt>Peta</dt><dd><a :href="bc.map_url" target="_blank" rel="noopener">Buka di Maps</a></dd></div>
                  <div><dt>PIC</dt><dd>{{ bc.pic || '—' }}<template v-if="bc.pic_wa"> · {{ bc.pic_wa }}</template></dd></div>
                  <div v-if="bc.keterangan" class="sbv-wide"><dt>Keterangan</dt><dd>{{ bc.keterangan }}</dd></div>
                  <div v-if="bc.catatan" class="sbv-wide"><dt>Catatan</dt><dd>{{ bc.catatan }}</dd></div>
                  <div v-if="bc.status === 'dibatalkan'" class="sbv-wide sbv-danger">
                    <dt>Dibatalkan</dt>
                    <dd>{{ tgl(bc.dibatalkan_pada) }}<template v-if="bc.dibatalkan_alasan"> — {{ bc.dibatalkan_alasan }}</template></dd>
                  </div>
                </dl>
              </section>

              <!-- Jadwal + Aktual -->
              <section class="sbv-card">
                <h4><i class="pi pi-calendar" aria-hidden="true"></i> Jadwal dan Aktual</h4>
                <dl class="sbv-dl">
                  <div class="sbv-wide"><dt>Jadwal</dt><dd>{{ tgl(data.jadwal?.mulai) }} – {{ tgl(data.jadwal?.selesai) }}</dd></div>
                  <div><dt>Sesi dimulai</dt><dd>{{ tgl(data.aktual?.dimulai_pada) }}</dd></div>
                  <div><dt>Sesi selesai</dt><dd>{{ tgl(data.aktual?.diselesaikan_pada) }}</dd></div>
                  <div><dt>Durasi</dt><dd>{{ durasi(data.aktual?.durasi_menit) }}</dd></div>
                </dl>
              </section>
            </div>

            <!-- Kehadiran -->
            <section class="sbv-card">
              <h4><i class="pi pi-users" aria-hidden="true"></i> Kehadiran Penyedia</h4>
              <dl class="sbv-dl">
                <div><dt>Status</dt><dd>{{ HADIR_LABEL[hadir.status] || 'Belum presensi' }}</dd></div>
                <div><dt>Waktu</dt><dd>{{ tgl(hadir.waktu) }}</dd></div>
                <div v-if="hadir.keterangan" class="sbv-wide"><dt>Keterangan</dt><dd>{{ hadir.keterangan }}</dd></div>
                <div v-if="hadir.alasan" class="sbv-wide"><dt>Alasan verifikasi</dt><dd>{{ hadir.alasan }}</dd></div>
                <div v-if="hadir.bukti_url" class="sbv-wide">
                  <dt>Bukti</dt>
                  <dd><a :href="hadir.bukti_url" target="_blank" rel="noopener">Lihat bukti kehadiran</a></dd>
                </div>
              </dl>
            </section>

            <!-- Penilaian -->
            <section class="sbv-card">
              <h4><i class="pi pi-star" aria-hidden="true"></i> Penilaian</h4>
              <dl class="sbv-dl">
                <div><dt>Skor</dt><dd>{{ nilai.skor ?? '—' }}</dd></div>
                <div><dt>Jadwal presentasi</dt><dd>{{ tgl(nilai.jadwal) }}</dd></div>
                <div class="sbv-wide"><dt>Catatan penilaian</dt><dd>{{ nilai.catatan || '—' }}</dd></div>
              </dl>
            </section>

            <!-- Berkas -->
            <section class="sbv-card">
              <h4>
                <i class="pi pi-folder-open" aria-hidden="true"></i> Berkas
                <span class="sbv-count">{{ berkas.length }} berkas</span>
              </h4>
              <div v-if="berkas.length" class="sbv-table-wrap">
                <table class="sbv-table">
                  <thead>
                    <tr><th style="width: 3rem">No</th><th>Nama</th><th>Jenis</th><th>Diunggah</th></tr>
                  </thead>
                  <tbody>
                    <tr v-for="(f, i) in berkas" :key="f.id">
                      <td class="sbv-c">{{ i + 1 }}</td>
                      <td><a v-if="f.url" :href="f.url" target="_blank" rel="noopener">{{ f.nama }}</a><template v-else>{{ f.nama }}</template></td>
                      <td>{{ JENIS_LABEL[f.jenis] || f.jenis }}</td>
                      <td>{{ tgl(f.dibuat_pada) }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p v-else class="sbv-muted">Belum ada berkas.</p>
            </section>
          </div>

          <!-- Kolom kanan: pratinjau dokumen langsung (simulasi PDF) -->
          <aside class="sbv-right" aria-label="Pratinjau dokumen berita acara">
            <header class="sbv-preview-head">
              <h4>
                <i class="pi pi-file-pdf" aria-hidden="true"></i> Pratinjau Dokumen
                <Tag value="Simulasi PDF" severity="secondary" />
              </h4>
              <div class="sbv-preview-actions">
                <a class="p-button p-component p-button-sm p-button-outlined" :href="PREVIEW_PDF_URL" target="_blank" rel="noopener">
                  <i class="pi pi-external-link" aria-hidden="true"></i> Buka
                </a>
                <a v-if="ba.ada && ba.url" class="p-button p-component p-button-sm p-button-outlined" :href="ba.url" target="_blank" rel="noopener" download>
                  <i class="pi pi-download" aria-hidden="true"></i> Unduh (.docx)
                </a>
              </div>
            </header>
            <iframe class="sbv-preview-frame" :src="`${PREVIEW_PDF_URL}#view=FitH`" title="Pratinjau berita acara (PDF)"></iframe>
          </aside>
        </div>
      </template>
    </div>

    <footer class="sbv-footer">
      <Button label="Tutup" severity="secondary" outlined size="small" @click="tutup" />
    </footer>
  </div>
</template>
