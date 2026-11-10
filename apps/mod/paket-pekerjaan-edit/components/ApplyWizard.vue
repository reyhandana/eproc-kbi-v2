<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import Message from 'primevue/message';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import ProgressSpinner from 'primevue/progressspinner';
import { useApi } from '@/composables/useApi';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { APPLY_WIZARD_FREE_TABS } from '../../_shared/eprocPaketPekerjaan/applyWizardDev.js';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** paket_id yang di-Apply. */
  paketId: { type: String, required: true },
  /** Grup menu + nama modul untuk breadcrumb. */
  breadcrumbGroup: { type: String, default: '' },
  breadcrumbCurrent: { type: String, default: '' },
});
const emit = defineEmits(['back', 'done']);

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + konfirmasi + toast + formatter
const { module, moduleWithFiles } = useApi();
const { confirm } = useSwal();
const toast = useToast();
const { formatUserFacingError, formatDate } = useUtils();

/** Langkah wizard: judul, subjudul, dan ikon. */
const STEPS = [
  { title: 'Pengumuman', sub: 'Detail pengadaan', icon: 'pi pi-megaphone' },
  { title: 'Persyaratan', sub: 'Unggah dokumen', icon: 'pi pi-file' },
  { title: 'Pakta Integritas', sub: 'Pernyataan digital', icon: 'pi pi-shield' },
  { title: 'Konfirmasi', sub: 'Tinjau & kirim', icon: 'pi pi-check-square' },
];

// ============================================================
// STATE
// ============================================================
/** Data wizard dari server (pengumuman, persyaratan, dokumen profil, pakta). */
const data = ref(null);
/** Spinner muat + galat muat. */
const loading = ref(true);
const loadError = ref('');
/** Langkah aktif (0-based). */
const step = ref(0);
/** Penyedia sudah membaca ringkasan pengumuman. */
const bacaPengumuman = ref(false);
/** Pemenuhan per persyaratan: id → { jenis, url, nama, vendor_dokumen_id, pernyataan, uploading, error }. */
const entries = reactive({});
/** PDF pakta generate sistem (unduh → tandatangan basah). */
const paktaDraft = reactive({ url: '', nama: '', generating: false, error: '' });
/** Scan pakta basah yang diunggah kembali. */
const paktaBasah = reactive({ url: '', nama: '', uploading: false, error: '' });
/** Sedang mengirim + galat kirim (tampil di halaman, bukan toast). */
const submitting = ref(false);
const submitError = ref('');
/** Dialog tabel dokumen profil untuk satu persyaratan. */
const dokDlg = reactive({ visible: false, persyaratan: null });
/** Persyaratan yang sedang dipratinjau. */
const selectedReqId = ref('');
/** Berkas pakta yang sedang dipratinjau: draft PDF atau scan basah. */
const selectedPakta = ref('draft');

