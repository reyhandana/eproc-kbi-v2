<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import Textarea from 'primevue/textarea';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import AanwijzingFormDialog from './AanwijzingFormDialog.vue';
import BerkasDialog from './BerkasDialog.vue';
import FinalisasiDialog from './FinalisasiDialog.vue';
import PresensiFormDialog from './PresensiFormDialog.vue';
import PresensiVerifikasiDialog from './PresensiVerifikasiDialog.vue';
import './aanwijzing-dialog.css';
import RefStatusTag from './RefStatusTag.vue';
import { BERKAS_LABEL, METODE_LABEL, PRESENSI_TONE, STATUS_LABEL, forumToCsv, presensiLabel } from './aanwijzingStatus.js';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** paket_tahap_id tahap aanwijzing yang dibuka. */
  paketTahapId: { type: String, required: true },
  /** Grup menu + label breadcrumb dari metadata fw_modules. */
  breadcrumbGroup: { type: String, default: '' },
  breadcrumbCurrent: { type: String, default: '' },
  /** Buka dialog jadwal otomatis setelah data termuat (aksi "Atur jadwal" dari daftar). */
  autoOpenJadwal: { type: Boolean, default: false },
});
const emit = defineEmits(['back', 'changed']);

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + RBAC modul ini + toast + konfirmasi + formatter
const { module, moduleWithFiles } = useApi();
const { can } = useRbac(props.moduleId);
/** Klien API modul ini: semua aksi = option `aanwijzing` (action_id aanwijzing_{aksi}). */
const stageApi = {
  call: (action, payload = {}) => module(props.moduleId, 'aanwijzing', action, { ...payload, paket_tahap_id: payload.paket_tahap_id ?? props.paketTahapId }),
  upload: (action, payload = {}, files = {}) => moduleWithFiles(props.moduleId, 'aanwijzing', action, { ...payload, paket_tahap_id: payload.paket_tahap_id ?? props.paketTahapId }, files),
};
const toast = useToast();
const { confirm } = useSwal();
const { formatDate, formatUserFacingError } = useUtils();

// ============================================================
// STATE
// ============================================================
/** Tab dalam aktif: detail | hadir | forum | finalisasi | berkas. */
const tab = ref('detail');
/** Hasil aanwijzing.get. */
const data = ref(null);
/** Spinner muat. */
const loading = ref(true);
/** Galat muat panel. */
const loadError = ref('');
/** Sedang menyimpan (dialog / aksi). */
const saving = ref(false);
/** Sedang mengunggah bukti presensi. */
const uploadingBukti = ref(false);
/** Dialog aktif + galat di dalam dialog. */
const dlg = reactive({ jadwal: false, presensi: false, verifikasi: false, finalisasi: false, berkas: false, error: '' });
/** Baris yang sedang diverifikasi / butir yang difinalisasi. */
const activeRow = ref(null);
const activeItem = ref(null);
/** Referensi dialog presensi (menerima URL bukti). */
const presensiRef = ref(null);
/** Teks pertanyaan baru (penyedia) dan draft jawaban per butir (panitia). */
const pertanyaanBaru = ref('');
const jawabDraft = reactive({});
/** Dialog jadwal otomatis sudah dibuka sekali (hindari muncul lagi saat muat ulang). */
const opened = ref(false);
/** Kata kunci pencarian forum. */
const forumQuery = ref('');

/** Tab dalam yang tersedia. */
const TABS = [
  { id: 'detail', label: 'Detail', icon: 'pi pi-info-circle' },
  { id: 'hadir', label: 'Daftar Hadir', icon: 'pi pi-list-check' },
  { id: 'forum', label: 'Forum', icon: 'pi pi-comments' },
  { id: 'finalisasi', label: 'Finalisasi', icon: 'pi pi-check-square' },
  { id: 'berkas', label: 'Berkas', icon: 'pi pi-paperclip' },
];

