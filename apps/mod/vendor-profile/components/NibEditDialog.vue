<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import DatePicker from 'primevue/datepicker';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import { useApi } from '@/composables/useApi';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** Visibilitas dialog. */
  visible: { type: Boolean, default: false },
  /** ID modul dispatcher (`vendor-profile`). */
  moduleId: { type: String, required: true },
  /** vendor_id milik akun. */
  vendorId: { type: String, required: true },
  /** Baris NIB yang diubah (null = tambah). */
  nib: { type: Object, default: null },
  /** Daftar kode KBLI saat ini. */
  kbli: { type: Array, default: () => [] },
  /** Jenis kelengkapan aktif dari katalog. */
  jenis: { type: Array, default: () => [] },
});
const emit = defineEmits(['update:visible', 'saved']);

// ============================================================
// COMPOSABLES
// ============================================================
const { module, moduleWithFiles } = useApi();
const toast = useToast();
const { formatDate, formatUserFacingError } = useUtils();

// ============================================================
// STATE
// ============================================================
/** Isian form NIB. */
const form = reactive({
  vendor_dokumen_nomor: '',
  vendor_dokumen_tgl_terbit: null,
  vendor_dokumen_pemberi: '',
  vendor_dokumen_url: '',
});
/** Ukuran berkas terakhir diunggah (byte). */
const fileSize = ref(0);
/** Pratinjau lokal (blob:) segera setelah pilih berkas, sebelum/URL server siap. */
const localPreviewUrl = ref('');
/** Nama berkas lokal untuk deteksi tipe. */
const localFileName = ref('');
/** Sedang unggah / simpan. */
const uploading = ref(false);
const saving = ref(false);
/** Galat di dalam dialog. */
const error = ref('');
/** Kode KBLI yang diedit di dialog. */
const kbliList = ref([]);
/** Dialog pilih KBLI. */
const showKbli = ref(false);
const kbliPick = ref(null);
const kbliOptions = ref([]);
const kbliLoading = ref(false);

// ============================================================
// COMPUTED
// ============================================================
/** Mode ubah vs tambah. */
const editing = computed(() => Boolean(props.nib?.vendor_dokumen_id));
/** Kelengkapan isian wajib (nomor 13 digit + berkas disarankan). */
const requiredOk = computed(() => /^\d{13}$/.test(String(form.vendor_dokumen_nomor ?? '').trim()));
const percent = computed(() => {
  let n = 0;
  if (requiredOk.value) n += 1;
  if (form.vendor_dokumen_tgl_terbit) n += 1;
  if (String(form.vendor_dokumen_url ?? '').trim()) n += 1;
  return Math.round((n / 3) * 100);
});
/** Baris ringkasan singkat di atas pratinjau. */
const summaryRows = computed(() => [
  { icon: 'pi pi-hashtag', label: 'Nomor NIB', value: form.vendor_dokumen_nomor },
  {
    icon: 'pi pi-calendar',
    label: 'Tanggal Terbit',
    value: form.vendor_dokumen_tgl_terbit ? formatDate(form.vendor_dokumen_tgl_terbit, 'DMY') : '',
  },
  { icon: 'pi pi-list', label: 'KBLI', value: `${kbliList.value.length} kode` },
]);
/** URL yang ditampilkan di panel pratinjau (blob lokal diutamakan). */
const previewUrl = computed(() => localPreviewUrl.value || String(form.vendor_dokumen_url ?? '').trim());
/** Nama berkas untuk pratinjau / deteksi PDF. */
const previewName = computed(() => {
  if (localFileName.value) return localFileName.value;
  const u = String(form.vendor_dokumen_url ?? '').trim();
  if (!u) return '';
  try {
    const path = u.includes('://') ? new URL(u).pathname : u;
    return decodeURIComponent(path.split('/').filter(Boolean).pop() || 'NIB.pdf');
  } catch {
    return 'NIB.pdf';
  }
});
/** MIME/hint untuk AppDocumentPreview (deteksi PDF vs gambar). */
const previewMimeHint = computed(() => {
  const name = previewName.value.toLowerCase();
  if (/\.(png|jpe?g|webp|gif)(\?|$)/i.test(name)) return 'image/*';
  if (/\.pdf(\?|$)/i.test(name) || previewUrl.value.startsWith('blob:')) return 'application/pdf';
  if (/\.pdf(\?|$)/i.test(previewUrl.value)) return 'application/pdf';
  return '';
});

