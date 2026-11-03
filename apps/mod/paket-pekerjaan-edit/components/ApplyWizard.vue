<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import SelectButton from 'primevue/selectbutton';
import Select from 'primevue/select';
import { useApi } from '@/composables/useApi';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { sisaText } from './pekerjaanStatus.js';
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

/** Langkah wizard. */
const STEPS = ['Pengumuman', 'Persyaratan', 'Pakta Integritas', 'Konfirmasi'];
/** Opsi sumber berkas (pernyataan = checkbox terpisah, bukan tab). */
const JENIS_OPTIONS = [
  { label: 'Unggah berkas', value: 'upload' },
  { label: 'Dokumen profil', value: 'profil' },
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
/** Pemenuhan per persyaratan: id → { jenis, url, nama, vendor_dokumen_id, pernyataan, uploading, error }. */
const entries = reactive({});
/** PDF pakta generate sistem (unduh → tandatangan basah). */
const paktaDraft = reactive({ url: '', nama: '', generating: false, error: '' });
/** Scan pakta basah yang diunggah kembali. */
const paktaBasah = reactive({ url: '', nama: '', uploading: false, error: '' });
/** Sedang mengirim + galat kirim (tampil di halaman, bukan toast). */
const submitting = ref(false);
const submitError = ref('');
/** Persyaratan yang dipilih untuk pratinjau dokumen di panel kanan. */
const selectedReqId = ref('');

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
/** Boleh lanjut dari langkah aktif. */
const bisaLanjut = computed(() => {
  if (APPLY_WIZARD_FREE_TABS) return true;
  if (step.value === 0) return data.value?.bisa_apply === true;
  if (step.value === 1) return kurang.value.length === 0;
  if (step.value === 2) return !!paktaBasah.url;
  return true;
});
/** Pratinjau langkah pakta: scan basah jika ada, else draft PDF. */
const paktaPreview = computed(() => {
  if (paktaBasah.url) {
    return { url: paktaBasah.url, fileName: paktaBasah.nama || 'Pakta_Integritas_basah.pdf' };
  }
  if (paktaDraft.url) {
    return { url: paktaDraft.url, fileName: paktaDraft.nama || 'Pakta_Integritas.pdf' };
  }
  return null;
});
/** Baris persyaratan yang sedang dipilih untuk pratinjau. */
const selectedReq = computed(() => persyaratan.value.find((p) => p.paket_persyaratan_id === selectedReqId.value) ?? null);
/** URL + nama berkas untuk AppFilePreview (upload atau dokumen profil). */
const previewDoc = computed(() => {
  const p = selectedReq.value;
  if (!p) return null;
  const e = entries[p.paket_persyaratan_id];
  if (!e) return null;
  if (e.jenis === 'upload' && e.url) {
    return { url: e.url, fileName: e.nama || p.nama };
  }
  if (e.jenis === 'profil' && e.vendor_dokumen_id) {
    const opt = (selectedReq.value?.profil_options ?? []).find((d) => d.vendor_dokumen_id === e.vendor_dokumen_id);
    if (opt?.url) return { url: opt.url, fileName: opt.label || p.nama };
    const doc = (data.value?.dokumen_profil ?? []).find((d) => d.vendor_dokumen_id === e.vendor_dokumen_id);
    const url = String(doc?.vendor_dokumen_url ?? '').trim();
    if (url) {
      const label = doc?.vendor_dokumen_jenis || doc?.vendor_dokumen_kategori || p.nama;
      return { url, fileName: String(label ?? p.nama) };
    }
  }
  return null;
});

// ============================================================
// HELPERS
// ============================================================
/** Payload result dari respons dispatcher. */
function unwrap(res) {
  return res?.result?.result ?? res?.result;
}

/** Tanggal + jam atau strip. */
function tglJam(v) {
  return v ? formatDate(v, 'HARI_DMY_JAM') : '—';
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

/** Fokus pratinjau ke persyaratan tertentu. */
function pilihPreview(p) {
  selectedReqId.value = p.paket_persyaratan_id;
}

/** Pastikan ada persyaratan terpilih saat langkah Persyaratan aktif. */
function syncSelectedReq() {
  if (!persyaratan.value.length) {
    selectedReqId.value = '';
    return;
  }
  if (!persyaratan.value.some((p) => p.paket_persyaratan_id === selectedReqId.value)) {
    selectedReqId.value = persyaratan.value[0].paket_persyaratan_id;
  }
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
    e.url = String(res?.url ?? '');
    e.nama = file.name;
    pilihPreview(p);
  } catch (err) {
    e.error = formatUserFacingError(err);
  } finally {
    e.uploading = false;
  }
}

/** Hapus berkas terpilih pada entri. */
function lepas(p) {
  const e = entries[p.paket_persyaratan_id];
  e.url = '';
  e.nama = '';
  syncPernyataanEntri(e);
}

/** Ganti sumber berkas: bersihkan unggah/profil. */
function gantiJenis(p) {
  const e = entries[p.paket_persyaratan_id];
  if (e.jenis !== 'upload' && e.jenis !== 'profil') e.jenis = 'upload';
  e.url = '';
  e.nama = '';
  e.vendor_dokumen_id = '';
  e.error = '';
  syncPernyataanEntri(e);
  pilihPreview(p);
}

/** Profil dipilih/dihapus — reset pernyataan bila kosong. */
function onProfilChange(p) {
  syncPernyataanEntri(entries[p.paket_persyaratan_id]);
  pilihPreview(p);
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
  <div class="pl-page">
    <nav class="pl-crumbs" aria-label="Breadcrumb">
      <i class="pi pi-home" aria-hidden="true"></i>
      <template v-if="breadcrumbGroup"><i class="pi pi-angle-right" aria-hidden="true"></i><span>{{ breadcrumbGroup }}</span></template>
      <span class="pl-crumbs-sep">/</span>
      <a href="#" @click.prevent="emit('back')">{{ breadcrumbCurrent || 'Paket Pekerjaan' }}</a>
      <i class="pi pi-angle-right" aria-hidden="true"></i>
      <strong>Apply Paket</strong>
    </nav>

    <div v-if="loading" class="pl-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>
    <Message v-else-if="loadError" severity="error" :closable="false">{{ loadError }}</Message>

    <template v-else-if="data">
      <header class="pl-head">
        <div class="min-w-0">
          <h1 class="pl-title">Apply: {{ data.judul }}</h1>
          <p class="pl-subtitle">{{ data.metode_nama || 'Tender' }}<template v-if="data.nomor"> • {{ data.nomor }}</template></p>
        </div>
      </header>

      <ol class="pp-steps" aria-label="Langkah Apply">
        <li v-for="(s, i) in STEPS" :key="s">
          <button
            type="button"
            class="pp-step"
            :class="{ 'pp-step--on': i === step, 'pp-step--done': i < step }"
            :disabled="!APPLY_WIZARD_FREE_TABS && i > step"
            :aria-current="i === step ? 'step' : undefined"
            :aria-label="`Langkah ${i + 1}: ${s}`"
            @click="goStep(i)"
          >
            <i :class="i < step ? 'pi pi-check-circle' : 'pi pi-circle'" aria-hidden="true"></i>{{ i + 1 }}. {{ s }}
          </button>
        </li>
      </ol>
      <Message v-if="APPLY_WIZARD_FREE_TABS" severity="info" :closable="false" class="pp-free-tabs-hint">
        Mode uji: semua langkah bisa diklik. Validasi tetap berlaku saat Kirim Apply.
      </Message>

      <Message v-if="!data.bisa_apply" severity="warn" :closable="false">{{ data.alasan || 'Apply tidak tersedia untuk paket ini.' }}</Message>

      <!-- ── 1. Pengumuman ── -->
      <section v-if="step === 0" class="pl-d-card pp-section">
        <h2 class="pl-d-card-title"><i class="pi pi-megaphone" aria-hidden="true"></i>Ringkasan pengumuman</h2>
        <dl class="pl-d-dl">
          <dt>Judul</dt><dd><strong>{{ data.judul }}</strong></dd>
          <dt>Periode</dt><dd>{{ tglJam(data.mulai) }} – {{ tglJam(data.batas_akhir) }} <span class="pp-sisa" :class="{ 'pp-sisa--segera': data.segera }">{{ sisaText(data) }}</span></dd>
          <dt>Kontak</dt><dd>{{ [data.kontak?.nama, data.kontak?.telp, data.kontak?.email].filter(Boolean).join(' · ') || '—' }}</dd>
          <dt>Uraian</dt><dd class="pp-uraian">{{ data.uraian || '—' }}</dd>
        </dl>
        <p class="pp-muted">Penyedia: <strong>{{ data.vendor_nama || '—' }}</strong></p>
      </section>

      <!-- ── 2. Persyaratan (form kiri · pratinjau kanan) ── -->
      <section v-else-if="step === 1" class="pp-apply-split">
        <div class="pp-apply-split-main pp-section">
          <Message v-if="kurang.length" severity="warn" :closable="false">Persyaratan wajib belum lengkap: {{ kurang.join(', ') }}.</Message>
          <p v-if="!persyaratan.length" class="pp-muted">Paket ini tidak memiliki persyaratan khusus. Lanjutkan ke pakta integritas.</p>
          <article
            v-for="p in persyaratan"
            :key="p.paket_persyaratan_id"
            class="pp-req"
            :class="{
              'pp-req--ok': terpenuhi(entries[p.paket_persyaratan_id]),
              'pp-req--on': selectedReqId === p.paket_persyaratan_id,
            }"
            @click="pilihPreview(p)"
          >
            <div class="pp-req-head">
              <div>
                <strong>{{ p.nama }}</strong><small v-if="p.wajib"> (wajib)</small>
                <span v-if="p.keterangan" class="pp-muted"> — {{ p.keterangan }}</span>
              </div>
              <SelectButton v-model="entries[p.paket_persyaratan_id].jenis" :options="JENIS_OPTIONS" option-label="label" option-value="value" :allow-empty="false" size="small" :aria-label="`Cara memenuhi ${p.nama}`" @update:model-value="gantiJenis(p)" @click.stop />
            </div>
            <template v-if="entries[p.paket_persyaratan_id].jenis === 'upload'">
              <AppFileDropzone
                :url="entries[p.paket_persyaratan_id].url"
                :file-name="entries[p.paket_persyaratan_id].nama"
                :uploading="entries[p.paket_persyaratan_id].uploading"
                accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx"
                hint="PDF, gambar, Word, atau Excel · Maks. 10 MB"
                @select="(f) => unggah(p, f)"
                @clear="lepas(p)"
                @invalid="(m) => (entries[p.paket_persyaratan_id].error = m)"
                @click.stop
              />
            </template>
            <template v-else-if="entries[p.paket_persyaratan_id].jenis === 'profil'">
              <Select
                v-model="entries[p.paket_persyaratan_id].vendor_dokumen_id"
                :options="profilOptionsFor(p)"
                option-label="label"
                option-value="value"
                filter
                show-clear
                size="small"
                placeholder="Pilih dokumen dari profil Anda"
                class="w-full"
                :aria-label="`Dokumen profil untuk ${p.nama}`"
                @update:model-value="onProfilChange(p)"
                @click.stop
              />
              <small v-if="!profilOptionsFor(p).length" class="pp-muted">Tidak ada dokumen profil yang relevan dan aktif untuk persyaratan ini. Unggah berkas atau lengkapi profil terlebih dahulu.</small>
            </template>
            <label
              class="pp-req-opts pp-req-pernyataan"
              :class="{ 'pp-req-pernyataan--off': !punyaDokumen(entries[p.paket_persyaratan_id]) }"
              :title="punyaDokumen(entries[p.paket_persyaratan_id]) ? '' : 'Unggah atau pilih dokumen profil terlebih dahulu.'"
              @click.stop
            >
              <Checkbox
                v-model="entries[p.paket_persyaratan_id].pernyataan"
                binary
                :disabled="!punyaDokumen(entries[p.paket_persyaratan_id])"
                :input-id="`pp-pn-${p.paket_persyaratan_id}`"
              />
              <span>Saya menyatakan telah memenuhi persyaratan ini dan siap membuktikannya bila diminta.</span>
            </label>
            <small v-if="entries[p.paket_persyaratan_id].error" class="pp-alasan" role="alert">{{ entries[p.paket_persyaratan_id].error }}</small>
          </article>
        </div>
        <aside class="pp-apply-split-preview" aria-label="Pratinjau dokumen">
          <h2 class="pp-preview-title">Pratinjau dokumen</h2>
          <p v-if="selectedReq" class="pp-preview-sub">{{ selectedReq.nama }}</p>
          <div class="pp-preview-pane">
            <AppFilePreview
              v-if="previewDoc"
              :url="previewDoc.url"
              :file-name="previewDoc.fileName"
              height="100%"
            />
            <div v-else class="pp-preview-empty">
              <span class="pp-preview-empty-ico"><i class="pi pi-file" aria-hidden="true"></i></span>
              <p>Unggah berkas atau pilih dokumen profil untuk melihat pratinjau di sini.</p>
            </div>
          </div>
        </aside>
      </section>

      <!-- ── 3. Pakta integritas ── -->
      <section v-else-if="step === 2" class="pp-apply-split">
        <div class="pp-apply-split-main pp-section pp-pakta">
          <h2 class="pl-d-card-title"><i class="pi pi-shield" aria-hidden="true"></i>Pakta Integritas</h2>
          <p class="pp-muted">
            Unduh PDF pakta dari sistem, cetak, tandatangani basah dan stempel perusahaan, lalu unggah scan/foto berkas tersebut.
          </p>
          <Message v-if="paktaDraft.error" severity="error" :closable="false">{{ paktaDraft.error }}</Message>
          <div class="pp-pakta-actions">
            <Button
              label="Generate PDF"
              icon="pi pi-file-pdf"
              size="small"
              outlined
              :loading="paktaDraft.generating"
              aria-label="Generate PDF pakta integritas"
              @click="generatePaktaPdf"
            />
            <a
              v-if="paktaDraft.url"
              class="pp-pakta-dl"
              :href="paktaDraft.url"
              download
              target="_blank"
              rel="noopener noreferrer"
            >
              <i class="pi pi-download" aria-hidden="true"></i>
              Unduh PDF pakta
            </a>
          </div>
          <h3 class="pp-pakta-upload-title">Upload Dokumen Signed</h3>
          <AppFileDropzone
            :url="paktaBasah.url"
            :file-name="paktaBasah.nama"
            :uploading="paktaBasah.uploading"
            accept=".pdf,.png,.jpg,.jpeg,.webp"
            hint="Scan/foto pakta basah · PDF atau gambar · Maks. 10 MB"
            @select="(f) => unggahPaktaBasah(f)"
            @clear="lepasPaktaBasah"
            @invalid="(m) => (paktaBasah.error = m)"
          />
          <small v-if="paktaBasah.error" class="pp-alasan" role="alert">{{ paktaBasah.error }}</small>
        </div>
        <aside class="pp-apply-split-preview" aria-label="Pratinjau pakta integritas">
          <div class="pp-preview-pane">
            <AppFilePreview
              v-if="paktaPreview"
              :url="paktaPreview.url"
              :file-name="paktaPreview.fileName"
              height="100%"
              viewer-default="local"
            />
            <div v-else class="pp-preview-empty">
              <span class="pp-preview-empty-ico"><i class="pi pi-file-pdf" aria-hidden="true"></i></span>
              <p>Generate PDF pakta untuk pratinjau, lalu unggah versi yang sudah ditandatangani basah.</p>
            </div>
          </div>
        </aside>
      </section>

      <!-- ── 4. Konfirmasi ── -->
      <section v-else class="pl-d-card pp-section">
        <h2 class="pl-d-card-title"><i class="pi pi-check-square" aria-hidden="true"></i>Konfirmasi</h2>
        <Message v-if="submitError" severity="error" :closable="false">{{ submitError }}</Message>
        <p class="pp-muted">Periksa kembali data Apply Anda sebelum dikirim.</p>
        <ul class="pp-list">
          <li v-for="p in persyaratan" :key="p.paket_persyaratan_id">
            {{ p.nama }} — <strong>{{ terpenuhi(entries[p.paket_persyaratan_id]) ? 'Terpenuhi' : p.wajib ? 'Belum' : 'Tidak dilampirkan' }}</strong>
          </li>
          <li>Pakta integritas — <strong>{{ paktaBasah.url ? 'Terunggah (basah)' : 'Belum' }}</strong></li>
        </ul>
      </section>

      <footer class="pp-footer">
        <Button label="Batal" severity="secondary" outlined size="small" @click="emit('back')" />
        <div class="pl-d-actions">
          <Button v-if="step > 0" label="Sebelumnya" icon="pi pi-arrow-left" severity="secondary" outlined size="small" @click="mundur" />
          <Button v-if="step < STEPS.length - 1" label="Lanjut" icon="pi pi-arrow-right" icon-pos="right" size="small" :disabled="!bisaLanjut" @click="lanjut" />
          <Button v-else label="Kirim Apply" icon="pi pi-send" size="small" :loading="submitting" :disabled="!data.bisa_apply || !paktaBasah.url || !paktaDraft.url || kurang.length > 0" @click="kirim" />
        </div>
      </footer>
    </template>
  </div>
</template>
