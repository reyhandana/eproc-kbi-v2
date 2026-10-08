<script setup>
/**
 * Dialog kirim kehadiran penyedia: keterangan + bukti (AppFormDialog + AppFileDropzone).
 */
import { computed, ref, watch } from 'vue';
import Textarea from 'primevue/textarea';

const props = defineProps({
  /** v-model:visible. */
  visible: { type: Boolean, default: false },
  /** Data kehadiran saat ini (untuk ubah). */
  value: { type: Object, default: null },
  /** Nama penyedia (ringkasan). */
  vendorNama: { type: String, default: '' },
  /** Sedang menyimpan. */
  saving: { type: Boolean, default: false },
  /** Sedang mengunggah bukti. */
  uploading: { type: Boolean, default: false },
  /** Galat tampil di dalam dialog. */
  error: { type: String, default: '' },
});
const emit = defineEmits(['update:visible', 'save', 'upload', 'invalid']);

/** Keterangan kehadiran. */
const keterangan = ref('');
/** URL bukti yang sudah terunggah. */
const buktiUrl = ref('');
/** Ukuran berkas terakhir dipilih. */
const buktiSize = ref(0);

/** Isi ulang saat dibuka. */
watch(
  () => props.visible,
  (v) => {
    if (!v) return;
    keterangan.value = props.value?.keterangan ?? '';
    buktiUrl.value = props.value?.bukti_url ?? '';
    buktiSize.value = 0;
  },
);

/** Ringkasan kanan. */
const summary = computed(() => [
  { icon: 'pi pi-building', label: 'Penyedia', value: props.vendorNama },
  { icon: 'pi pi-align-left', label: 'Keterangan', value: keterangan.value ? 'Terisi' : '' },
  { icon: 'pi pi-paperclip', label: 'Bukti', value: buktiUrl.value ? 'Terunggah' : '' },
]);

/** Terima URL hasil unggah dari induk. */
function setBukti(url, size) {
  buktiUrl.value = url;
  buktiSize.value = size;
}
defineExpose({ setBukti });
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-user-plus"
    title="Kirim Kehadiran"
    badge="Presensi"
    subtitle="Catatan dan bukti kehadiran pada beauty contest"
    :saving="saving"
    :error="error"
    :summary-rows="summary"
    info="Kehadiran Anda akan diperiksa panitia sebelum dinyatakan sah."
    @update:visible="(v) => emit('update:visible', v)"
    @save="emit('save', { keterangan, bukti_url: buktiUrl })"
  >
    <section class="afd-section">
      <div class="afd-section-head">
        <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-pencil"></i></span>
        <div><h3 class="afd-section-title">Keterangan</h3><p class="afd-section-hint">Ringkasan kehadiran atau catatan.</p></div>
      </div>
      <div class="afd-field">
        <label for="pr-ket">Isi keterangan</label>
        <Textarea id="pr-ket" v-model="keterangan" rows="4" size="small" class="w-full" />
      </div>
    </section>
    <section class="afd-section">
      <div class="afd-section-head">
        <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-cloud-upload"></i></span>
        <div><h3 class="afd-section-title">Bukti kehadiran</h3><p class="afd-section-hint">Tangkapan layar atau dokumen pendukung.</p></div>
      </div>
      <AppFileDropzone
        :url="buktiUrl"
        :size="buktiSize"
        :uploading="uploading"
        accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx"
        hint="PDF, gambar, Word, atau Excel · Maks. 10 MB"
        @select="(file) => emit('upload', file)"
        @clear="buktiUrl = ''"
        @invalid="(m) => emit('invalid', m)"
      />
    </section>
  </AppFormDialog>
</template>