// ============================================================
// HELPERS
// ============================================================
/** Lepas blob URL lokal. */
function revokeLocalPreview() {
  if (localPreviewUrl.value) {
    URL.revokeObjectURL(localPreviewUrl.value);
    localPreviewUrl.value = '';
  }
  localFileName.value = '';
}

/** Buat blob URL dengan MIME pasti agar penampil PDF langsung menampilkan isi. */
function makeLocalPreviewUrl(file) {
  const name = String(file?.name ?? 'NIB.pdf');
  const isImg = /\.(png|jpe?g|webp|gif)$/i.test(name) || String(file?.type || '').startsWith('image/');
  const mime = isImg
    ? (file.type || 'image/png')
    : (file.type && file.type !== 'application/octet-stream' ? file.type : 'application/pdf');
  const blob = file.type === mime ? file : new Blob([file], { type: mime });
  return URL.createObjectURL(blob);
}

/** Isi form dari props saat dialog dibuka. */
function resetFromProps() {
  revokeLocalPreview();
  const row = props.nib || {};
  form.vendor_dokumen_nomor = String(row.vendor_dokumen_nomor ?? '');
  form.vendor_dokumen_tgl_terbit = row.vendor_dokumen_tgl_terbit ? new Date(row.vendor_dokumen_tgl_terbit) : null;
  form.vendor_dokumen_pemberi = String(row.vendor_dokumen_pemberi ?? '');
  form.vendor_dokumen_url = String(row.vendor_dokumen_url ?? '');
  fileSize.value = 0;
  error.value = '';
  kbliList.value = Array.isArray(props.kbli) ? [...props.kbli.map((k) => String(k))] : [];
}

watch(
  () => props.visible,
  (on) => {
    if (on) resetFromProps();
    else revokeLocalPreview();
  },
);

