<script setup>
/**
 * Dialog tambah dokumen sanggah (AppFormDialog + AppFileDropzone): jenis, nama, nomor, tanggal, berkas.
 */
import { computed, ref, watch } from 'vue';
import DatePicker from 'primevue/datepicker';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import { JENIS_OPTIONS as SANGGAH_JENIS_OPTIONS } from './sanggahStatus.js';
import './masa-sanggah-dialog.css';

const props = defineProps({
  /** v-model:visible. */
  visible: { type: Boolean, default: false },
  /** Sedang mengunggah. */
  saving: { type: Boolean, default: false },
  /** Galat server tampil di dalam dialog. */
  error: { type: String, default: '' },
});
const emit = defineEmits(['update:visible', 'save']);

/** Isian + berkas. */
const jenis = ref('Bukti Pendukung');
const nama = ref('');
const nomor = ref('');
const tanggal = ref(null);
const file = ref(null);
const localError = ref('');

/** Reset saat dibuka. */
watch(() => props.visible, (v) => {
  if (!v) return;
  jenis.value = 'Bukti Pendukung';
  nama.value = '';
  nomor.value = '';
  tanggal.value = null;
  file.value = null;
  localError.value = '';
});

/** Valid bila berkas dipilih. */
const valid = computed(() => !!file.value);
/** Ringkasan kanan. */
const summary = computed(() => [
  { icon: 'pi pi-tag', label: 'Jenis', value: jenis.value },
  { icon: 'pi pi-file', label: 'Berkas', value: file.value?.name },
]);

/** Pilih berkas; nama diisi otomatis bila kosong. */
function pilih(f) {
  file.value = f;
  localError.value = '';
  if (!nama.value) nama.value = f.name;
}

/** Kirim isian + berkas ke induk. */
function onSave() {
  emit('save', { file: file.value, jenis: jenis.value, nama: nama.value, nomor: nomor.value, tanggal: tanggal.value ? tanggal.value.toISOString() : '' });
}
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-paperclip"
    title="Tambah Dokumen Sanggah"
    badge="Dokumen"
    subtitle="Dokumen pendukung sanggah Anda"
    save-label="Unggah"
    :saving="saving"
    :save-disabled="!valid"
    :error="localError || error"
    :valid="valid"
    :summary-rows="summary"
    width="min(52rem, 98vw)"
    @update:visible="(v) => emit('update:visible', v)"
    @save="onSave"
  >
    <section class="afd-section">
      <div class="afd-grid">
        <div class="afd-field">
          <label for="sd-jenis">Jenis dokumen</label>
          <Select v-model="jenis" input-id="sd-jenis" :options="SANGGAH_JENIS_OPTIONS" size="small" class="w-full" />
        </div>
        <div class="afd-field">
          <label for="sd-nama">Nama dokumen</label>
          <InputText id="sd-nama" v-model="nama" maxlength="255" size="small" class="w-full" />
        </div>
        <div class="afd-field">
          <label for="sd-nomor">Nomor dokumen</label>
          <InputText id="sd-nomor" v-model="nomor" maxlength="128" size="small" class="w-full" />
        </div>
        <div class="afd-field">
          <label for="sd-tgl">Tanggal dokumen</label>
          <DatePicker v-model="tanggal" input-id="sd-tgl" date-format="dd MM yy" show-icon show-clear size="small" class="w-full" />
        </div>
      </div>
      <div class="afd-field">
        <label>Berkas <span class="afd-req">*</span></label>
        <AppFileDropzone :url="file ? file.name : ''" :file-name="file ? file.name : ''" :size="file ? file.size : 0" :uploading="saving" accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx" hint="PDF, gambar, Word, atau Excel · Maks. 10 MB" @select="pilih" @clear="file = null" @invalid="(m) => (localError = m)" />
      </div>
    </section>
  </AppFormDialog>
</template>
