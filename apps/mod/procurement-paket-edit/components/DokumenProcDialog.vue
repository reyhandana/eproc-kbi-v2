<script setup>
/**
 * Dialog tambah/ubah dokumen pengadaan ProcReq — form kiri, preview kanan setelah unggah.
 */
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
import DatePicker from 'primevue/datepicker';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import {
  DOKUMEN_AKSES_OPTIONS,
  dokumenAksesLabel,
  dokumenAksesPublik,
  normalizeDokumenAkses,
} from './dokumenAkses.js';

const visible = defineModel('visible', { type: Boolean, default: false });
const props = defineProps({
  /** Baris yang diubah; null = tambah. */
  item: { type: Object, default: null },
  saving: { type: Boolean, default: false },
  error: { type: String, default: '' },
});
const emit = defineEmits(['save']);

/** Opsi tingkat akses dokumen. */
const AKSES_OPTIONS = DOKUMEN_AKSES_OPTIONS;

/** Draf isian dialog. */
const form = reactive({
  jenis: '',
  nomor: '',
  nama: '',
  tanggal: null,
  akses: 'internal',
});
/** Berkas baru (opsional saat ubah jika URL sudah ada). */
const file = ref(null);
/** URL berkas yang sudah tersimpan. */
const existingUrl = ref('');
/** Galat validasi lokal. */
const localError = ref('');
/** Object URL untuk preview berkas lokal (dicabut saat diganti/tutup). */
const previewObjectUrl = ref('');

/** Mode ubah (bukan tambah). */
const isEdit = computed(() => Boolean(props.item));