// ============================================================
// COMPUTED
// ============================================================
/** Persyaratan paket. */
const persyaratan = computed(() => data.value?.persyaratan ?? []);
/** Opsi Select dokumen profil per persyaratan (sudah difilter server). */
function profilOptionsFor(p) {
  return (p.profil_options ?? []).map((d) => ({
    value: d.vendor_dokumen_id,
    label: d.label,
  }));
}
/** Nama persyaratan wajib yang belum terpenuhi. */
const kurang = computed(() => persyaratan.value.filter((p) => p.wajib && !terpenuhi(entries[p.paket_persyaratan_id])).map((p) => p.nama));
/** Butir kelengkapan di panel kanan dan langkah konfirmasi. */
const kelengkapanItems = computed(() => {
  const rows = persyaratan.value.map((p) => ({
    key: p.paket_persyaratan_id,
    nama: p.nama,
    selesai: terpenuhi(entries[p.paket_persyaratan_id]),
    catatan: terpenuhi(entries[p.paket_persyaratan_id]) ? 'Sudah dilampirkan' : 'Belum dilengkapi',
  }));
  rows.push({
    key: 'pakta',
    nama: 'Pakta Integritas',
    selesai: Boolean(paktaBasah.url),
    catatan: paktaBasah.url ? 'Scan sudah diunggah' : 'Belum disetujui / belum diunggah',
  });
  return rows;
});
/** Jumlah butir kelengkapan yang sudah selesai. */
const kelengkapanSelesai = computed(() => kelengkapanItems.value.filter((row) => row.selesai).length);
/** Pil status pendaftaran di hero. */
const statusDaftar = computed(() => {
  if (data.value?.bisa_apply) return { label: 'Pendaftaran dibuka', tone: 'open' };
  if (data.value?.berakhir) return { label: 'Pendaftaran ditutup', tone: 'closed' };
  return { label: 'Pendaftaran tidak tersedia', tone: 'closed' };
});
/** Boleh lanjut dari langkah aktif. */
const bisaLanjut = computed(() => {
  if (APPLY_WIZARD_FREE_TABS) return true;
  if (step.value === 0) return data.value?.bisa_apply === true && bacaPengumuman.value;
  if (step.value === 1) return kurang.value.length === 0;
  if (step.value === 2) return !!paktaBasah.url && !!paktaDraft.url;
  return true;
});
/** Berkas persyaratan terpilih untuk AppFilePreview. */
const previewPersyaratan = computed(() => {
  const p = persyaratan.value.find((row) => row.paket_persyaratan_id === selectedReqId.value) ?? persyaratan.value[0];
  if (!p) return null;
  const e = entries[p.paket_persyaratan_id];
  if (!e) return { judul: p.nama, url: '', fileName: '' };
  if (e.jenis === 'upload' && e.url) return { judul: p.nama, url: e.url, fileName: e.nama || p.nama };
  if (e.jenis === 'profil' && e.vendor_dokumen_id) {
    const opt = (p.profil_options ?? []).find((d) => d.vendor_dokumen_id === e.vendor_dokumen_id);
    if (opt?.url) return { judul: p.nama, url: opt.url, fileName: opt.label || p.nama };
  }
  return { judul: p.nama, url: '', fileName: '' };
});
/** Berkas pakta terpilih: PDF sistem atau scan basah. */
const previewPakta = computed(() => {
  const basah = { judul: 'Scan tandatangan basah', url: paktaBasah.url, fileName: paktaBasah.nama || 'Pakta_Integritas_basah.pdf' };
  const draft = { judul: 'PDF Pakta Integritas', url: paktaDraft.url, fileName: paktaDraft.nama || 'Pakta_Integritas.pdf' };
  if (selectedPakta.value === 'basah') return basah;
  return draft;
});
/** Sumber pratinjau sesuai langkah aktif. */
const previewAktif = computed(() => (step.value === 2 ? previewPakta.value : previewPersyaratan.value));
/** Baris tabel dokumen profil di dialog. */
const dokDlgRows = computed(() => (dokDlg.persyaratan ? profilOptionsFor(dokDlg.persyaratan) : []));

// ============================================================
// HELPERS
// ============================================================
/** Payload result dari respons dispatcher. */
function unwrap(res) {
  return res?.result?.result ?? res?.result;
}

/** Rentang periode pendaftaran. */
function periodeLabel(mulai, selesai) {
  const a = formatDate(mulai, 'DMY');
  const b = formatDate(selesai, 'DMY');
  if (a && b) return `${a} – ${b}`;
  return a || b || '—';
}

/** Batas akhir: tanggal singkat + jam WIB. */
function batasAkhirLabel(v) {
  const tgl = formatDate(v, 'DM3Y');
  const jam = formatDate(v, 'JAM');
  if (!tgl) return '—';
  return jam ? `${tgl}, ${jam.replace(':', '.')} WIB` : tgl;
}

/** Pilih baris persyaratan agar berkasnya tampil di pratinjau. */
function pilihPersyaratan(p) {
  selectedReqId.value = p.paket_persyaratan_id;
}

