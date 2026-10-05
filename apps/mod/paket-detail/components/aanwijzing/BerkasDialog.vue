<script setup>
/**
 * Dialog unggah berkas aanwijzing (berita acara, materi, notulen).
 */
import { computed, ref, watch } from 'vue';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import { BERKAS_LABEL, BERKAS_OPTIONS } from './aanwijzingStatus.js';

const props = defineProps({
  /** v-model:visible. */
  visible: { type: Boolean, default: false },
  /** Sedang mengunggah/menyimpan. */
  saving: { type: Boolean, default: false },
  /** Galat tampil di dalam dialog. */
  error: { type: String, default: '' },
});
const emit = defineEmits(['update:visible', 'save', 'invalid']);

/** Jenis, nama tampilan, berkas terpilih. */
const jenis = ref('berita_acara');
const nama = ref('');
const file = ref(null);

/** Reset saat dibuka. */
watch(
  () => props.visible,
  (v) => {
    if (!v) return;
    jenis.value = 'berita_acara';
    nama.value = '';
    file.value = null;
  },
);

/** Berkas wajib dipilih. */
const valid = computed(() => !!file.value);
/** Ringkasan kanan. */
const summary = computed(() => [
  { icon: 'pi pi-tag', label: 'Jenis', value: BERKAS_LABEL[jenis.value] },
  { icon: 'pi pi-file', label: 'Berkas', value: file.value?.name },
]);
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-paperclip"
    title="Unggah Berkas Aanwijzing"
    badge="Berkas"
    subtitle="Berita acara, materi, atau notulen pertemuan"
    save-label="Unggah"
    :saving="saving"
    :save-disabled="!valid"
    :error="error"
    :valid="valid"
    :summary-rows="summary"
    @update:visible="(v) => emit('update:visible', v)"
    @save="emit('save', { file, jenis, nama })"
  >
    <section class="afd-section">
      <div class="afd-grid">
        <div class="afd-field">
          <label for="bk-jenis">Jenis</label>
          <Select v-model="jenis" input-id="bk-jenis" :options="BERKAS_OPTIONS" option-label="label" option-value="value" size="small" class="w-full" />
        </div>
        <div class="afd-field">
          <label for="bk-nama">Nama tampilan</label>
          <InputText id="bk-nama" v-model="nama" size="small" class="w-full" placeholder="Opsional — default nama berkas" />
        </div>
      </div>
      <div class="afd-field">
        <label>Berkas <span class="afd-req">*</span></label>
        <AppFileDropzone
          :url="file ? file.name : ''"
          :file-name="file?.name || ''"
          :size="file?.size || 0"
          :uploading="saving"
          accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx"
          hint="PDF, gambar, Word, atau Excel · Maks. 10 MB"
          @select="(f) => (file = f)"
          @clear="file = null"
          @invalid="(m) => emit('invalid', m)"
        />
      </div>
    </section>
  </AppFormDialog>
</template>
