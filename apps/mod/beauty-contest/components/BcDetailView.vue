<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import './beauty-contest-dialog.css';
import RefStatusTag from './RefStatusTag.vue';
import BcBerkasDialog from './BcBerkasDialog.vue';
import BcPresensiFormDialog from './BcPresensiFormDialog.vue';
import BcSesiFormDialog from './BcSesiFormDialog.vue';
import BcSkorDialog from './BcSkorDialog.vue';
import BcVerifikasiDialog from './BcVerifikasiDialog.vue';
import { BERKAS_LABEL, METODE_LABEL, PRESENSI_TONE, STATUS_LABEL, pesertaToCsv, presensiLabel } from './bcStatus.js';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** paket_tahap_id tahap beauty contest yang dibuka. */
  paketTahapId: { type: String, required: true },
  /** Grup menu + label breadcrumb dari metadata fw_modules. */
  breadcrumbGroup: { type: String, default: '' },
  breadcrumbCurrent: { type: String, default: '' },
  /** Buka dialog jadwal otomatis setelah data termuat (aksi "Atur jadwal" dari daftar). */
  autoOpenJadwal: { type: Boolean, default: false },
});
const emit = defineEmits(['back', 'changed']);

// ============================================================
// COMPOSABLES & PEMETAAN ENDPOINT
// ============================================================
// Dispatcher API + RBAC + toast + konfirmasi + formatter
const { module, moduleWithFiles } = useApi();
const { can } = useRbac(props.moduleId);
/** Klien API modul ini: semua aksi = option `beauty_contest` (action_id beauty_contest_{aksi}). */
const stageApi = {
  call: (action, payload = {}) => module(props.moduleId, 'beauty_contest', action, { ...payload, paket_tahap_id: payload.paket_tahap_id ?? props.paketTahapId }),
  upload: (action, payload = {}, files = {}) => moduleWithFiles(props.moduleId, 'beauty_contest', action, { ...payload, paket_tahap_id: payload.paket_tahap_id ?? props.paketTahapId }, files),
};
const toast = useToast();
const { confirm } = useSwal();
const { formatDate, formatUserFacingError } = useUtils();

/** Pemetaan aksi → [option, action, hak RBAC] untuk panel tahap. */
const EP = {
      get: ['beauty_contest', 'get', 'beauty_contest_get'],
      upsert: ['beauty_contest', 'upsert', 'beauty_contest_upsert'],
      presensi: ['beauty_contest', 'presensi_set', 'beauty_contest_presensi_set'],
      verifikasi: ['beauty_contest', 'presensi_verifikasi', 'beauty_contest_presensi_verifikasi'],
      skor: ['beauty_contest', 'skor_set', 'beauty_contest_skor_set'],
      upload: ['beauty_contest', 'berkas_upload', 'beauty_contest_berkas_upload'],
      hapus: ['beauty_contest', 'berkas_delete', 'beauty_contest_berkas_delete'],
    };

/** Panggil endpoint berdasarkan kunci pemetaan. */
function call(key, payload) {
  return stageApi.call(EP[key][1], payload);
}

/** Cek hak RBAC berdasarkan kunci pemetaan. */
function allowed(key) {
  return can(EP[key][2]);
}

// ============================================================
// STATE
// ============================================================
/** Dialog jadwal otomatis sudah dibuka sekali (hindari muncul lagi saat muat ulang). */
const opened = ref(false);
/** Tab dalam aktif: detail | hadir | berkas. */
const tab = ref('detail');
/** Hasil sesi get. */
const data = ref(null);
/** Spinner muat + galat muat. */
const loading = ref(true);
const loadError = ref('');
/** Sedang menyimpan / mengunggah bukti. */
const saving = ref(false);
const uploadingBukti = ref(false);
/** Dialog aktif + galat di dalam dialog. */
const dlg = reactive({ jadwal: false, presensi: false, verifikasi: false, skor: false, berkas: false, error: '' });
/** Baris peserta yang sedang dikerjakan. */
const activeRow = ref(null);
/** Referensi dialog presensi (menerima URL bukti). */
const presensiRef = ref(null);

/** Tab dalam yang tersedia. */
const TABS = [
  { id: 'detail', label: 'Detail', icon: 'pi pi-info-circle' },
  { id: 'hadir', label: 'Daftar Hadir', icon: 'pi pi-list-check' },
  { id: 'berkas', label: 'Berita Acara', icon: 'pi pi-paperclip' },
];

