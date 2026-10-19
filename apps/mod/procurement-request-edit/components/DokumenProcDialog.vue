<script setup>
/**
 * Dialog tambah/ubah dokumen pengadaan ProcReq (AppFormDialog + AppFileDropzone).
 */
import { computed, reactive, ref, watch } from 'vue';
import Checkbox from 'primevue/checkbox';
import DatePicker from 'primevue/datepicker';
import InputText from 'primevue/inputtext';

const visible = defineModel('visible', { type: Boolean, default: false });
const props = defineProps({
  /** Baris yang diubah; null = tambah. */
  item: { type: Object, default: null },
  saving: { type: Boolean, default: false },
  error: { type: String, default: '' },
});
const emit = defineEmits(['save']);

/** Draf isian dialog. */
const form = reactive({ jenis: '', nomor: '', nama: '', tanggal: null, publik: false });
/** Berkas baru (opsional saat ubah jika URL sudah ada). */
const file = ref(null);
const existingUrl = ref('');
const localError = ref('');

const isEdit = computed(() => Boolean(props.item));

function fromIso(val) {
  if (!val) return null;
  const d = new Date(String(val).length === 10 ? `${val}T00:00:00` : val);
  return Number.isNaN(d.getTime()) ? null : d;
}

watch(visible, (v) => {
  if (!v) return;
  const it = props.item;
  form.jenis = it?.jenis ?? '';
  form.nomor = it?.nomor ?? '';
  form.nama = it?.nama ?? '';
  form.tanggal = it?.tanggal ? fromIso(it.tanggal) : null;
  form.publik = Boolean(it?.publik);
  existingUrl.value = it?.url ?? '';
  file.value = null;
  localError.value = '';
});

const valid = computed(() => String(form.jenis).trim() !== '' && (!!file.value || !!existingUrl.value));

const summaryRows = computed(() => [
  { icon: 'pi pi-tag', label: 'Jenis', value: form.jenis },
  { icon: 'pi pi-hashtag', label: 'Nomor', value: form.nomor },
  { icon: 'pi pi-file', label: 'Nama', value: form.nama || file.value?.name },
  { icon: 'pi pi-link', label: 'Berkas', value: file.value?.name || (existingUrl.value ? 'Sudah ada' : '') },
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
    subtitle="Unggah berkas dokumen pengadaan"
    :save-label="isEdit ? 'Simpan Perubahan' : 'Simpan Dokumen'"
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
          <label class="flex items-center gap-2 cursor-pointer">
            <Checkbox v-model="form.publik" binary />
            <span>Dokumen publik (dapat dibagikan ke calon penyedia)</span>
          </label>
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
            @clear="() => { file = null; if (!isEdit) existingUrl = ''; }"
            @invalid="(m) => (localError = m)"
          />
        </div>
      </div>
    </section>
  </AppFormDialog>
</template>
