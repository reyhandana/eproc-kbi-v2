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
import './pascakualifikasi-dialog.css';
import KualDokumenDialog from './KualDokumenDialog.vue';
import KualKeputusanDialog from './KualKeputusanDialog.vue';
import KualNilaiDialog from './KualNilaiDialog.vue';
import KualSetupDialog from './KualSetupDialog.vue';
import RefStatusTag from './RefStatusTag.vue';
import { HASIL, KODE, KODE_LABEL, LIST_STATUS, canUnggah } from './kualStatus.js';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** paket_tahap_id tahap kualifikasi yang dibuka. */
  paketTahapId: { type: String, required: true },
  /** Grup menu + label breadcrumb dari metadata fw_modules. */
  breadcrumbGroup: { type: String, default: '' },
  breadcrumbCurrent: { type: String, default: '' },
  /** Buka dialog pengaturan (panitia) / unggah dokumen (penyedia) otomatis setelah data termuat. */
  autoOpen: { type: Boolean, default: false },
});
const emit = defineEmits(['back', 'changed']);

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + RBAC modul ini + toast + konfirmasi + formatter
const { module, moduleWithFiles } = useApi();
const { can } = useRbac(props.moduleId);
const toast = useToast();
const { confirm } = useSwal();
const { formatDate, formatUserFacingError } = useUtils();

// ============================================================
// STATE
// ============================================================
/** Hasil get (bentuk berbeda untuk panitia dan penyedia). */
const data = ref(null);
/** Spinner muat + galat muat. */
const loading = ref(true);
const loadError = ref('');
/** Tab dalam panitia: pengaturan | peserta | kriteria. */
const tab = ref('peserta');
/** Sedang menyimpan + galat di dialog. */
const saving = ref(false);
const dlgError = ref('');
/** Dialog aktif + baris peserta sasaran. */
const dlg = reactive({ setup: false, nilai: false, keputusan: false, dokumen: false });
const activeRow = ref(null);
/** Dialog otomatis sudah dibuka sekali (hindari muncul lagi saat muat ulang). */
const opened = ref(false);

// ============================================================
// COMPUTED
// ============================================================
/** Ringkas paket (judul, kode, status). */
const paket = computed(() => data.value?.paket ?? null);
/** Pemanggil penyedia (own-data). */
const isPenyedia = computed(() => data.value?.peran === 'penyedia');
/** Pengaturan penilaian (null = belum diatur). */
const kual = computed(() => data.value?.kualifikasi ?? null);
/** Ambang lulus pengaturan ini. */
const grade = computed(() => Number(kual.value?.kualifikasi_passing_grade ?? data.value?.passing_grade_default ?? 70));
/** Peserta dan kriteria (panitia). */
const peserta = computed(() => data.value?.peserta ?? []);
const kriteria = computed(() => data.value?.kriteria ?? []);
/** Hitungan keputusan (panitia). */
const lolos = computed(() => peserta.value.filter((p) => p.hasil === 'lolos').length);
const gugur = computed(() => peserta.value.filter((p) => p.hasil === 'gugur').length);
const menunggu = computed(() => peserta.value.filter((p) => p.hasil === 'menunggu').length);
/** Penyedia: hasil dan dokumen sendiri. */
const saya = computed(() => data.value?.saya ?? null);
const dokumenSaya = computed(() => data.value?.dokumen ?? []);

// ============================================================
// HELPERS
// ============================================================
/** Tanggal+jam atau strip. */
function tglJam(v) {
  return v ? formatDate(v, 'HARI_DMY_JAM') : '—';
}

/** Payload result dari respons dispatcher. */
function unwrap(res) {
  return res?.result?.result ?? res?.result;
}

/** Panggil aksi modul ini (option = kode tahap). */
function call(action, payload = {}) {
  return module(props.moduleId, KODE, action, { ...payload, paket_tahap_id: props.paketTahapId });
}