// ============================================================
// COMPUTED
// ============================================================
/** Ringkas paket (judul, kode, status) dari server. */
const paket = computed(() => data.value?.paket ?? null);
/** Paket sudah diumumkan dan belum selesai/dibatalkan. */
const paketAktif = computed(() => ['published', 'berjalan', 'evaluasi'].includes(String(paket.value?.paket_status ?? '')));
/** Sesi (null = belum disetup). */
const sesi = computed(() => data.value?.sesi ?? null);
/** Sesi selesai → hanya baca. */
const selesai = computed(() => sesi.value?.sesi_status === 'selesai');
/** Panitia boleh mengatur jadwal. */
const canSetup = computed(() => allowed('upsert'));
/** Penyedia boleh kirim kehadiran tetapi bukan memverifikasi. */
const isVendorLike = computed(() => allowed('presensi') && !allowed('verifikasi'));
/** Jumlah hadir terverifikasi. */
const hadirCount = computed(() => (data.value?.peserta ?? []).filter((r) => r.status === 'hadir').length);

// ============================================================
// HELPERS
// ============================================================
/** Tanggal+jam atau strip. */
function tglJam(v) {
  return v ? formatDate(v, 'HARI_DMY_JAM') : '—';
}

/** Teks kosong → strip. */
function dash(v) {
  const s = v == null ? '' : String(v).trim();
  return s || '—';
}

/** Payload result dari respons dispatcher. */
function unwrap(res) {
  return res?.result?.result ?? res?.result;
}