/** Parse tanggal ISO / yyyy-mm-dd ke Date. */
function fromIso(val) {
  if (!val) return null;
  const d = new Date(String(val).length === 10 ? `${val}T00:00:00` : val);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Cabut object URL preview agar tidak bocor memori. */
function revokePreview() {
  if (previewObjectUrl.value) {
    URL.revokeObjectURL(previewObjectUrl.value);
    previewObjectUrl.value = '';
  }
}

/** Sumber preview: berkas lokal atau URL tersimpan. */
const previewSrc = computed(() => previewObjectUrl.value || String(existingUrl.value || '').trim());

/** Nama berkas untuk preview. */
const previewName = computed(() => {
  if (file.value?.name) return file.value.name;
  if (form.nama) return form.nama;
  const u = String(existingUrl.value || '');
  if (!u) return '';
  const parts = u.split('/');
  return parts[parts.length - 1] || 'Berkas';
});

/** Tipe preview: image | pdf | other | empty. */
const previewKind = computed(() => {
  const name = (file.value?.name || previewName.value || previewSrc.value || '').toLowerCase();
  if (!previewSrc.value) return 'empty';
  if (/\.(png|jpe?g|webp|gif)$/i.test(name) || (file.value?.type || '').startsWith('image/')) return 'image';
  if (/\.pdf$/i.test(name) || (file.value?.type || '') === 'application/pdf') return 'pdf';
  return 'other';
});

watch(visible, (v) => {
  if (!v) {
    revokePreview();
    return;
  }
  const it = props.item;
  form.jenis = it?.jenis ?? '';
  form.nomor = it?.nomor ?? '';
  form.nama = it?.nama ?? '';
  form.tanggal = it?.tanggal ? fromIso(it.tanggal) : null;
  form.akses = normalizeDokumenAkses(it?.akses, it?.publik);
  existingUrl.value = it?.url ?? '';
  file.value = null;
  localError.value = '';
  revokePreview();
});

onBeforeUnmount(() => revokePreview());

/** Form siap disimpan. */
const valid = computed(() => String(form.jenis).trim() !== '' && (!!file.value || !!existingUrl.value));

/** Ringkasan panel kanan (di atas preview). */
const summaryRows = computed(() => [
  { icon: 'pi pi-tag', label: 'Jenis', value: form.jenis },
  { icon: 'pi pi-hashtag', label: 'Nomor', value: form.nomor },
  { icon: 'pi pi-file', label: 'Nama', value: form.nama || file.value?.name },
  { icon: 'pi pi-lock', label: 'Hak akses', value: dokumenAksesLabel(form.akses) },
]);

/** Setelah pilih berkas: isi nama + buat preview. */
function pilihBerkas(f) {
  file.value = f;
  localError.value = '';
  if (!form.nama) form.nama = f.name;
  revokePreview();
  previewObjectUrl.value = URL.createObjectURL(f);
}

/** Hapus berkas lokal; URL tersimpan tetap (mode ubah). */
function clearBerkas() {
  file.value = null;
  revokePreview();
  if (!isEdit.value) existingUrl.value = '';
}

/** Kirim payload ke induk. */
function onSave() {
  if (!valid.value) {
    localError.value = 'Jenis dokumen dan berkas wajib diisi.';
    return;
  }
  const akses = normalizeDokumenAkses(form.akses);
  emit('save', {
    jenis: form.jenis.trim(),
    nomor: form.nomor.trim(),
    nama: form.nama.trim(),
    tanggal: form.tanggal,
    akses,
    publik: dokumenAksesPublik(akses),
    file: file.value,
    url: existingUrl.value,
  });
}
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-paperclip"
    :title="isEdit ? 'Ubah Dokumen Pengadaan' : 'Tambah Dokumen Pengadaan'"
    :badge="isEdit ? 'Ubah Data' : 'Data Baru'"
    subtitle="Unggah berkas dan atur tingkat berbagi"
    :save-label="isEdit ? 'Simpan Perubahan' : 'Simpan Dokumen'"
    :saving="saving"
    :save-disabled="!valid"
    :error="localError || error"
    :valid="valid"
    :summary-rows="summaryRows"
    summary-title="Pratinjau &amp; ringkasan"
    summary-subtitle="Pratinjau muncul setelah berkas dipilih atau sudah tersimpan."
    width="min(72rem, 98vw)"
    @update:visible="(v) => (visible = v)"
    @save="onSave"
  >
    <section class="afd-section">
      <div class="afd-section-head">
        <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-info-circle"></i></span>
        <div>
          <h3 class="afd-section-title">Informasi dokumen</h3>
          <p class="afd-section-hint">Jenis, identitas, dan tingkat akses berbagi.</p>
        </div>
      </div>
      <div class="afd-grid">
        <div class="afd-field">
          <label for="dpd-jenis">Jenis dokumen <span class="afd-req">*</span></label>
          <InputText id="dpd-jenis" v-model="form.jenis" size="small" class="w-full" maxlength="128" />
        </div>
        <div class="afd-field">
          <label for="dpd-nomor">Nomor</label>
          <InputText id="dpd-nomor" v-model="form.nomor" size="small" class="w-full" maxlength="128" />
        </div>
        <div class="afd-field">
          <label for="dpd-nama">Nama dokumen</label>
          <InputText id="dpd-nama" v-model="form.nama" size="small" class="w-full" maxlength="255" />
        </div>
        <div class="afd-field">
          <label for="dpd-tgl">Tanggal dokumen</label>
          <DatePicker id="dpd-tgl" v-model="form.tanggal" date-format="dd MM yy" show-icon size="small" class="w-full" />
        </div>
        <div class="afd-field afd-span-2">
          <label for="dpd-akses">Hak akses <span class="afd-req">*</span></label>
          <Select
            id="dpd-akses"
            v-model="form.akses"
            :options="AKSES_OPTIONS"
            option-label="label"
            option-value="value"
            size="small"
            class="w-full"
          />
          <small class="afd-hint">Tentukan siapa yang boleh melihat dokumen ini.</small>
        </div>
        <div class="afd-field afd-span-2">
          <label>Berkas <span v-if="!existingUrl" class="afd-req">*</span></label>
          <AppFileDropzone
            :url="file ? file.name : existingUrl"
            :file-name="file ? file.name : (existingUrl ? 'Berkas tersimpan' : '')"
            :size="file ? file.size : 0"
            :uploading="saving"
            accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx"
            hint="PDF, gambar, Word, atau Excel · Maks. 10 MB"
            @select="pilihBerkas"
            @clear="clearBerkas"
            @invalid="(m) => (localError = m)"
          />
        </div>
      </div>
    </section>

    <template #summary-extra>
      <div class="dpd-preview" aria-live="polite">
        <div class="dpd-preview__head">
          <i class="pi pi-eye" aria-hidden="true"></i>
          <strong>Pratinjau berkas</strong>
        </div>
        <div v-if="previewKind === 'empty'" class="dpd-preview__empty">
          Unggah berkas untuk melihat pratinjau di sini.
        </div>
        <img
          v-else-if="previewKind === 'image'"
          :src="previewSrc"
          :alt="previewName || 'Pratinjau gambar'"
          class="dpd-preview__img"
        />
        <iframe
          v-else-if="previewKind === 'pdf'"
          :src="previewSrc"
          class="dpd-preview__frame"
          title="Pratinjau PDF"
        />
        <div v-else class="dpd-preview__other">
          <i class="pi pi-file" aria-hidden="true"></i>
          <div>
            <strong>{{ previewName || 'Berkas' }}</strong>
            <p>Pratinjau langsung tidak tersedia untuk jenis berkas ini.</p>
            <a v-if="existingUrl && !file" :href="existingUrl" target="_blank" rel="noopener noreferrer">Buka berkas</a>
          </div>
        </div>
      </div>
    </template>
  </AppFormDialog>
</template>

<style>
/* Dialog di-teleport: gaya global dengan prefiks dpd- */
.dpd-preview {
  margin-top: 0.85rem;
  padding-top: 0.85rem;
  border-top: 1px solid var(--fw-border, var(--p-content-border-color, #e2e8f0));
}
.dpd-preview__head {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  margin-bottom: 0.55rem;
  font-size: 0.82rem;
  color: var(--fw-text, var(--p-text-color, #0f172a));
}
.dpd-preview__head .pi {
  color: var(--fw-accent, var(--p-primary-color, #2563eb));
}
.dpd-preview__empty {
  padding: 1.25rem 0.75rem;
  text-align: center;
  font-size: 0.78rem;
  color: var(--fw-text-muted, var(--p-text-muted-color, #64748b));
  background: color-mix(in srgb, var(--fw-accent, #2563eb) 5%, transparent);
  border-radius: 0.55rem;
  border: 1px dashed var(--fw-border, #e2e8f0);
}
.dpd-preview__img {
  display: block;
  width: 100%;
  max-height: 22rem;
  object-fit: contain;
  border-radius: 0.5rem;
  border: 1px solid var(--fw-border, #e2e8f0);
  background: #fff;
}
.dpd-preview__frame {
  width: 100%;
  height: 22rem;
  border: 1px solid var(--fw-border, #e2e8f0);
  border-radius: 0.5rem;
  background: #fff;
}
.dpd-preview__other {
  display: flex;
  gap: 0.65rem;
  align-items: flex-start;
  padding: 0.75rem;
  border-radius: 0.55rem;
  background: color-mix(in srgb, var(--fw-accent, #2563eb) 6%, transparent);
  font-size: 0.8rem;
}
.dpd-preview__other .pi {
  font-size: 1.35rem;
  color: var(--fw-accent, var(--p-primary-color, #2563eb));
  margin-top: 0.1rem;
}
.dpd-preview__other p {
  margin: 0.2rem 0 0.35rem;
  color: var(--fw-text-muted, #64748b);
  font-size: 0.75rem;
}
.dpd-preview__other a {
  color: var(--fw-accent, var(--p-primary-color, #2563eb));
  font-weight: 600;
}
</style>
