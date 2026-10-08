<script setup>
/**
 * Dialog unggah dokumen SPK (AppFormDialog + AppFileDropzone): tipe, nama, keterangan, berkas.
 */
import { computed, ref, watch } from 'vue';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import '../stage-dialog.css';
import { TIPE_LABEL, TIPE_OPTIONS } from './spkStatus.js';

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
const tipe = ref('draft');
const nama = ref('');
const ket = ref('');
const file = ref(null);
const localError = ref('');

/** Reset saat dibuka. */
watch(() => props.visible, (v) => {
  if (!v) return;
  tipe.value = 'draft';
  nama.value = '';
  ket.value = '';
  file.value = null;
  localError.value = '';
});

/** Valid bila berkas dipilih. */
const valid = computed(() => !!file.value);
/** Ringkasan kanan. */
const summary = computed(() => [
  { icon: 'pi pi-tag', label: 'Tipe', value: TIPE_LABEL[tipe.value] },
  { icon: 'pi pi-file', label: 'Berkas', value: file.value?.name },
]);

/** Pilih berkas; nama diisi otomatis bila kosong. */
function pilih(f) {
  file.value = f;
  if (!nama.value) nama.value = f.name;
}
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-paperclip"
    title="Unggah Dokumen SPK"
    badge="Dokumen"
    subtitle="Draf, revisi, atau addendum SPK"
    save-label="Unggah"
    :saving="saving"
    :save-disabled="!valid"
    :error="localError || error"
    :valid="valid"
    :summary-rows="summary"
    width="min(52rem, 98vw)"
    @update:visible="(v) => emit('update:visible', v)"
    @save="emit('save', { file, tipe, nama, ket })"
  >
    <section class="afd-section">
      <div class="afd-grid">
        <div class="afd-field">
          <label for="sd-tipe">Tipe dokumen</label>
          <Select v-model="tipe" input-id="sd-tipe" :options="TIPE_OPTIONS" option-label="label" option-value="value" size="small" class="w-full" />
        </div>
        <div class="afd-field">
          <label for="sd-nama">Nama dokumen</label>
          <InputText id="sd-nama" v-model="nama" size="small" class="w-full" />
        </div>
        <div class="afd-field afd-span-2">
          <label for="sd-ket">Keterangan</label>
          <Textarea id="sd-ket" v-model="ket" rows="3" size="small" class="w-full" />
        </div>
      </div>
      <div class="afd-field">
        <label>Berkas <span class="afd-req">*</span></label>
        <AppFileDropzone :url="file ? file.name : ''" :file-name="file ? file.name : ''" :size="file ? file.size : 0" :uploading="saving" accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx" hint="PDF, gambar, Word, atau Excel · Maks. 10 MB" @select="pilih" @clear="file = null" @invalid="(m) => (localError = m)" />
      </div>
    </section>
  </AppFormDialog>
</template>
