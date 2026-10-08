<script setup>
/**
 * Dialog Tetapkan Pemenang (AppFormDialog + AppFileDropzone): nomor/tanggal surat, berkas SPP, penetap, catatan.
 */
import { computed, ref, watch } from 'vue';
import DatePicker from 'primevue/datepicker';
import InputText from 'primevue/inputtext';
import Textarea from 'primevue/textarea';
import { useStageApi } from '../stageApi.js';
import { useUtils } from '@/composables/useUtils';
import '../stage-dialog.css';

const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** v-model:visible. */
  visible: { type: Boolean, default: false },
  /** paket_tahap_id tahap penetapan. */
  paketTahapId: { type: String, default: '' },
  /** Nama penyedia calon pemenang + peringkatnya (ringkasan). */
  vendorNama: { type: String, default: '' },
  peringkat: { type: [Number, null], default: null },
  /** Nama pengguna untuk isian awal penetap. */
  penggunaNama: { type: String, default: '' },
  /** Sedang menyimpan. */
  saving: { type: Boolean, default: false },
  /** Galat tampil di dalam dialog. */
  error: { type: String, default: '' },
});
const emit = defineEmits(['update:visible', 'save']);

// Dispatcher API + formatter
const stageApi = useStageApi('penetapan', () => props.paketTahapId);
const { formatDate, formatUserFacingError } = useUtils();

/** Nilai form. */
const nomor = ref('');
const tanggal = ref(null);
const sppUrl = ref('');
const sppNama = ref('');
const penetapNama = ref('');
const penetapJabatan = ref('');
const catatan = ref('');
/** Sedang mengunggah + galat lokal unggah. */
const uploading = ref(false);
const localError = ref('');

/** Isi ulang saat dibuka. */
watch(() => props.visible, (v) => {
  if (!v) return;
  nomor.value = '';
  tanggal.value = new Date();
  sppUrl.value = '';
  sppNama.value = '';
  penetapNama.value = props.penggunaNama;
  penetapJabatan.value = '';
  catatan.value = '';
  localError.value = '';
});

/** Valid bila nomor, tanggal, berkas, dan penetap terisi. */
const valid = computed(() => !!nomor.value.trim() && !!tanggal.value && !!sppUrl.value && !!penetapNama.value.trim());
/** Ringkasan kanan. */
const summary = computed(() => [
  { icon: 'pi pi-trophy', label: 'Pemenang', value: props.vendorNama },
  { icon: 'pi pi-sort-amount-down', label: 'Peringkat', value: props.peringkat != null ? String(props.peringkat) : '' },
  { icon: 'pi pi-file', label: 'Nomor surat', value: nomor.value },
  { icon: 'pi pi-calendar', label: 'Tanggal surat', value: tanggal.value ? formatDate(tanggal.value, 'HARI_DMY') : '' },
  { icon: 'pi pi-paperclip', label: 'Berkas SPP', value: sppUrl.value ? 'Terunggah' : '' },
  { icon: 'pi pi-user', label: 'Penetap', value: penetapNama.value },
]);

/** Unggah berkas SPP; URL disimpan saat Tetapkan. */
async function upload(file) {
  uploading.value = true;
  localError.value = '';
  try {
    const res = await stageApi.upload('spp_upload', { paket_tahap_id: props.paketTahapId }, { file });
    sppUrl.value = String((res?.result?.result ?? res?.result)?.url ?? '');
    sppNama.value = file.name;
  } catch (e) {
    localError.value = formatUserFacingError(e);
  } finally {
    uploading.value = false;
  }
}

/** Kirim data penetapan ke induk. */
function save() {
  emit('save', {
    spp_nomor: nomor.value,
    spp_tanggal: tanggal.value ? tanggal.value.toISOString() : '',
    spp_url: sppUrl.value,
    penetap_nama: penetapNama.value,
    penetap_jabatan: penetapJabatan.value,
    penetapan_catatan: catatan.value,
  });
}
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-trophy"
    title="Tetapkan Pemenang"
    badge="Penetapan"
    :subtitle="vendorNama"
    save-label="Tetapkan Pemenang"
    :saving="saving"
    :save-disabled="!valid"
    :error="localError || error"
    :valid="valid"
    :summary-rows="summary"
    info="Setelah ditetapkan, pemenang dapat dilanjutkan ke masa sanggah dan penerbitan SPK/kontrak."
    width="min(60rem, 98vw)"
    @update:visible="(v) => emit('update:visible', v)"
    @save="save"
  >
    <section class="afd-section">
      <div class="afd-section-head">
        <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-file"></i></span>
        <div><h3 class="afd-section-title">Surat Penetapan Pemenang</h3><p class="afd-section-hint">Nomor, tanggal, dan berkas surat.</p></div>
      </div>
      <div class="afd-grid">
        <div class="afd-field">
          <label for="pt-nomor">Nomor surat <span class="afd-req">*</span></label>
          <InputText id="pt-nomor" v-model="nomor" size="small" class="w-full" />
        </div>
        <div class="afd-field">
          <label for="pt-tgl">Tanggal surat <span class="afd-req">*</span></label>
          <DatePicker v-model="tanggal" input-id="pt-tgl" date-format="dd MM yy" show-icon size="small" class="w-full" />
        </div>
      </div>
      <div class="afd-field">
        <label>Berkas surat penetapan <span class="afd-req">*</span></label>
        <AppFileDropzone :url="sppUrl" :file-name="sppNama" :uploading="uploading" accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx" hint="PDF, gambar, Word, atau Excel · Maks. 10 MB" @select="upload" @clear="sppUrl = ''" @invalid="(m) => (localError = m)" />
      </div>
    </section>
    <section class="afd-section">
      <div class="afd-section-head">
        <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-user"></i></span>
        <div><h3 class="afd-section-title">Penetap</h3><p class="afd-section-hint">Pejabat yang menetapkan pemenang.</p></div>
      </div>
      <div class="afd-grid">
        <div class="afd-field">
          <label for="pt-nama">Nama penetap <span class="afd-req">*</span></label>
          <InputText id="pt-nama" v-model="penetapNama" size="small" class="w-full" />
        </div>
        <div class="afd-field">
          <label for="pt-jab">Jabatan</label>
          <InputText id="pt-jab" v-model="penetapJabatan" size="small" class="w-full" />
        </div>
        <div class="afd-field afd-span-2">
          <label for="pt-cat">Catatan</label>
          <Textarea id="pt-cat" v-model="catatan" rows="3" size="small" class="w-full" />
        </div>
      </div>
    </section>
  </AppFormDialog>
</template>