/** Pastikan ada baris persyaratan terpilih. */
function syncSelectedReq() {
  if (!persyaratan.value.length) {
    selectedReqId.value = '';
    return;
  }
  if (!persyaratan.value.some((p) => p.paket_persyaratan_id === selectedReqId.value)) {
    selectedReqId.value = persyaratan.value[0].paket_persyaratan_id;
  }
}

/** Ambil berkas dari input lalu unggah. */
function onPilihBerkas(p, event) {
  const file = event.target?.files?.[0];
  event.target.value = '';
  if (file) unggah(p, file);
}

/** Entri sudah punya berkas (unggah atau profil). */
function punyaDokumen(e) {
  if (!e) return false;
  if (e.jenis === 'upload') return !!e.url;
  if (e.jenis === 'profil') return !!e.vendor_dokumen_id;
  return false;
}

/** Bersihkan centang pernyataan bila berkas dihapus. */
function syncPernyataanEntri(e) {
  if (!punyaDokumen(e)) e.pernyataan = false;
}

/** Terpenuhi bila ada berkas dan pernyataan dicentang. */
function terpenuhi(e) {
  if (!e) return false;
  return punyaDokumen(e) && e.pernyataan === true;
}

/** Payload satu butir persyaratan untuk apply.submit. */
function itemPayloadForSubmit(p) {
  const e = entries[p.paket_persyaratan_id];
  if (!e || !terpenuhi(e)) return null;
  const base = { paket_persyaratan_id: p.paket_persyaratan_id, pernyataan: true };
  if (e.jenis === 'upload' && e.url) {
    return { ...base, jenis: 'upload', url: e.url, nama: e.nama || undefined };
  }
  if (e.jenis === 'profil' && e.vendor_dokumen_id) {
    return { ...base, jenis: 'profil', vendor_dokumen_id: e.vendor_dokumen_id };
  }
  return null;
}

