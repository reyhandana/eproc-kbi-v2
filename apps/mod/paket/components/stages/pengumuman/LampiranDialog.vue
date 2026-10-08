<script setup>
/**
 * Dialog unggah lampiran pengumuman (AppFormDialog + AppFileDropzone): nama dan berkas.
 */
import { computed, ref, watch } from 'vue';
import InputText from 'primevue/inputtext';
import '../stage-dialog.css';

const props = defineProps({
  /** v-model:visible. */
  visible: { type: Boolean, default: false },
  /** Sedang mengunggah. */
  saving: { type: Boolean, default: false },
  /** Galat tampil di dalam dialog. */
  error: { type: String, default: '' },
});
const emit = defineEmits(['update:visible', 'save']);

/** Nilai form + berkas. */
const nama = ref('');
const file = ref(null);
const localError = ref('');

/** Reset saat dibuka. */
watch(() => props.visible, (v) => {
  if (!v) return;
  nama.value = '';
  file.value = null;
  localError.value = '';
});

/** Valid bila berkas dipilih. */
const valid = computed(() => !!file.value);
/** Ringkasan kanan. */
const summary = computed(() => [
  { icon: 'pi pi-tag', label: 'Nama', value: nama.value },
  { icon: 'pi pi-file', label: 'Berkas', value: file.value?.name },
]);

/** Pilih berkas; nama diisi otomatis bila kosong. */
function pilih(f) {
  file.value = f;
  localError.value = '';
  if (!nama.value) nama.value = f.name;
}
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-paperclip"
    title="Tambah Lampiran"
    badge="Lampiran"
    subtitle="Berkas yang dapat dilihat calon penyedia"
    save-label="Unggah"
    :saving="saving"
    :save-disabled="!valid"
    :error="localError || error"
    :valid="valid"
    :summary-rows="summary"
    width="min(48rem, 98vw)"
    @update:visible="(v) => emit('update:visible', v)"
    @save="emit('save', { file, nama })"
  >
    <section class="afd-section">
      <div class="afd-field">
        <label for="pl-nama">Nama lampiran</label>
        <InputText id="pl-nama" v-model="nama" maxlength="255" size="small" class="w-full" />
      </div>
      <div class="afd-field">
        <label>Berkas <span class="afd-req">*</span></label>
        <AppFileDropzone :url="file ? file.name : ''" :file-name="file ? file.name : ''" :size="file ? file.size : 0" :uploading="saving" accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx" hint="PDF, gambar, Word, atau Excel · Maks. 10 MB" @select="pilih" @clear="file = null" @invalid="(m) => (localError = m)" />
      </div>
    </section>
  </AppFormDialog>
</template>