// ============================================================
// COMPUTED
// ============================================================
/** Ringkas paket (judul, kode, status) dari server. */
const paket = computed(() => data.value?.paket ?? null);
/** Paket sudah diumumkan dan belum selesai/dibatalkan. */
const paketAktif = computed(() => ['published', 'berjalan', 'evaluasi'].includes(String(paket.value?.paket_status ?? '')));
/** Data jadwal (null = belum disetup). */
const meeting = computed(() => data.value?.aanwijzing ?? null);
/** Aanwijzing selesai → hanya baca. */
const selesai = computed(() => meeting.value?.aanwijzing_status === 'selesai');
/** Panitia: boleh mengatur jadwal. */
const canSetup = computed(() => can('aanwijzing_upsert'));
/** Penyedia: boleh kirim kehadiran/pertanyaan tetapi bukan memverifikasi. */
const isVendorLike = computed(() => can('aanwijzing_presensi_set') && !can('aanwijzing_presensi_verifikasi'));
/** Forum terfilter oleh pencarian. */
const forum = computed(() => {
  const q = forumQuery.value.trim().toLowerCase();
  const rows = data.value?.forum ?? [];
  if (!q) return rows;
  return rows.filter((r) => `${r.vendor_nama} ${r.aanwijzing_pertanyaan} ${r.aanwijzing_jawaban ?? ''}`.toLowerCase().includes(q));
});
/** Ringkas jumlah hadir terverifikasi. */
const hadirCount = computed(() => (data.value?.hadir ?? []).filter((r) => r.status === 'hadir').length);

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

/** Ambil payload result dari respons dispatcher. */
function unwrap(res) {
  return res?.result?.result ?? res?.result;
}

