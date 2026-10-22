<script setup>
/**
 * Detail sesi Aanwijzing (hanya baca), dibuka sebagai modal dari Riwayat Aanwijzing di kertas kerja:
 * informasi, jadwal, aktual, undangan, peserta hadir, dan pratinjau berita acara.
 */
import { computed, onMounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import ProgressSpinner from 'primevue/progressspinner';
import Tag from 'primevue/tag';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import './stage-aanwijzing-view.css';

/** Payload openModule: aanwijzing_id (wajib) + paket_kode/paket_judul (informasi awal). */
const props = defineProps({
  payload: { type: Object, default: null },
});

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'stage-aanwijzing-view';

/** PDF contoh untuk simulasi pratinjau dokumen (aset statis; nanti diganti PDF berita acara sebenarnya). */
const PREVIEW_PDF_URL = `${String(import.meta.env.BASE_URL || '/').replace(/\/?$/, '/')}sample/berita-acara-simulasi.pdf`;

/** Label status aanwijzing & nada warna Tag. */
const STATUS_LABEL = { dijadwalkan: 'Dijadwalkan', berlangsung: 'Berlangsung', selesai: 'Selesai', dibatalkan: 'Dibatalkan' };
const STATUS_SEVERITY = { dijadwalkan: 'info', berlangsung: 'warn', selesai: 'success', dibatalkan: 'danger' };
/** Label status kehadiran. */
const HADIR_LABEL = { hadir: 'Hadir', menunggu: 'Menunggu verifikasi', tidak_hadir: 'Tidak hadir', ditolak: 'Ditolak' };

// Dispatcher API, util tampilan, store modul
const { module } = useApi();
const { formatDate, formatUserFacingError } = useUtils();
const modulesStore = useModulesStore();

/** Hasil view_get. */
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

/** Id aanwijzing target. */
const aanwijzingId = computed(() => String(resolvePayload().aanwijzing_id ?? '').trim());
const aw = computed(() => data.value?.aanwijzing ?? {});
const sesi = computed(() => data.value?.aktual?.sesi ?? []);
const undangan = computed(() => data.value?.undangan ?? []);
const hadir = computed(() => data.value?.peserta_hadir ?? []);
const kehadiran = computed(() => data.value?.kehadiran ?? { total: 0, hadir: 0, menunggu: 0, tidak_hadir: 0 });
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
  if (!aanwijzingId.value) return;
  loading.value = true;
  error.value = '';
  try {
    const res = await module(MODULE_ID, 'view', 'get', { aanwijzing_id: aanwijzingId.value });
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
watch(aanwijzingId, () => muat());
</script>

<template>
  <div class="module-stage-aanwijzing-view">
    <div class="sav-page">
      <div v-if="loading && !data" class="sav-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>

      <div v-else-if="!aanwijzingId" class="sav-empty-page">
        <i class="pi pi-eye" aria-hidden="true"></i>
        <p>Buka detail sesi dari Riwayat Aanwijzing di kertas kerja.</p>
      </div>

      <AppPageAlert v-else-if="error">{{ error }}</AppPageAlert>

      <template v-else-if="data">
        <p class="sav-sub">
          {{ data.paket?.kode || '—' }}
          <span aria-hidden="true"> · </span>
          {{ data.paket?.judul || '—' }}
          <Tag :value="STATUS_LABEL[aw.status] || aw.status || '—'" :severity="STATUS_SEVERITY[aw.status] || 'secondary'" />
        </p>

        <div class="sav-layout">
        <!-- Kolom kiri: data sesi -->
        <div class="sav-left">
        <div class="sav-cols">
          <!-- Informasi -->
          <section class="sav-card">
            <h4><i class="pi pi-info-circle" aria-hidden="true"></i> Informasi Aanwijzing</h4>
            <dl class="sav-dl">
              <div><dt>Nomor</dt><dd>{{ aw.nomor || '—' }}</dd></div>
              <div><dt>Metode</dt><dd>{{ aw.metode_label || '—' }}</dd></div>
              <div v-if="aw.metode === 'online'">
                <dt>Tautan meet</dt>
                <dd><a v-if="aw.link" :href="aw.link" target="_blank" rel="noopener">{{ aw.link }}</a><template v-else>—</template></dd>
              </div>
              <template v-else-if="aw.metode === 'offline'">
                <div><dt>Lokasi</dt><dd>{{ aw.lokasi || '—' }}</dd></div>
                <div v-if="aw.map_url"><dt>Peta</dt><dd><a :href="aw.map_url" target="_blank" rel="noopener">Buka di Maps</a></dd></div>
              </template>
              <div><dt>PIC</dt><dd>{{ aw.pic || '—' }}<template v-if="aw.pic_wa"> · {{ aw.pic_wa }}</template></dd></div>
              <div v-if="aw.keterangan" class="sav-wide"><dt>Keterangan</dt><dd>{{ aw.keterangan }}</dd></div>
              <div v-if="aw.catatan" class="sav-wide"><dt>Catatan</dt><dd>{{ aw.catatan }}</dd></div>
              <div v-if="aw.status === 'dibatalkan'" class="sav-wide sav-danger">
                <dt>Dibatalkan</dt>
                <dd>{{ tgl(aw.dibatalkan_pada) }}<template v-if="aw.dibatalkan_alasan"> — {{ aw.dibatalkan_alasan }}</template></dd>
              </div>
            </dl>
          </section>

          <!-- Jadwal + Aktual -->
          <section class="sav-card">
            <h4><i class="pi pi-calendar" aria-hidden="true"></i> Jadwal dan Aktual</h4>
            <dl class="sav-dl">
              <div class="sav-wide"><dt>Jadwal</dt><dd>{{ tgl(data.jadwal?.mulai) }} – {{ tgl(data.jadwal?.selesai) }}</dd></div>
              <div><dt>Tahap dibuka</dt><dd>{{ tgl(data.aktual?.tahap_dibuka_pada) }}</dd></div>
              <div><dt>Tahap ditutup</dt><dd>{{ tgl(data.aktual?.tahap_ditutup_pada) }}</dd></div>
            </dl>
            <template v-if="sesi.length">
              <h5 class="sav-subtitle">Sesi E-Aanwijzing</h5>
              <ol class="sav-sesi">
                <li v-for="(s, i) in sesi" :key="i">
                  <strong>Sesi {{ i + 1 }}</strong>
                  <span>{{ tgl(s.dibuka_pada) }} – {{ s.ditutup_pada ? tgl(s.ditutup_pada) : 'berjalan' }}</span>
                  <small>
                    {{ durasi(s.durasi_menit) }}
                    <template v-if="s.dibuka_oleh"> · dibuka {{ s.dibuka_oleh }}</template>
                    <template v-if="s.ditutup_oleh"> · ditutup {{ s.ditutup_oleh }}</template>
                  </small>
                </li>
              </ol>
            </template>
          </section>
        </div>

        <!-- Undangan -->
        <section class="sav-card">
          <h4>
            <i class="pi pi-send" aria-hidden="true"></i> Undangan
            <span class="sav-count">{{ undangan.length }} penyedia</span>
          </h4>
          <div v-if="undangan.length" class="sav-table-wrap">
            <table class="sav-table">
              <thead>
                <tr><th style="width: 3rem">No</th><th>Penyedia</th><th>NIB</th><th>Diundang pada</th></tr>
              </thead>
              <tbody>
                <tr v-for="(u, i) in undangan" :key="u.vendor_id">
                  <td class="sav-c">{{ i + 1 }}</td>
                  <td>{{ u.nama }}</td>
                  <td>{{ u.nib || '—' }}</td>
                  <td>{{ tgl(u.diundang_pada) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-else class="sav-muted">Belum ada penyedia yang diundang.</p>
        </section>

        <!-- Peserta hadir -->
        <section class="sav-card">
          <h4>
            <i class="pi pi-users" aria-hidden="true"></i> Peserta Hadir
            <span class="sav-count">{{ kehadiran.hadir }} dari {{ kehadiran.total }} hadir</span>
          </h4>
          <div v-if="hadir.length" class="sav-table-wrap">
            <table class="sav-table">
              <thead>
                <tr><th style="width: 3rem">No</th><th>Penyedia</th><th>Waktu hadir</th><th>Keterangan</th></tr>
              </thead>
              <tbody>
                <tr v-for="(h, i) in hadir" :key="h.vendor_id">
                  <td class="sav-c">{{ i + 1 }}</td>
                  <td>{{ h.nama }}</td>
                  <td>{{ tgl(h.waktu) }}</td>
                  <td>{{ h.keterangan || HADIR_LABEL.hadir }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-else class="sav-muted">Belum ada peserta yang tercatat hadir.</p>
          <p v-if="kehadiran.menunggu || kehadiran.tidak_hadir" class="sav-muted sav-foot">
            <template v-if="kehadiran.menunggu">{{ kehadiran.menunggu }} menunggu verifikasi</template>
            <template v-if="kehadiran.menunggu && kehadiran.tidak_hadir"> · </template>
            <template v-if="kehadiran.tidak_hadir">{{ kehadiran.tidak_hadir }} tidak hadir</template>
          </p>
        </section>

        </div>

        <!-- Kolom kanan: pratinjau dokumen langsung (simulasi PDF) -->
        <aside class="sav-right" aria-label="Pratinjau dokumen berita acara">
          <header class="sav-preview-head">
            <h4>
              <i class="pi pi-file-pdf" aria-hidden="true"></i> Pratinjau Dokumen
              <Tag value="Simulasi PDF" severity="secondary" />
            </h4>
            <div class="sav-preview-actions">
              <a class="p-button p-component p-button-sm p-button-outlined" :href="PREVIEW_PDF_URL" target="_blank" rel="noopener">
                <i class="pi pi-external-link" aria-hidden="true"></i> Buka
              </a>
              <a v-if="ba.ada && ba.url" class="p-button p-component p-button-sm p-button-outlined" :href="ba.url" target="_blank" rel="noopener" download>
                <i class="pi pi-download" aria-hidden="true"></i> Unduh (.docx)
              </a>
            </div>
          </header>
          <iframe class="sav-preview-frame" :src="`${PREVIEW_PDF_URL}#view=FitH`" title="Pratinjau berita acara (PDF)"></iframe>
        </aside>
        </div>
      </template>
    </div>

    <footer class="sav-footer">
      <Button label="Tutup" severity="secondary" outlined size="small" @click="tutup" />
    </footer>
  </div>
</template>