// ============================================================
// HANDLERS
// ============================================================
/** Muat data wizard dan siapkan entri tiap persyaratan. */
async function load() {
  loadError.value = '';
  try {
    data.value = unwrap(await module(props.moduleId, 'apply', 'get', { paket_id: props.paketId }));
    for (const p of data.value.persyaratan) {
      entries[p.paket_persyaratan_id] = { jenis: 'upload', url: '', nama: '', vendor_dokumen_id: '', pernyataan: false, uploading: false, error: '' };
      const opts = p.profil_options ?? [];
      const allowed = new Set(opts.map((d) => d.vendor_dokumen_id));
      if (entries[p.paket_persyaratan_id].vendor_dokumen_id && !allowed.has(entries[p.paket_persyaratan_id].vendor_dokumen_id)) {
        entries[p.paket_persyaratan_id].vendor_dokumen_id = '';
      }
    }
    syncSelectedReq();
  } catch (e) {
    loadError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Unggah berkas persyaratan lalu simpan URL-nya pada entri. */
async function unggah(p, file) {
  const e = entries[p.paket_persyaratan_id];
  e.uploading = true;
  e.error = '';
  try {
    const res = unwrap(await moduleWithFiles(props.moduleId, 'apply', 'dokumen_upload', { paket_id: props.paketId }, { file }));
    e.jenis = 'upload';
    e.vendor_dokumen_id = '';
    e.url = String(res?.url ?? '');
    e.nama = file.name;
    pilihPersyaratan(p);
  } catch (err) {
    e.error = formatUserFacingError(err);
  } finally {
    e.uploading = false;
  }
}

/** Hapus berkas terpilih pada entri. */
function lepas(p) {
  const e = entries[p.paket_persyaratan_id];
  e.jenis = 'upload';
  e.url = '';
  e.nama = '';
  e.vendor_dokumen_id = '';
  syncPernyataanEntri(e);
}

/** Buka dialog tabel dokumen profil untuk persyaratan ini. */
function bukaDokumenProfil(p) {
  pilihPersyaratan(p);
  dokDlg.persyaratan = p;
  dokDlg.visible = true;
}

/** Pakai satu baris dokumen profil dan tutup dialog. */
function pilihDariProfil(opt) {
  const p = dokDlg.persyaratan;
  if (!p || !opt) return;
  const e = entries[p.paket_persyaratan_id];
  e.jenis = 'profil';
  e.url = '';
  e.vendor_dokumen_id = opt.vendor_dokumen_id;
  e.nama = opt.label;
  e.error = '';
  pilihPersyaratan(p);
  dokDlg.visible = false;
}

/** Pindah langkah. */
function lanjut() {
  if (bisaLanjut.value && step.value < STEPS.length - 1) step.value += 1;
}
function mundur() {
  if (step.value > 0) step.value -= 1;
}

/** Pindah langkah (uji: semua tab aktif bila APPLY_WIZARD_FREE_TABS). */
function goStep(i) {
  if (i < 0 || i >= STEPS.length) return;
  if (!APPLY_WIZARD_FREE_TABS && i > step.value) return;
  step.value = i;
}

/** Generate PDF pakta integritas dari template sistem. */
async function generatePaktaPdf() {
  paktaDraft.generating = true;
  paktaDraft.error = '';
  try {
    const res = unwrap(await module(props.moduleId, 'apply', 'pakta_pdf', { paket_id: props.paketId }));
    paktaDraft.url = String(res?.url ?? '');
    paktaDraft.nama = String(res?.nama ?? 'Pakta_Integritas.pdf');
    selectedPakta.value = 'draft';
  } catch (e) {
    paktaDraft.error = formatUserFacingError(e);
    paktaDraft.url = '';
    paktaDraft.nama = '';
  } finally {
    paktaDraft.generating = false;
  }
}

/** Unggah scan pakta yang sudah ditandatangani basah. */
async function unggahPaktaBasah(file) {
  paktaBasah.uploading = true;
  paktaBasah.error = '';
  try {
    const res = unwrap(await moduleWithFiles(props.moduleId, 'apply', 'pakta_basah_upload', { paket_id: props.paketId }, { file }));
    paktaBasah.url = String(res?.url ?? '');
    paktaBasah.nama = file.name;
    selectedPakta.value = 'basah';
  } catch (e) {
    paktaBasah.error = formatUserFacingError(e);
  } finally {
    paktaBasah.uploading = false;
  }
}

function lepasPaktaBasah() {
  paktaBasah.url = '';
  paktaBasah.nama = '';
  paktaBasah.error = '';
}

/** Kirim Apply setelah konfirmasi. */
async function kirim() {
  const ok = await confirm('Kirim Apply?', 'Apply tidak dapat dibatalkan setelah dikirim. Pastikan semua data sudah benar.', 'Ya, kirim');
  if (!ok) return;
  submitting.value = true;
  submitError.value = '';
  try {
    const items = persyaratan.value.map((p) => itemPayloadForSubmit(p)).filter(Boolean);
    const res = await module(props.moduleId, 'apply', 'submit', {
      paket_id: props.paketId,
      pakta_versi: data.value.pakta.versi,
      pakta_draft_url: paktaDraft.url,
      pakta_basah_url: paktaBasah.url,
      items,
    });
    toast.success(res?.message || 'Apply berhasil dikirim.');
    emit('done', props.paketId);
  } catch (e) {
    submitError.value = formatUserFacingError(e);
  } finally {
    submitting.value = false;
  }
}

// ============================================================
// LIFECYCLE
// ============================================================
watch(step, (v) => {
  if (v === 1) syncSelectedReq();
  if (v === 2 && !paktaDraft.url && !paktaDraft.generating) {
    void generatePaktaPdf();
  }
});

onMounted(load);
</script>

<template>
  <div class="pl-page aw-page">
    <nav class="pl-crumbs" aria-label="Breadcrumb">
      <i class="pi pi-home" aria-hidden="true"></i>
      <template v-if="breadcrumbGroup"><i class="pi pi-angle-right" aria-hidden="true"></i><span>{{ breadcrumbGroup }}</span></template>
      <span class="pl-crumbs-sep">/</span>
      <a href="#" @click.prevent="emit('back')">{{ breadcrumbCurrent || 'Paket Pekerjaan' }}</a>
      <i class="pi pi-angle-right" aria-hidden="true"></i>
      <strong>Pendaftaran</strong>
    </nav>

    <div v-if="loading" class="pl-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>
    <Message v-else-if="loadError" severity="error" :closable="false">{{ loadError }}</Message>

    <template v-else-if="data">
      <header class="aw-hero">
        <div class="aw-hero-main">
          <div class="aw-hero-meta">
            <span class="aw-badge" :class="`aw-badge--${statusDaftar.tone}`">
              <i class="pi pi-check" aria-hidden="true"></i>{{ statusDaftar.label }}
            </span>
            <span v-if="data.nomor || data.paket_kode" class="aw-kode">{{ data.nomor || data.paket_kode }}</span>
          </div>
          <h1 class="aw-title">{{ data.judul }}</h1>
          <p class="aw-lead">{{ data.metode_nama || 'Ikuti langkah pendaftaran sampai pengajuan terkirim.' }}</p>
        </div>
        <aside class="aw-deadline">
          <span class="aw-deadline-ico" aria-hidden="true"><i class="pi pi-calendar"></i></span>
          <div>
            <p class="aw-deadline-label">Batas akhir pendaftaran</p>
            <p class="aw-deadline-value">{{ batasAkhirLabel(data.batas_akhir) }}</p>
            <p class="aw-deadline-hint">Periksa kelengkapan sebelum mengirim</p>
          </div>
        </aside>
      </header>

      <ol class="aw-steps" aria-label="Langkah pendaftaran">
        <li v-for="(s, i) in STEPS" :key="s.title">
          <button
            type="button"
            class="aw-step"
            :class="{ 'aw-step--on': i === step, 'aw-step--done': i < step }"
            :disabled="!APPLY_WIZARD_FREE_TABS && i > step"
            :aria-current="i === step ? 'step' : undefined"
            @click="goStep(i)"
          >
            <span class="aw-step-no">
              <i v-if="i < step" class="pi pi-check" aria-hidden="true"></i>
              <template v-else>{{ i + 1 }}</template>
            </span>
            <span class="aw-step-text">
              <strong>{{ s.title }}</strong>
              <small>{{ s.sub }}</small>
            </span>
          </button>
        </li>
      </ol>

      <div class="aw-grid" :class="{ 'aw-grid--preview': step === 1 || step === 2 }">
        <section class="aw-card">
          <Message v-if="!data.bisa_apply" severity="warn" :closable="false">{{ data.alasan || 'Pendaftaran tidak tersedia untuk paket ini.' }}</Message>

          <!-- ── 1. Pengumuman ── -->
          <div v-if="step === 0" class="aw-body">
            <div class="aw-field">
              <span class="aw-label">Judul Pengadaan</span>
              <strong>{{ data.judul }}</strong>
            </div>
            <div class="aw-field-row">
              <div class="aw-field">
                <span class="aw-label">Periode Pendaftaran</span>
                <strong>{{ periodeLabel(data.mulai, data.batas_akhir) }}</strong>
              </div>
              <div class="aw-field">
                <span class="aw-label">Penyelenggara</span>
                <strong>{{ data.kontak?.nama || 'Panitia Pengadaan' }}</strong>
              </div>
            </div>
            <div class="aw-field-row">
              <div class="aw-field">
                <span class="aw-label">Kontak Panitia</span>
                <strong>{{ data.kontak?.telp || '—' }}</strong>
              </div>
              <div class="aw-field">
                <span class="aw-label">Email Pengadaan</span>
                <a v-if="data.kontak?.email" class="aw-mail" :href="`mailto:${data.kontak.email}`">{{ data.kontak.email }}</a>
                <strong v-else>—</strong>
              </div>
            </div>
            <div class="aw-field">
              <span class="aw-label">Perusahaan Penyedia</span>
              <strong>{{ data.vendor_nama || '—' }}</strong>
            </div>
            <div class="aw-note">
              <span class="aw-label">Uraian Singkat Pekerjaan</span>
              <p>{{ data.uraian || 'Rincian mengikuti dokumen pengumuman resmi.' }}</p>
            </div>
            <label class="aw-check">
              <Checkbox v-model="bacaPengumuman" binary input-id="aw-baca" />
              <span>Saya telah membaca dan memahami informasi pengadaan di atas, serta bersedia melanjutkan proses pendaftaran.</span>
            </label>
          </div>

          <!-- ── 2. Persyaratan ── -->
          <div v-else-if="step === 1" class="aw-body">
            <div class="aw-info">
              <i class="pi pi-info-circle" aria-hidden="true"></i>
              <div>
                <strong>Informasi unggah berkas</strong>
                <p>Gunakan dokumen yang masih berlaku dan dapat dibaca jelas. Berkas dapat diganti sebelum pengajuan dikirim.</p>
              </div>
            </div>
            <p v-if="!persyaratan.length" class="aw-empty">Paket ini tidak memiliki persyaratan khusus. Lanjutkan ke pakta integritas.</p>
            <article
              v-for="p in persyaratan"
              :key="p.paket_persyaratan_id"
              class="aw-doc"
              :class="{
                'aw-doc--ok': terpenuhi(entries[p.paket_persyaratan_id]),
                'aw-doc--on': selectedReqId === p.paket_persyaratan_id,
              }"
              @click="pilihPersyaratan(p)"
            >
              <span class="aw-doc-ico" aria-hidden="true"><i class="pi pi-file"></i></span>
              <div class="aw-doc-main">
                <strong>{{ p.nama }}<span v-if="p.wajib" class="aw-req"> *</span></strong>
                <small>{{ entries[p.paket_persyaratan_id].nama || 'PDF, gambar, Word, atau Excel · maks. 10 MB' }}</small>
                <label class="aw-check aw-check--slim" :class="{ 'aw-check--off': !punyaDokumen(entries[p.paket_persyaratan_id]) }">
                  <Checkbox
                    v-model="entries[p.paket_persyaratan_id].pernyataan"
                    binary
                    :disabled="!punyaDokumen(entries[p.paket_persyaratan_id])"
                    :input-id="`aw-pn-${p.paket_persyaratan_id}`"
                  />
                  <span>Saya menyatakan telah memenuhi persyaratan ini.</span>
                </label>
                <small v-if="entries[p.paket_persyaratan_id].error" class="aw-error" role="alert">{{ entries[p.paket_persyaratan_id].error }}</small>
              </div>
              <div class="aw-doc-actions" @click.stop>
                <label class="aw-pick">
                  <input
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx"
                    :disabled="entries[p.paket_persyaratan_id].uploading"
                    :aria-label="`Unggah berkas ${p.nama}`"
                    @change="onPilihBerkas(p, $event)"
                  />
                  <span><i class="pi pi-upload" aria-hidden="true"></i>{{ entries[p.paket_persyaratan_id].uploading ? 'Mengunggah…' : 'Unggah berkas' }}</span>
                </label>
                <Button
                  label="Dokumen profil"
                  icon="pi pi-folder-open"
                  size="small"
                  severity="secondary"
                  outlined
                  @click="bukaDokumenProfil(p)"
                />
              </div>
            </article>
          </div>

          <!-- ── 3. Pakta ── -->
          <div v-else-if="step === 2" class="aw-body">
            <div class="aw-info">
              <i class="pi pi-info-circle" aria-hidden="true"></i>
              <div>
                <strong>Tandatangan basah</strong>
                <p>Unduh PDF pakta, cetak, tandatangani dan stempel perusahaan, lalu unggah scan atau foto berkas tersebut.</p>
              </div>
            </div>
            <Message v-if="paktaDraft.error" severity="error" :closable="false">{{ paktaDraft.error }}</Message>
            <article class="aw-doc" :class="{ 'aw-doc--ok': !!paktaDraft.url, 'aw-doc--on': selectedPakta === 'draft' }" @click="selectedPakta = 'draft'">
              <span class="aw-doc-ico" aria-hidden="true"><i class="pi pi-file-pdf"></i></span>
              <div class="aw-doc-main">
                <strong>PDF Pakta Integritas</strong>
                <small>{{ paktaDraft.nama || 'Dibuat sistem, lalu diunduh untuk ditandatangani' }}</small>
              </div>
              <div class="aw-doc-actions">
                <Button label="Buat PDF" icon="pi pi-file-pdf" size="small" outlined :loading="paktaDraft.generating" @click="generatePaktaPdf" />
                <a v-if="paktaDraft.url" class="aw-pick" :href="paktaDraft.url" download target="_blank" rel="noopener noreferrer">
                  <span><i class="pi pi-download" aria-hidden="true"></i>Unduh</span>
                </a>
              </div>
            </article>
            <article class="aw-doc" :class="{ 'aw-doc--ok': !!paktaBasah.url, 'aw-doc--on': selectedPakta === 'basah' }" @click="selectedPakta = 'basah'">
              <span class="aw-doc-ico" aria-hidden="true"><i class="pi pi-file"></i></span>
              <div class="aw-doc-main">
                <strong>Scan tandatangan basah <span class="aw-req">*</span></strong>
                <small>{{ paktaBasah.nama || 'PDF atau gambar · maks. 10 MB' }}</small>
                <small v-if="paktaBasah.error" class="aw-error" role="alert">{{ paktaBasah.error }}</small>
              </div>
              <label class="aw-pick">
                <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" :disabled="paktaBasah.uploading" aria-label="Pilih scan pakta" @change="(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) unggahPaktaBasah(f); }" />
                <span><i class="pi pi-upload" aria-hidden="true"></i>{{ paktaBasah.uploading ? 'Mengunggah…' : paktaBasah.url ? 'Ganti Berkas' : 'Pilih Berkas' }}</span>
              </label>
            </article>
          </div>

          <!-- ── 4. Konfirmasi ── -->
          <div v-else class="aw-body">
            <Message v-if="submitError" severity="error" :closable="false">{{ submitError }}</Message>
            <p class="aw-label aw-label--block">Dokumen dan pernyataan perusahaan</p>
            <ul class="aw-confirm">
              <li v-for="item in kelengkapanItems" :key="item.key">
                <span class="aw-doc-ico" aria-hidden="true"><i :class="item.key === 'pakta' ? 'pi pi-shield' : 'pi pi-file'"></i></span>
                <span class="aw-confirm-text">
                  <strong>{{ item.nama }}</strong>
                  <small>{{ item.catatan }}</small>
                </span>
                <span class="aw-pill" :class="item.selesai ? 'aw-pill--ok' : 'aw-pill--wait'">{{ item.selesai ? 'Lengkap' : 'Belum lengkap' }}</span>
              </li>
            </ul>
            <div v-if="kelengkapanSelesai < kelengkapanItems.length" class="aw-warn">
              <i class="pi pi-info-circle" aria-hidden="true"></i>
              <div>
                <strong>Lengkapi persyaratan terlebih dahulu</strong>
                <p>Kembali ke langkah Persyaratan atau Pakta Integritas untuk melengkapi data sebelum mengirim pengajuan.</p>
              </div>
            </div>
          </div>

          <footer class="aw-footer">
            <button type="button" class="aw-link" @click="emit('back')">Batalkan</button>
            <div class="aw-footer-nav">
              <Button v-if="step > 0" label="Sebelumnya" icon="pi pi-arrow-left" severity="secondary" outlined @click="mundur" />
              <Button v-if="step < STEPS.length - 1" label="Selanjutnya" icon="pi pi-arrow-right" icon-pos="right" :disabled="!bisaLanjut" @click="lanjut" />
              <Button v-else label="Kirim Pengajuan" icon="pi pi-send" :loading="submitting" :disabled="!data.bisa_apply || !paktaBasah.url || !paktaDraft.url || kurang.length > 0" @click="kirim" />
            </div>
          </footer>
        </section>

        <aside v-if="step === 1 || step === 2" class="aw-preview" aria-label="Pratinjau berkas">
          <h2 class="aw-preview-title">Pratinjau</h2>
          <p class="aw-preview-sub">{{ previewAktif?.judul || 'Berkas' }}</p>
          <div class="aw-preview-pane">
            <AppFilePreview
              v-if="previewAktif?.url"
              :url="previewAktif.url"
              :file-name="previewAktif.fileName"
              height="100%"
              viewer-default="local"
            />
            <div v-else class="aw-preview-empty">
              <span class="aw-doc-ico" aria-hidden="true"><i class="pi pi-file"></i></span>
              <p>{{ step === 2 ? 'Buat PDF pakta atau unggah scan untuk melihat berkas di sini.' : 'Pilih atau unggah berkas untuk melihat pratinjau di sini.' }}</p>
            </div>
          </div>
        </aside>

        <aside v-if="step !== 1 && step !== 2" class="aw-side" aria-label="Kelengkapan pengajuan">
          <div class="aw-side-card">
            <header class="aw-side-head">
              <span class="aw-side-ico" aria-hidden="true"><i class="pi pi-list"></i></span>
              <div>
                <strong>Kelengkapan Pengajuan</strong>
                <p>Dokumen & pernyataan</p>
              </div>
            </header>
            <p class="aw-side-count"><span>{{ kelengkapanSelesai }} dari {{ kelengkapanItems.length }}</span> lengkap</p>
            <ul class="aw-side-list">
              <li v-for="item in kelengkapanItems" :key="item.key">
                <i :class="item.selesai ? 'pi pi-check-circle' : 'pi pi-circle'" aria-hidden="true"></i>
                <span>
                  <strong>{{ item.nama }}</strong>
                  <small>{{ item.selesai ? 'Lengkap' : 'Belum dilengkapi' }}</small>
                </span>
              </li>
            </ul>
          </div>
          <div class="aw-help">
            <i class="pi pi-info-circle" aria-hidden="true"></i>
            <div>
              <strong>Butuh bantuan?</strong>
              <p>Hubungi panitia pengadaan untuk pertanyaan seputar dokumen dan proses pendaftaran.</p>
            </div>
          </div>
          <a v-if="data.kontak?.email" class="aw-help-link" :href="`mailto:${data.kontak.email}`">
            <i class="pi pi-envelope" aria-hidden="true"></i>Hubungi Panitia
            <i class="pi pi-arrow-right" aria-hidden="true"></i>
          </a>
        </aside>
      </div>

      <AppModalDialog
        v-model:visible="dokDlg.visible"
        variant="primary"
        icon="pi pi-folder-open"
        :title="dokDlg.persyaratan ? dokDlg.persyaratan.nama : 'Dokumen profil'"
        subtitle="Pilih dokumen dari profil perusahaan"
        size="form"
      >
        <DataTable :value="dokDlgRows" size="small" striped-rows data-key="vendor_dokumen_id">
          <Column field="label" header="Dokumen" />
          <Column header="" style="width: 8rem">
            <template #body="{ data: row }">
              <Button label="Pilih" size="small" @click="pilihDariProfil(row)" />
            </template>
          </Column>
          <template #empty>
            <span>Tidak ada dokumen profil yang relevan dan masih berlaku.</span>
          </template>
        </DataTable>
      </AppModalDialog>
    </template>
  </div>
</template>