// ============================================================
// HANDLERS
// ============================================================
/** Muat detail. */
async function load() {
  loadError.value = '';
  try {
    data.value = unwrap(await call('get'));
    if (props.autoOpen && !opened.value) {
      opened.value = true;
      if (isPenyedia.value) {
        if (data.value?.bisa_unggah) bukaDokumen();
      } else if (data.value?.bisa_atur) {
        bukaSetup();
      }
    }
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

/** Jalankan aksi tulis; galat tampil di dialog bila `closeKey`, selain itu toast. */
async function run(fn, closeKey) {
  saving.value = true;
  dlgError.value = '';
  try {
    const res = await fn();
    toast.success(res?.message || 'Tersimpan');
    if (closeKey) dlg[closeKey] = false;
    await onChanged();
  } catch (e) {
    const msg = formatUserFacingError(e);
    if (closeKey) dlgError.value = msg;
    else toast.error(msg);
  } finally {
    saving.value = false;
  }
}

/** Panitia: buka dialog pengaturan. */
function bukaSetup() {
  dlgError.value = '';
  dlg.setup = true;
}

/** Panitia: simpan pengaturan. */
async function simpanSetup(values) {
  await run(() => call('upsert', values), 'setup');
}

/** Panitia: buka dialog penilaian untuk satu penyedia. */
function bukaNilai(row) {
  activeRow.value = row;
  dlgError.value = '';
  dlg.nilai = true;
}

/** Panitia: simpan penilaian. */
async function simpanNilai(values) {
  await run(() => call('nilai_set', values), 'nilai');
}

/** Panitia: buka dialog keputusan untuk satu penyedia. */
function bukaKeputusan(row) {
  activeRow.value = row;
  dlgError.value = '';
  dlg.keputusan = true;
}

/** Panitia: simpan keputusan. */
async function simpanKeputusan(values) {
  await run(() => call('keputusan_set', values), 'keputusan');
}

/** Penyedia: buka dialog unggah dokumen. */
function bukaDokumen() {
  dlgError.value = '';
  dlg.dokumen = true;
}

/** Penyedia: unggah dokumen. */
async function unggah({ file, jenis, nama }) {
  await run(() => moduleWithFiles(props.moduleId, KODE, 'dokumen_upload', { paket_tahap_id: props.paketTahapId, jenis, nama }, { file }), 'dokumen');
}

/** Hapus dokumen setelah konfirmasi. */
async function hapusDokumen(d) {
  const ok = await confirm('Hapus dokumen?', d.nama || 'Dokumen kualifikasi', 'Ya, hapus');
  if (!ok) return;
  await run(() => call('dokumen_delete', { kualifikasi_dokumen_id: d.kualifikasi_dokumen_id }), null);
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
      <strong>Detail {{ KODE_LABEL }}</strong>
    </nav>

    <!-- ── Hero ── -->
    <section v-if="paket" class="pl-d-card pl-d-hero">
      <div class="pl-d-hero-main">
        <span class="pl-d-hero-icon"><i class="pi pi-verified" aria-hidden="true"></i></span>
        <div class="min-w-0">
          <h1 class="pl-d-title">{{ paket.paket_judul }}</h1>
          <p v-if="paket.paket_kode" class="pl-d-kode">{{ paket.paket_kode }}</p>
          <p class="pl-d-sub">{{ KODE_LABEL }}{{ kual?.kualifikasi_nomor ? ` • ${kual.kualifikasi_nomor}` : '' }}</p>
          <RefStatusTag :status="kual?.kualifikasi_status ?? null" />
        </div>
      </div>
      <div class="pl-d-hero-side">
        <div class="pl-d-actions">
          <Button label="Kembali" icon="pi pi-arrow-left" severity="secondary" outlined size="small" @click="emit('back')" />
          <Button v-if="!isPenyedia && data?.bisa_atur && can(`${KODE}_upsert`)" :label="kual ? 'Ubah Pengaturan' : 'Atur Penilaian'" icon="pi pi-cog" size="small" @click="bukaSetup" />
        </div>
      </div>
    </section>

    <section class="pl-d-card">
      <div class="aw">
        <div v-if="loading" class="pl-loading"><ProgressSpinner style="width: 1.75rem; height: 1.75rem" /></div>
        <Message v-else-if="loadError" severity="error" :closable="false">{{ loadError }}</Message>

        <!-- ── Penyedia: pengaturan, hasil, dokumen saya ── -->
        <template v-else-if="data && isPenyedia">
          <dl v-if="kual" class="pl-d-dl">
            <dt>Ambang lulus</dt><dd>{{ Number(kual.kualifikasi_passing_grade) }}</dd>
            <dt>Jadwal</dt><dd>{{ tglJam(kual.kualifikasi_mulai) }}<template v-if="kual.kualifikasi_selesai"> – {{ tglJam(kual.kualifikasi_selesai) }}</template></dd>
            <dt>Catatan</dt><dd>{{ kual.kualifikasi_catatan || '—' }}</dd>
          </dl>

          <section class="pl-d-card">
            <h2 class="pl-d-card-title"><i class="pi pi-check-square" aria-hidden="true"></i>Hasil Penilaian Saya</h2>
            <template v-if="saya">
              <p><span class="drc-status-tag" :class="`drc-status-tag--${HASIL[saya.hasil].tone}`"><i :class="HASIL[saya.hasil].icon" aria-hidden="true"></i>{{ HASIL[saya.hasil].label }}</span></p>
              <dl class="pl-d-dl">
                <dt>Skor</dt><dd>{{ saya.skor != null ? Number(saya.skor) : '—' }}</dd>
                <dt>Keterangan panitia</dt><dd>{{ saya.alasan || '—' }}</dd>
                <dt>Diputuskan</dt><dd>{{ tglJam(saya.diputuskan_pada) }}</dd>
              </dl>
            </template>
            <p v-else class="pd-empty">Belum ada keputusan dari panitia.</p>
          </section>

          <div class="pd-panel-head">
            <p class="pd-sub" style="margin: 0">Dokumen kualifikasi saya ({{ dokumenSaya.length }})</p>
            <Button v-if="data.bisa_unggah && can(`${KODE}_dokumen_upload`)" label="Unggah Dokumen" icon="pi pi-upload" size="small" @click="bukaDokumen" />
          </div>
          <Message v-if="kual && !canUnggah(kual.kualifikasi_status)" severity="info" :closable="false">Dokumen hanya dapat diunggah selama penilaian berjalan.</Message>
          <p v-if="!dokumenSaya.length" class="pd-empty">Belum ada dokumen.</p>
          <table v-else class="pd-table">
            <thead><tr><th>Jenis</th><th>Nama</th><th>Diunggah</th><th></th></tr></thead>
            <tbody>
              <tr v-for="d in dokumenSaya" :key="d.kualifikasi_dokumen_id">
                <td>{{ d.jenis || '—' }}</td>
                <td><a :href="d.url" target="_blank" rel="noopener">{{ d.nama }}</a></td>
                <td>{{ tglJam(d.created_at) }}</td>
                <td class="aw-row-actions"><Button v-if="data.bisa_unggah && can(`${KODE}_dokumen_delete`)" icon="pi pi-trash" text rounded size="small" severity="danger" :aria-label="`Hapus dokumen ${d.nama}`" @click="hapusDokumen(d)" /></td>
              </tr>
            </tbody>
          </table>
        </template>

        <!-- ── Panitia ── -->
        <template v-else-if="data">
          <div class="aw-tabs" role="tablist" :aria-label="KODE_LABEL">
            <button type="button" role="tab" class="aw-tab" :class="{ 'aw-tab--active': tab === 'peserta' }" :aria-selected="tab === 'peserta'" @click="tab = 'peserta'"><i class="pi pi-users" aria-hidden="true"></i>Peserta &amp; Penilaian</button>
            <button type="button" role="tab" class="aw-tab" :class="{ 'aw-tab--active': tab === 'pengaturan' }" :aria-selected="tab === 'pengaturan'" @click="tab = 'pengaturan'"><i class="pi pi-cog" aria-hidden="true"></i>Pengaturan</button>
            <button type="button" role="tab" class="aw-tab" :class="{ 'aw-tab--active': tab === 'kriteria' }" :aria-selected="tab === 'kriteria'" @click="tab = 'kriteria'"><i class="pi pi-list-check" aria-hidden="true"></i>Kriteria</button>
          </div>

          <div v-show="tab === 'peserta'">
            <Message v-if="!kual" severity="info" :closable="false">Penilaian belum diatur. Klik "Atur Penilaian" untuk menetapkan ambang lulus dan jadwal; setelah itu penyedia dapat dinilai.</Message>
            <Message v-else-if="kual.kualifikasi_status === 'draft'" severity="info" :closable="false">Penilaian masih berstatus Draf. Panitia dapat mulai menilai; ubah status menjadi Berjalan lewat "Ubah Pengaturan" untuk membuka unggah dokumen penyedia dan memutuskan lolos atau tidak lolos.</Message>
            <p v-if="kual" class="pd-sub" style="margin-top: 0">{{ lolos }} lolos · {{ gugur }} tidak lolos · {{ menunggu }} menunggu keputusan · ambang lulus {{ grade }}</p>
            <p v-if="!peserta.length" class="pd-empty">Belum ada penyedia yang diundang atau mendaftar pada paket ini.</p>
            <div v-else class="pl-table-scroll">
              <table class="pd-table">
                <thead><tr><th>Penyedia</th><th>NIB</th><th>Dokumen</th><th>Skor</th><th>Keputusan</th><th></th></tr></thead>
                <tbody>
                  <tr v-for="p in peserta" :key="p.vendor_id">
                    <td>{{ p.vendor_nama }}<div v-if="p.alasan" class="pd-empty">{{ p.alasan }}</div></td>
                    <td>{{ p.vendor_nib || '—' }}</td>
                    <td>{{ p.dokumen.length }}</td>
                    <td>{{ p.skor != null ? Number(p.skor) : '—' }}</td>
                    <td><span class="drc-status-tag" :class="`drc-status-tag--${HASIL[p.hasil].tone}`">{{ HASIL[p.hasil].label }}</span></td>
                    <td class="aw-row-actions">
                      <Button v-if="data.bisa_nilai && can(`${KODE}_nilai_set`)" icon="pi pi-star" text rounded size="small" aria-label="Nilai penyedia" @click="bukaNilai(p)" />
                      <Button v-if="data.bisa_nilai && kual?.kualifikasi_status === 'berjalan' && can(`${KODE}_keputusan_set`)" icon="pi pi-check-square" text rounded size="small" aria-label="Putuskan penyedia" @click="bukaKeputusan(p)" />
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div v-show="tab === 'pengaturan'">
            <p v-if="!kual" class="pd-empty">Belum diatur.</p>
            <dl v-else class="pl-d-dl">
              <dt>Nomor</dt><dd>{{ kual.kualifikasi_nomor || '—' }}</dd>
              <dt>Status</dt><dd>{{ LIST_STATUS[kual.kualifikasi_status]?.label }}</dd>
              <dt>Ambang lulus</dt><dd>{{ Number(kual.kualifikasi_passing_grade) }}</dd>
              <dt>Jadwal</dt><dd>{{ tglJam(kual.kualifikasi_mulai) }}<template v-if="kual.kualifikasi_selesai"> – {{ tglJam(kual.kualifikasi_selesai) }}</template></dd>
              <dt>Catatan</dt><dd>{{ kual.kualifikasi_catatan || '—' }}</dd>
            </dl>
          </div>

          <div v-show="tab === 'kriteria'">
            <p v-if="!kriteria.length" class="pd-empty">Belum ada kriteria untuk tahap ini. Penilaian memakai skor langsung (0–100). Kriteria dikelola di Master Tahap.</p>
            <table v-else class="pd-table">
              <thead><tr><th>Kriteria</th><th>Kategori</th><th>Bobot</th></tr></thead>
              <tbody>
                <tr v-for="k in kriteria" :key="k.kriteria_evaluasi_id"><td>{{ k.kriteria_nama }}</td><td>{{ k.kriteria_kategori || '—' }}</td><td>{{ k.kriteria_bobot != null ? Number(k.kriteria_bobot) : '—' }}</td></tr>
              </tbody>
            </table>
          </div>
        </template>

        <!-- ── Dialog ── -->
        <KualSetupDialog v-model:visible="dlg.setup" :value="kual" :default-grade="Number(data?.passing_grade_default ?? 70)" :saving="saving" :error="dlgError" @save="simpanSetup" />
        <KualNilaiDialog v-model:visible="dlg.nilai" :row="activeRow" :kriteria="kriteria" :grade="grade" :saving="saving" :error="dlgError" @save="simpanNilai" />
        <KualKeputusanDialog v-model:visible="dlg.keputusan" :row="activeRow" :grade="grade" :saving="saving" :error="dlgError" @save="simpanKeputusan" />
        <KualDokumenDialog v-model:visible="dlg.dokumen" :saving="saving" :error="dlgError" @save="unggah" />
      </div>
    </section>
  </div>
</template>