// ============================================================
// HANDLERS
// ============================================================
/** Muat detail sesi tahap ini. */
async function load() {
  loadError.value = '';
  try {
    data.value = unwrap(await call('get', { paket_tahap_id: props.paketTahapId }));
    if (props.autoOpenJadwal && !opened.value && canSetup.value && paketAktif.value && !selesai.value) {
      opened.value = true;
      openJadwal();
    }
  } catch (e) {
    loadError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Jalankan aksi lalu muat ulang; galat tampil di dialog bila `closeKey`. */
async function run(key, payload, okText, closeKey) {
  saving.value = true;
  dlg.error = '';
  try {
    const res = await call(key, payload);
    toast.success(res?.message || okText);
    if (closeKey) dlg[closeKey] = false;
    await load();
    emit('changed');
    return true;
  } catch (e) {
    const msg = formatUserFacingError(e);
    if (closeKey) dlg.error = msg;
    else toast.error(msg);
    return false;
  } finally {
    saving.value = false;
  }
}

/** Buka dialog jadwal. */
function openJadwal() {
  dlg.error = '';
  dlg.jadwal = true;
}

/** Simpan jadwal & acara. */
async function saveJadwal(values) {
  await run('upsert', { paket_tahap_id: props.paketTahapId, ...values }, 'Beauty contest disimpan', 'jadwal');
}

/** Buka dialog kirim kehadiran (penyedia). */
function openPresensi(row) {
  activeRow.value = row;
  dlg.error = '';
  dlg.presensi = true;
}

/** Unggah bukti kehadiran lalu teruskan URL ke dialog. */
async function uploadBukti(file) {
  uploadingBukti.value = true;
  try {
    const [, a] = EP.upload;
    const res = await stageApi.upload(a, { beauty_contest_sesi_id: sesi.value.beauty_contest_sesi_id, untuk: 'bukti' }, { file });
    presensiRef.value?.setBukti(String(unwrap(res)?.url ?? ''), file.size);
  } catch (e) {
    dlg.error = formatUserFacingError(e);
  } finally {
    uploadingBukti.value = false;
  }
}

/** Simpan kehadiran penyedia. */
async function savePresensi(values) {
  await run('presensi', { beauty_contest_sesi_id: sesi.value.beauty_contest_sesi_id, vendor_id: activeRow.value?.vendor_id, ...values }, 'Kehadiran terkirim', 'presensi');
}

/** Buka dialog verifikasi kehadiran. */
function openVerifikasi(row) {
  activeRow.value = row;
  dlg.error = '';
  dlg.verifikasi = true;
}

/** Simpan hasil verifikasi. */
async function saveVerifikasi(values) {
  await run('verifikasi', { beauty_contest_id: activeRow.value.beauty_contest_id, ...values }, 'Verifikasi disimpan', 'verifikasi');
}

/** Buka dialog penilaian. */
function openSkor(row) {
  activeRow.value = row;
  dlg.error = '';
  dlg.skor = true;
}

/** Simpan penilaian. */
async function saveSkor(values) {
  await run('skor', { beauty_contest_id: activeRow.value.beauty_contest_id || '', beauty_contest_sesi_id: sesi.value.beauty_contest_sesi_id, vendor_id: activeRow.value.vendor_id, ...values }, 'Penilaian disimpan', 'skor');
}

/** Unggah berkas sesi. */
async function saveBerkas({ file, jenis, nama }) {
  saving.value = true;
  dlg.error = '';
  try {
    const [, a] = EP.upload;
    const res = await stageApi.upload(a, { beauty_contest_sesi_id: sesi.value.beauty_contest_sesi_id, jenis, nama }, { file });
    toast.success(res?.message || 'Berkas ditambahkan');
    dlg.berkas = false;
    await load();
  } catch (e) {
    dlg.error = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Hapus berkas setelah konfirmasi. */
async function removeBerkas(b) {
  const ok = await confirm('Hapus berkas?', b.berkas_nama, 'Ya, hapus');
  if (!ok) return;
  await run('hapus', { beauty_contest_berkas_id: b.beauty_contest_berkas_id }, 'Berkas dihapus');
}

/** Ekspor daftar peserta ke CSV. */
function exportPeserta() {
  const blob = new Blob([pesertaToCsv(data.value?.peserta ?? [])], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'peserta-beauty-contest.csv';
  a.click();
  URL.revokeObjectURL(a.href);
}

// ============================================================
// LIFECYCLE
// ============================================================
onMounted(load);
watch(() => props.paketTahapId, () => {
  loading.value = true;
  load();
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
      <strong>Detail Beauty Contest</strong>
    </nav>

    <!-- ── Hero ── -->
    <section v-if="paket" class="pl-d-card pl-d-hero">
      <div class="pl-d-hero-main">
        <span class="pl-d-hero-icon"><i class="pi pi-star" aria-hidden="true"></i></span>
        <div class="min-w-0">
          <h1 class="pl-d-title">{{ paket.paket_judul }}</h1>
          <p v-if="paket.paket_kode" class="pl-d-kode">{{ paket.paket_kode }}</p>
          <p class="pl-d-sub">Beauty Contest{{ sesi?.sesi_nomor ? ` • ${sesi.sesi_nomor}` : '' }}</p>
          <RefStatusTag :status="sesi?.sesi_status ?? null" />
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

    <!-- ── Belum disetup ── -->
    <div v-else-if="!sesi" class="aw-empty">
      <i class="pi pi-calendar-plus" aria-hidden="true"></i>
      <strong>Jadwal beauty contest belum dibuat</strong>
      <p class="pd-empty">Atur waktu, tempat, dan kontak pelaksanaan beauty contest terlebih dahulu.</p>
      <Button v-if="canSetup && paketAktif" label="Setup Beauty Contest" icon="pi pi-calendar-plus" size="small" @click="openJadwal" />
      <p v-else-if="canSetup" class="pd-empty">Jadwal dapat dibuat setelah paket diumumkan.</p>
    </div>

    <template v-else>
      <!-- ── Tab dalam ── -->
      <div class="aw-tabs" role="tablist" aria-label="Beauty contest">
        <button v-for="t in TABS" :key="t.id" type="button" role="tab" class="aw-tab" :class="{ 'aw-tab--active': tab === t.id }" :aria-selected="tab === t.id" @click="tab = t.id">
          <i :class="t.icon" aria-hidden="true"></i>{{ t.label }}
        </button>
      </div>

      <!-- ── Detail ── -->
      <div v-show="tab === 'detail'">
        <div class="pd-panel-head">
          <p class="pd-sub" style="margin: 0">Scheduled Beauty Contest {{ sesi.sesi_nomor ? `· ${sesi.sesi_nomor}` : '' }}</p>
          <Button v-if="canSetup && !selesai" label="Ubah Jadwal" icon="pi pi-pencil" severity="secondary" outlined size="small" @click="openJadwal" />
        </div>
        <dl class="pl-d-dl">
          <dt>Status</dt><dd>{{ STATUS_LABEL[sesi.sesi_status] || dash(sesi.sesi_status) }}</dd>
          <dt>Waktu</dt><dd>{{ tglJam(sesi.sesi_mulai) }}<template v-if="sesi.sesi_selesai"> – {{ tglJam(sesi.sesi_selesai) }}</template></dd>
          <dt>Metode</dt><dd>{{ METODE_LABEL[sesi.sesi_metode] || dash(sesi.sesi_metode) }}</dd>
          <dt>Tempat</dt><dd>{{ dash(sesi.sesi_lokasi) }}</dd>
          <dt>PIC</dt><dd>{{ dash(sesi.sesi_pic) }}<template v-if="sesi.sesi_pic_wa"> · {{ sesi.sesi_pic_wa }}</template></dd>
          <dt>Deskripsi</dt><dd>{{ dash(sesi.sesi_keterangan) }}</dd>
          <dt>Catatan</dt><dd>{{ dash(sesi.sesi_catatan) }}</dd>
        </dl>
      </div>

      <!-- ── Daftar hadir ── -->
      <div v-show="tab === 'hadir'">
        <div class="pd-panel-head">
          <p class="pd-sub" style="margin: 0">{{ hadirCount }} dari {{ data.peserta.length }} penyedia terverifikasi hadir</p>
          <Button label="Ekspor" icon="pi pi-download" severity="secondary" outlined size="small" :disabled="!data.peserta.length" @click="exportPeserta" />
        </div>
        <p v-if="!data.peserta.length" class="pd-empty">Belum ada penyedia yang diundang atau mendaftar pada paket ini.</p>
        <div v-else class="pl-table-scroll">
          <table class="pd-table">
            <thead><tr><th>Penyedia</th><th>NIB</th><th>Status</th><th>Keterangan</th><th>Bukti</th><th>Skor</th><th></th></tr></thead>
            <tbody>
              <tr v-for="r in data.peserta" :key="r.vendor_id">
                <td>{{ r.vendor_nama }}<div class="pd-empty">{{ dash(r.vendor_alamat) }}</div></td>
                <td>{{ dash(r.vendor_nib) }}</td>
                <td><span class="drc-status-tag" :class="`drc-status-tag--${PRESENSI_TONE[r.status] || 'inactive'}`">{{ presensiLabel(r.waktu ? r.status : null) }}</span><div v-if="r.alasan" class="pd-empty">{{ r.alasan }}</div></td>
                <td>{{ dash(r.keterangan) }}</td>
                <td><a v-if="r.bukti_url" :href="r.bukti_url" target="_blank" rel="noopener">Lihat</a><template v-else>—</template></td>
                <td>{{ r.skor ?? '—' }}</td>
                <td class="aw-row-actions">
                  <Button v-if="r.beauty_contest_id && r.waktu && allowed('verifikasi')" icon="pi pi-user-check" text rounded size="small" aria-label="Verifikasi kehadiran" @click="openVerifikasi(r)" />
                  <Button v-if="allowed('skor') && !isVendorLike" icon="pi pi-star" text rounded size="small" aria-label="Isi penilaian" @click="openSkor(r)" />
                  <Button v-if="isVendorLike && !selesai" :label="r.waktu ? 'Ubah' : 'Hadir'" icon="pi pi-user-plus" size="small" outlined @click="openPresensi(r)" />
                  <Button v-else-if="allowed('presensi') && !isVendorLike && !selesai && !r.waktu" label="Catat hadir" icon="pi pi-user-plus" size="small" outlined @click="openPresensi(r)" />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- ── Berita acara & berkas ── -->
      <div v-show="tab === 'berkas'">
        <div class="pd-panel-head">
          <p class="pd-sub" style="margin: 0">Berita acara, materi, dan notulen</p>
          <Button v-if="allowed('upload')" label="Unggah Berkas" icon="pi pi-upload" size="small" @click="() => { dlg.error = ''; dlg.berkas = true; }" />
        </div>
        <p v-if="!data.berkas.length" class="pd-empty">Belum ada berkas.</p>
        <table v-else class="pd-table">
          <thead><tr><th>Jenis</th><th>Nama</th><th>Diunggah</th><th></th></tr></thead>
          <tbody>
            <tr v-for="b in data.berkas" :key="b.beauty_contest_berkas_id">
              <td>{{ BERKAS_LABEL[b.berkas_jenis] || b.berkas_jenis }}</td>
              <td><a :href="b.berkas_url" target="_blank" rel="noopener">{{ b.berkas_nama }}</a></td>
              <td>{{ tglJam(b.created_at) }}</td>
              <td class="aw-row-actions"><Button v-if="allowed('hapus')" icon="pi pi-trash" text rounded size="small" severity="danger" aria-label="Hapus berkas" @click="removeBerkas(b)" /></td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>

    <!-- ── Dialog ── -->
    <BcSesiFormDialog v-model:visible="dlg.jadwal" :value="sesi" :saving="saving" :error="dlg.error" @save="saveJadwal" />
    <BcPresensiFormDialog ref="presensiRef" v-model:visible="dlg.presensi" :value="activeRow" :vendor-nama="activeRow?.vendor_nama || ''" :saving="saving" :uploading="uploadingBukti" :error="dlg.error" @upload="uploadBukti" @invalid="(m) => (dlg.error = m)" @save="savePresensi" />
    <BcVerifikasiDialog v-model:visible="dlg.verifikasi" :row="activeRow" :saving="saving" :error="dlg.error" @save="saveVerifikasi" />
    <BcSkorDialog v-model:visible="dlg.skor" :row="activeRow" :saving="saving" :error="dlg.error" @save="saveSkor" />
    <BcBerkasDialog v-model:visible="dlg.berkas" :saving="saving" :error="dlg.error" @invalid="(m) => (dlg.error = m)" @save="saveBerkas" />
  </div>
    </section>
  </div>
</template>
