<script setup>
/**
 * Dialog tambah dokumen pendukung PR (AppFormDialog + AppFileDropzone).
 */
import { computed, reactive, ref, watch } from 'vue';
import Checkbox from 'primevue/checkbox';
import DatePicker from 'primevue/datepicker';
import InputText from 'primevue/inputtext';

const visible = defineModel('visible', { type: Boolean, default: false });
const props = defineProps({
  saving: { type: Boolean, default: false },
  error: { type: String, default: '' },
});
const emit = defineEmits(['save']);

/** Isian metadata dokumen. */
const form = reactive({
  jenis: '',
  nomor: '',
  nama: '',
  tanggal: null,
  publik: false,
});
/** Berkas yang dipilih (belum diunggah). */
const file = ref(null);
const localError = ref('');

watch(
  visible,
  (v) => {
    if (!v) return;
    form.jenis = '';
    form.nomor = '';
    form.nama = '';
    form.tanggal = null;
    form.publik = false;
    file.value = null;
    localError.value = '';
  },
);

/** Form siap simpan bila jenis + berkas ada. */
const valid = computed(() => String(form.jenis).trim() !== '' && !!file.value);

/** Ringkasan panel kanan. */
const summaryRows = computed(() => [
  { icon: 'pi pi-tag', label: 'Jenis', value: form.jenis },
  { icon: 'pi pi-hashtag', label: 'Nomor', value: form.nomor },
  { icon: 'pi pi-file', label: 'Nama', value: form.nama || file.value?.name },
]);

function pilihBerkas(f) {
  file.value = f;
  localError.value = '';
  if (!form.nama) form.nama = f.name;
}

function onSave() {
  if (!valid.value) {
    localError.value = 'Jenis dokumen dan berkas wajib diisi.';
    return;
  }
  emit('save', {
    jenis: form.jenis.trim(),
    nomor: form.nomor.trim(),
    nama: form.nama.trim(),
    tanggal: form.tanggal,
    publik: form.publik,
    file: file.value,
  });
}
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-paperclip"
    title="Tambah Dokumen Pendukung"
    badge="Data Baru"
    subtitle="Unggah berkas pendukung pengadaan"
    save-label="Simpan Dokumen"
    :saving="saving"
    :save-disabled="!valid"
    :error="localError || error"
    :valid="valid"
    :summary-rows="summaryRows"
    width="min(52rem, 98vw)"
    @update:visible="(v) => (visible = v)"
    @save="onSave"
  >
    <section class="afd-section">
      <div class="afd-grid">
        <div class="afd-field">
          <label for="rd-jenis">Jenis dokumen <span class="afd-req">*</span></label>
          <InputText id="rd-jenis" v-model="form.jenis" size="small" class="w-full" maxlength="128" />
        </div>
        <div class="afd-field">
          <label for="rd-nomor">Nomor</label>
          <InputText id="rd-nomor" v-model="form.nomor" size="small" class="w-full" maxlength="128" />
        </div>
        <div class="afd-field">
          <label for="rd-nama">Nama dokumen</label>
          <InputText id="rd-nama" v-model="form.nama" size="small" class="w-full" maxlength="255" />
        </div>
        <div class="afd-field">
          <label for="rd-tgl">Tanggal dokumen</label>
          <DatePicker id="rd-tgl" v-model="form.tanggal" date-format="dd MM yy" show-icon size="small" class="w-full" />
        </div>
        <div class="afd-field afd-span-2">
          <label class="flex items-center gap-2 cursor-pointer">
            <Checkbox v-model="form.publik" binary />
            <span>Dokumen publik (dapat dibagikan ke calon penyedia)</span>
          </label>
        </div>
        <div class="afd-field afd-span-2">
          <label>Berkas <span class="afd-req">*</span></label>
          <AppFileDropzone
            :url="file ? file.name : ''"
            :file-name="file ? file.name : ''"
            :size="file ? file.size : 0"
            :uploading="saving"
            accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx"
            hint="PDF, gambar, Word, atau Excel · Maks. 10 MB"
            @select="pilihBerkas"
            @clear="file = null"
            @invalid="(m) => (localError = m)"
          />
        </div>
      </div>
    </section>
  </AppFormDialog>
</template>