// ============================================================
// HANDLERS
// ============================================================
/** Muat detail aanwijzing tahap ini. */
async function load() {
  loadError.value = '';
  try {
    const res = await stageApi.call('get', { paket_tahap_id: props.paketTahapId });
    data.value = unwrap(res);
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

/** Jalankan aksi lalu muat ulang; galat tampil di dialog bila `inDialog`. */
async function run(action, payload, okText, closeKey) {
  saving.value = true;
  dlg.error = '';
  try {
    const res = await stageApi.call(action, payload);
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
  await run('upsert', { paket_tahap_id: props.paketTahapId, ...values }, 'Aanwijzing disimpan', 'jadwal');
}

/** Buka dialog kirim kehadiran (penyedia). */
function openPresensi(row) {
  activeRow.value = row ?? null;
  dlg.error = '';
  dlg.presensi = true;
}

/** Unggah bukti presensi lalu teruskan URL ke dialog. */
async function uploadBukti(file) {
  uploadingBukti.value = true;
  try {
    const res = await stageApi.upload('berkas_upload', { aanwijzing_id: meeting.value.aanwijzing_id, untuk: 'bukti' }, { file });
    presensiRef.value?.setBukti(String(unwrap(res)?.url ?? ''), file.size);
  } catch (e) {
    dlg.error = formatUserFacingError(e);
  } finally {
    uploadingBukti.value = false;
  }
}

/** Simpan kehadiran penyedia. */
async function savePresensi(values) {
  await run('presensi_set', { aanwijzing_id: meeting.value.aanwijzing_id, ...values }, 'Kehadiran terkirim', 'presensi');
}

/** Buka dialog verifikasi kehadiran. */
function openVerifikasi(row) {
  activeRow.value = row;
  dlg.error = '';
  dlg.verifikasi = true;
}

/** Simpan hasil verifikasi. */
async function saveVerifikasi(values) {
  await run('presensi_verifikasi', { aanwijzing_presensi_id: activeRow.value.aanwijzing_presensi_id, ...values }, 'Verifikasi disimpan', 'verifikasi');
}

/** Kirim pertanyaan (penyedia). */
async function sendPertanyaan() {
  if (!pertanyaanBaru.value.trim()) return;
  const ok = await run('tanya_insert', { aanwijzing_id: meeting.value.aanwijzing_id, pertanyaan: pertanyaanBaru.value }, 'Pertanyaan terkirim');
  if (ok) pertanyaanBaru.value = '';
}

/** Kirim jawaban (panitia). */
async function sendJawaban(item) {
  const text = String(jawabDraft[item.aanwijzing_tanya_jawab_id] ?? '').trim();
  if (!text) return;
  const ok = await run('jawab', { aanwijzing_tanya_jawab_id: item.aanwijzing_tanya_jawab_id, jawaban: text }, 'Jawaban disimpan');
  if (ok) jawabDraft[item.aanwijzing_tanya_jawab_id] = '';
}

/** Buka dialog finalisasi untuk satu butir. */
function openFinalisasi(item) {
  activeItem.value = item;
  dlg.error = '';
  dlg.finalisasi = true;
}

/** Simpan finalisasi butir. */
async function saveFinalisasi(values) {
  await run('finalisasi_set', { aanwijzing_tanya_jawab_id: activeItem.value.aanwijzing_tanya_jawab_id, final: true, ...values }, 'Finalisasi disimpan', 'finalisasi');
}

/** Keluarkan butir dari finalisasi setelah konfirmasi. */
async function removeFinal(item) {
  const ok = await confirm('Keluarkan dari finalisasi?', 'Butir ini tidak lagi tampil di daftar final.', 'Ya, keluarkan');
  if (!ok) return;
  await run('finalisasi_set', { aanwijzing_tanya_jawab_id: item.aanwijzing_tanya_jawab_id, final: false }, 'Butir dikeluarkan');
}

/** Unggah berkas aanwijzing. */
async function saveBerkas({ file, jenis, nama }) {
  saving.value = true;
  dlg.error = '';
  try {
    const res = await stageApi.upload('berkas_upload', { aanwijzing_id: meeting.value.aanwijzing_id, jenis, nama }, { file });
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
  const ok = await confirm('Hapus berkas?', b.aanwijzing_berkas_nama, 'Ya, hapus');
  if (!ok) return;
  await run('berkas_delete', { aanwijzing_berkas_id: b.aanwijzing_berkas_id }, 'Berkas dihapus');
}

/** Ekspor forum ke CSV (unduh di browser). */
function exportForum() {
  const blob = new Blob([forumToCsv(data.value?.forum ?? [])], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'forum-aanwijzing.csv';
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
      <strong>Detail Aanwijzing</strong>
    </nav>

    <!-- ── Hero ── -->
    <section v-if="paket" class="pl-d-card pl-d-hero">
      <div class="pl-d-hero-main">
        <span class="pl-d-hero-icon"><i class="pi pi-comments" aria-hidden="true"></i></span>
        <div class="min-w-0">
          <h1 class="pl-d-title">{{ paket.paket_judul }}</h1>
          <p v-if="paket.paket_kode" class="pl-d-kode">{{ paket.paket_kode }}</p>
          <p class="pl-d-sub">Aanwijzing{{ meeting?.aanwijzing_nomor ? ` • ${meeting.aanwijzing_nomor}` : '' }}</p>
          <RefStatusTag :status="meeting?.aanwijzing_status ?? null" />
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
    <div v-else-if="!meeting" class="aw-empty">
      <i class="pi pi-calendar-plus" aria-hidden="true"></i>
      <strong>Jadwal aanwijzing belum dibuat</strong>
      <p class="pd-empty">Atur waktu, tempat, dan kontak pelaksanaan penjelasan pekerjaan terlebih dahulu.</p>
      <Button v-if="canSetup && paketAktif" label="Setup Aanwijzing" icon="pi pi-calendar-plus" size="small" @click="openJadwal" />
      <p v-else-if="canSetup" class="pd-empty">Jadwal dapat dibuat setelah paket diumumkan.</p>
    </div>

    <template v-else>
      <!-- ── Tab dalam ── -->
      <div class="aw-tabs" role="tablist" aria-label="Aanwijzing">
        <button v-for="t in TABS" :key="t.id" type="button" role="tab" class="aw-tab" :class="{ 'aw-tab--active': tab === t.id }" :aria-selected="tab === t.id" @click="tab = t.id">
          <i :class="t.icon" aria-hidden="true"></i>{{ t.label }}
        </button>
      </div>

      <!-- ── Detail ── -->
      <div v-show="tab === 'detail'">
        <div class="pd-panel-head">
          <p class="pd-sub" style="margin: 0">Berita Acara Aanwijzing {{ meeting.aanwijzing_nomor ? `· ${meeting.aanwijzing_nomor}` : '' }}</p>
          <Button v-if="canSetup && !selesai" label="Ubah Jadwal" icon="pi pi-pencil" severity="secondary" outlined size="small" @click="openJadwal" />
        </div>
        <dl class="pl-d-dl">
          <dt>Status</dt><dd>{{ STATUS_LABEL[meeting.aanwijzing_status] || dash(meeting.aanwijzing_status) }}</dd>
          <dt>Waktu</dt><dd>{{ tglJam(meeting.aanwijzing_mulai) }}<template v-if="meeting.aanwijzing_selesai"> – {{ tglJam(meeting.aanwijzing_selesai) }}</template></dd>
          <dt>Metode</dt><dd>{{ METODE_LABEL[meeting.aanwijzing_metode] || dash(meeting.aanwijzing_metode) }}</dd>
          <dt>Tempat</dt><dd>{{ dash(meeting.aanwijzing_lokasi) }}</dd>
          <dt>PIC</dt><dd>{{ dash(meeting.aanwijzing_pic) }}<template v-if="meeting.aanwijzing_pic_wa"> · {{ meeting.aanwijzing_pic_wa }}</template></dd>
          <dt>Deskripsi</dt><dd>{{ dash(meeting.aanwijzing_keterangan) }}</dd>
          <dt>Catatan</dt><dd>{{ dash(meeting.aanwijzing_catatan) }}</dd>
        </dl>
      </div>

      <!-- ── Daftar hadir ── -->
      <div v-show="tab === 'hadir'">
        <p class="pd-sub" style="margin-top: 0">{{ hadirCount }} dari {{ data.hadir.length }} penyedia terverifikasi hadir</p>
        <p v-if="!data.hadir.length" class="pd-empty">Belum ada penyedia yang diundang atau mendaftar pada paket ini.</p>
        <div v-else class="pl-table-scroll">
          <table class="pd-table">
            <thead><tr><th>Penyedia</th><th>NIB</th><th>Status</th><th>Keterangan</th><th>Bukti</th><th></th></tr></thead>
            <tbody>
              <tr v-for="r in data.hadir" :key="r.vendor_id">
                <td>{{ r.vendor_nama }}<div class="pd-empty">{{ dash(r.vendor_alamat) }}</div></td>
                <td>{{ dash(r.vendor_nib) }}</td>
                <td><span class="drc-status-tag" :class="`drc-status-tag--${PRESENSI_TONE[r.status] || 'inactive'}`">{{ presensiLabel(r.status) }}</span><div v-if="r.alasan" class="pd-empty">{{ r.alasan }}</div></td>
                <td>{{ dash(r.keterangan) }}</td>
                <td><a v-if="r.bukti_url" :href="r.bukti_url" target="_blank" rel="noopener">Lihat</a><template v-else>—</template></td>
                <td class="aw-row-actions">
                  <Button v-if="r.aanwijzing_presensi_id && can('aanwijzing_presensi_verifikasi')" icon="pi pi-user-check" text rounded size="small" aria-label="Verifikasi kehadiran" @click="openVerifikasi(r)" />
                  <Button v-if="isVendorLike && !selesai" :label="r.aanwijzing_presensi_id ? 'Ubah' : 'Hadir'" icon="pi pi-user-plus" size="small" outlined @click="openPresensi(r)" />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- ── Forum ── -->
      <div v-show="tab === 'forum'">
        <div class="pd-panel-head">
          <InputText v-model="forumQuery" size="small" placeholder="Cari percakapan" aria-label="Cari percakapan" />
          <Button label="Ekspor" icon="pi pi-download" severity="secondary" outlined size="small" :disabled="!data.forum.length" @click="exportForum" />
        </div>
        <p v-if="!forum.length" class="pd-empty">Belum ada percakapan.</p>
        <div v-for="f in forum" :key="f.aanwijzing_tanya_jawab_id" class="aw-thread">
          <div class="aw-bubble aw-bubble--q">
            <div class="aw-meta"><strong>{{ f.vendor_nama }}</strong><span>{{ tglJam(f.created_at) }}</span></div>
            <p>{{ f.aanwijzing_pertanyaan }}</p>
          </div>
          <div v-if="f.aanwijzing_jawaban" class="aw-bubble aw-bubble--a">
            <div class="aw-meta"><strong>Panitia</strong><span>{{ tglJam(f.aanwijzing_dijawab_pada) }}</span></div>
            <p>{{ f.aanwijzing_jawaban }}</p>
          </div>
          <div v-if="can('aanwijzing_jawab') && !selesai" class="aw-reply">
            <Textarea v-model="jawabDraft[f.aanwijzing_tanya_jawab_id]" rows="2" size="small" :placeholder="f.aanwijzing_jawaban ? 'Perbarui jawaban' : 'Tulis jawaban'" class="w-full" :aria-label="`Jawaban untuk ${f.vendor_nama}`" />
            <Button label="Kirim" icon="pi pi-send" size="small" :loading="saving" @click="sendJawaban(f)" />
          </div>
        </div>
        <div v-if="isVendorLike && !selesai" class="aw-reply aw-compose">
          <Textarea v-model="pertanyaanBaru" rows="2" size="small" placeholder="Tulis pertanyaan Anda" class="w-full" aria-label="Pertanyaan baru" />
          <Button label="Kirim Pertanyaan" icon="pi pi-send" size="small" :loading="saving" :disabled="!pertanyaanBaru.trim()" @click="sendPertanyaan" />
        </div>
      </div>

      <!-- ── Finalisasi ── -->
      <div v-show="tab === 'finalisasi'">
        <p class="pd-sub" style="margin-top: 0">Ringkasan pertanyaan dan jawaban final</p>
        <div v-if="can('aanwijzing_finalisasi_set') && data.forum.some((f) => f.aanwijzing_jawaban && !f.aanwijzing_final)" class="aw-pick">
          <span class="pd-empty">Butir yang sudah dijawab dan belum final:</span>
          <Button v-for="f in data.forum.filter((x) => x.aanwijzing_jawaban && !x.aanwijzing_final)" :key="f.aanwijzing_tanya_jawab_id" :label="`${f.vendor_nama}: ${f.aanwijzing_pertanyaan.slice(0, 32)}…`" icon="pi pi-plus" size="small" outlined severity="secondary" @click="openFinalisasi(f)" />
        </div>
        <p v-if="!data.finalisasi.length" class="pd-empty">Belum ada butir final.</p>
        <table v-else class="pd-table">
          <thead><tr><th>No</th><th>Pertanyaan</th><th>Jawaban</th><th></th></tr></thead>
          <tbody>
            <tr v-for="(f, i) in data.finalisasi" :key="f.aanwijzing_tanya_jawab_id">
              <td>{{ i + 1 }}</td>
              <td>{{ f.aanwijzing_final_pertanyaan }}<div class="pd-empty">Oleh {{ f.vendor_nama }}</div></td>
              <td>{{ f.aanwijzing_final_jawaban }}</td>
              <td class="aw-row-actions">
                <Button v-if="can('aanwijzing_finalisasi_set')" icon="pi pi-pencil" text rounded size="small" aria-label="Ubah butir final" @click="openFinalisasi(f)" />
                <Button v-if="can('aanwijzing_finalisasi_set')" icon="pi pi-trash" text rounded size="small" severity="danger" aria-label="Keluarkan dari finalisasi" @click="removeFinal(f)" />
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- ── Berkas ── -->
      <div v-show="tab === 'berkas'">
        <div class="pd-panel-head">
          <p class="pd-sub" style="margin: 0">Berita acara, materi, dan notulen</p>
          <Button v-if="can('aanwijzing_berkas_upload')" label="Unggah Berkas" icon="pi pi-upload" size="small" @click="() => { dlg.error = ''; dlg.berkas = true; }" />
        </div>
        <p v-if="!data.berkas.length" class="pd-empty">Belum ada berkas.</p>
        <table v-else class="pd-table">
          <thead><tr><th>Jenis</th><th>Nama</th><th>Diunggah</th><th></th></tr></thead>
          <tbody>
            <tr v-for="b in data.berkas" :key="b.aanwijzing_berkas_id">
              <td>{{ BERKAS_LABEL[b.aanwijzing_berkas_jenis] || b.aanwijzing_berkas_jenis }}</td>
              <td><a :href="b.aanwijzing_berkas_url" target="_blank" rel="noopener">{{ b.aanwijzing_berkas_nama }}</a></td>
              <td>{{ tglJam(b.created_at) }}</td>
              <td class="aw-row-actions"><Button v-if="can('aanwijzing_berkas_delete')" icon="pi pi-trash" text rounded size="small" severity="danger" aria-label="Hapus berkas" @click="removeBerkas(b)" /></td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>

    <!-- ── Dialog ── -->
    <AanwijzingFormDialog v-model:visible="dlg.jadwal" :value="meeting" :saving="saving" :error="dlg.error" @save="saveJadwal" />
    <PresensiFormDialog ref="presensiRef" v-model:visible="dlg.presensi" :value="activeRow" :vendor-nama="activeRow?.vendor_nama || ''" :saving="saving" :uploading="uploadingBukti" :error="dlg.error" @upload="uploadBukti" @invalid="(m) => (dlg.error = m)" @save="savePresensi" />
    <PresensiVerifikasiDialog v-model:visible="dlg.verifikasi" :row="activeRow" :saving="saving" :error="dlg.error" @save="saveVerifikasi" />
    <FinalisasiDialog v-model:visible="dlg.finalisasi" :item="activeItem" :saving="saving" :error="dlg.error" @save="saveFinalisasi" />
    <BerkasDialog v-model:visible="dlg.berkas" :saving="saving" :error="dlg.error" @invalid="(m) => (dlg.error = m)" @save="saveBerkas" />
  </div>
    </section>
  </div>
</template>