/** Tanggal ke string ISO date (YYYY-MM-DD) untuk API. */
function toDateParam(v) {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// ============================================================
// ACTIONS
// ============================================================
/** Cari KBLI di master. */
async function searchKbli(keyword) {
  kbliLoading.value = true;
  try {
    const res = await module(props.moduleId, 'vendor', 'kbli_picklist', { keyword: keyword || undefined });
    const rows = Array.isArray(res.result) ? res.result : (res.result?.result ?? []);
    kbliOptions.value = rows.map((r) => ({ label: `${r.kbli_kode} — ${r.kbli_nama}`, value: r.kbli_kode }));
  } catch {
    kbliOptions.value = [];
  } finally {
    kbliLoading.value = false;
  }
}

/** Buka dialog pilih KBLI. */
async function openKbli() {
  kbliPick.value = null;
  showKbli.value = true;
  if (!kbliOptions.value.length) await searchKbli('');
}

/** Tambah kode KBLI ke daftar lokal. */
function addKbli() {
  const kode = kbliPick.value;
  if (!kode || kbliList.value.includes(kode)) {
    showKbli.value = false;
    return;
  }
  kbliList.value = [...kbliList.value, kode];
  showKbli.value = false;
}

/** Hapus kode KBLI dari daftar lokal. */
function removeKbli(kode) {
  kbliList.value = kbliList.value.filter((k) => k !== kode);
}

/** Kosongkan berkas NIB. */
function clearFile() {
  revokeLocalPreview();
  form.vendor_dokumen_url = '';
  fileSize.value = 0;
}

/** Unggah berkas NIB; pratinjau blob langsung di panel kanan. */
async function onUpload(file) {
  uploading.value = true;
  error.value = '';
  revokeLocalPreview();
  localFileName.value = String(file?.name ?? 'NIB.pdf');
  // Pratinjau segera (sebelum unggah selesai) dengan MIME yang benar
  localPreviewUrl.value = makeLocalPreviewUrl(file);
  try {
    const res = await moduleWithFiles(
      props.moduleId,
      'vendor',
      'file_upload',
      { vendor_id: props.vendorId, purpose: 'dokumen' },
      { file },
    );
    const out = res?.result?.result ?? res?.result ?? res;
    form.vendor_dokumen_url = String(out?.url ?? '');
    fileSize.value = file.size;
    toast.success(res?.message || 'Berkas diunggah.');
  } catch (e) {
    error.value = formatUserFacingError(e);
  } finally {
    uploading.value = false;
  }
}

/** Simpan NIB + KBLI. */
async function save() {
  if (!requiredOk.value) {
    error.value = 'Nomor NIB wajib 13 digit angka.';
    return;
  }
  saving.value = true;
  error.value = '';
  try {
    const payload = {
      vendor_id: props.vendorId,
      vendor_dokumen_kategori: 'nib',
      vendor_dokumen_nomor: String(form.vendor_dokumen_nomor).trim(),
      vendor_dokumen_tgl_terbit: toDateParam(form.vendor_dokumen_tgl_terbit),
      vendor_dokumen_pemberi: String(form.vendor_dokumen_pemberi ?? '').trim() || null,
      vendor_dokumen_url: String(form.vendor_dokumen_url ?? '').trim() || null,
      vendor_dokumen_jenis: 'NIB',
    };
    const nibType = (props.jenis ?? []).find((t) => t.kode === 'NIB');
    if (nibType?.vendor_requirement_type_id) {
      payload.requirement_type_id = nibType.vendor_requirement_type_id;
      payload.vendor_dokumen_jenis = nibType.nama || 'NIB';
    }
    if (editing.value) {
      payload.vendor_dokumen_id = props.nib.vendor_dokumen_id;
      await module(props.moduleId, 'vendor_dokumen', 'update', payload);
    } else {
      await module(props.moduleId, 'vendor_dokumen', 'insert', payload);
    }
    await module(props.moduleId, 'vendor', 'update', {
      vendor_id: props.vendorId,
      vendor_kbli: kbliList.value,
    });
    toast.success(editing.value ? 'NIB diperbarui.' : 'NIB disimpan.');
    emit('update:visible', false);
    emit('saved');
  } catch (e) {
    error.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <AppFormDialog
    :visible="visible"
    dialog-class="pd-nib-afd"
    width="min(72rem, 96vw)"
    icon="pi pi-file"
    :title="editing ? 'Ubah Nomor Induk Berusaha (NIB)' : 'Tambah Nomor Induk Berusaha (NIB)'"
    :badge="editing ? 'Ubah Data' : 'Data Baru'"
    subtitle="Lengkapi data legalitas dan unggah dokumen pendukung."
    :save-label="editing ? 'Simpan Perubahan' : 'Simpan NIB'"
    :saving="saving"
    :error="error"
    :percent="percent"
    :valid="requiredOk"
    :summary-rows="summaryRows"
    summary-title="Pratinjau Dokumen"
    summary-subtitle="PDF atau gambar yang diunggah tampil di sini."
    info="Pastikan data sesuai dengan dokumen resmi yang diterbitkan melalui OSS."
    @update:visible="(v) => emit('update:visible', v)"
    @save="save"
  >
    <section class="afd-section">
      <div class="afd-section-head">
        <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-file"></i></span>
        <div>
          <h3 class="afd-section-title">Informasi NIB</h3>
          <p class="afd-section-hint">Masukkan detail NIB sesuai dokumen yang diterbitkan melalui OSS.</p>
        </div>
      </div>
      <div class="afd-grid">
        <div class="afd-field">
          <label for="pd-nib-nomor">Nomor NIB <span class="afd-req">*</span></label>
          <InputText id="pd-nib-nomor" v-model="form.vendor_dokumen_nomor" size="small" class="w-full" maxlength="13" inputmode="numeric" />
          <small class="afd-hint" :class="requiredOk ? 'afd-hint--ok' : form.vendor_dokumen_nomor ? 'afd-hint--warn' : ''">
            <i v-if="requiredOk" class="pi pi-check-circle" aria-hidden="true"></i>
            NIB terdiri dari 13 digit angka.
          </small>
        </div>
        <div class="afd-field">
          <label for="pd-nib-terbit">Tanggal Terbit</label>
          <DatePicker
            v-model="form.vendor_dokumen_tgl_terbit"
            input-id="pd-nib-terbit"
            date-format="dd MM yy"
            show-icon
            size="small"
            class="w-full"
          />
        </div>
        <div class="afd-field afd-span-2">
          <label for="pd-nib-pemberi">Pemberi Izin</label>
          <InputText id="pd-nib-pemberi" v-model="form.vendor_dokumen_pemberi" size="small" class="w-full" placeholder="OSS / lembaga penerbit" />
        </div>
      </div>
    </section>

    <section class="afd-section">
      <div class="afd-section-head">
        <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-cloud-upload"></i></span>
        <div>
          <h3 class="afd-section-title">Dokumen Pendukung</h3>
          <p class="afd-section-hint">Unggah salinan NIB (PDF atau gambar).</p>
        </div>
      </div>
      <AppFileDropzone
        :url="form.vendor_dokumen_url"
        :size="fileSize"
        :uploading="uploading"
        accept=".pdf,.png,.jpg,.jpeg,.webp"
        hint="PDF, JPG, atau PNG · Maks. 10 MB"
        @select="onUpload"
        @clear="clearFile"
        @invalid="(msg) => (error = msg)"
      />
    </section>

    <section class="afd-section">
      <div class="afd-section-head">
        <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-list"></i></span>
        <div class="min-w-0 flex-1">
          <h3 class="afd-section-title">Kegiatan Usaha (KBLI)</h3>
          <p class="afd-section-hint">Tambahkan kode KBLI yang tercantum pada NIB.</p>
        </div>
        <Button label="Tambah KBLI" icon="pi pi-plus" size="small" severity="secondary" outlined @click="openKbli" />
      </div>
      <p v-if="!kbliList.length" class="afd-section-hint" style="margin: 0">Belum ada KBLI.</p>
      <ul v-else class="pd-nib-dlg-chips">
        <li v-for="k in kbliList" :key="k" class="pd-nib-dlg-chip">
          <span>{{ k }}</span>
          <button type="button" class="pd-nib-dlg-chip-x" :aria-label="`Hapus ${k}`" @click="removeKbli(k)">
            <i class="pi pi-times" aria-hidden="true"></i>
          </button>
        </li>
      </ul>
    </section>

    <template #summary-extra>
      <div class="pd-nib-dlg-preview" aria-live="polite">
        <AppDocumentPreview
          v-if="previewUrl"
          :key="previewUrl"
          :url="previewUrl"
          :file-name="previewName"
          :mime-or-ext="previewMimeHint"
        />
        <div v-else class="pd-nib-dlg-preview-empty">
          <i class="pi pi-file-pdf" aria-hidden="true"></i>
          <p>Unggah berkas PDF untuk melihat pratinjau di sini.</p>
        </div>
      </div>
    </template>
  </AppFormDialog>

  <AppModalDialog
    v-model:visible="showKbli"
    variant="primary"
    icon="pi pi-list"
    title="Tambah KBLI"
    subtitle="Cari berdasarkan kode atau nama"
    size="md"
  >
    <Select
      v-model="kbliPick"
      :options="kbliOptions"
      option-label="label"
      option-value="value"
      filter
      :loading="kbliLoading"
      placeholder="Ketik kode atau nama KBLI"
      class="w-full"
      @filter="(e) => searchKbli(e.value)"
    />
    <template #footer>
      <Button label="Batal" severity="secondary" outlined @click="showKbli = false" />
      <Button label="Tambah" icon="pi pi-check" :disabled="!kbliPick" @click="addKbli" />
    </template>
  </AppModalDialog>
</template>
