<script setup>
/**
 * Dialog kirim kehadiran (AppFormDialog + AppFileDropzone): keterangan + bukti kehadiran.
 * Berkas diunggah segera (URL dikembalikan induk lewat `upload`), lalu ikut dikirim saat Simpan.
 */
import { computed, ref, watch } from 'vue';
import Textarea from 'primevue/textarea';
import { useUtils } from '@/composables/useUtils';

const props = defineProps({
  /** v-model:visible. */
  visible: { type: Boolean, default: false },
  /** Data kehadiran sebelumnya (isi awal). */
  value: { type: Object, default: null },
  /** Sedang menyimpan. */
  saving: { type: Boolean, default: false },
  /** Galat server tampil di dalam dialog. */
  error: { type: String, default: '' },
  /** Fungsi unggah bukti: (file) => Promise<{url, nama}>. */
  upload: { type: Function, required: true },
});
const emit = defineEmits(['update:visible', 'save']);

// Pesan galat ramah untuk pengguna
const { formatUserFacingError } = useUtils();

/** Isian + bukti terunggah. */
const keterangan = ref('');
const buktiUrl = ref('');
const buktiNama = ref('');
const uploading = ref(false);
const localError = ref('');

/** Isi ulang tiap dialog dibuka. */
watch(() => props.visible, (v) => {
  if (!v) return;
  keterangan.value = props.value?.keterangan ?? '';
  buktiUrl.value = props.value?.bukti_url ?? '';
  buktiNama.value = props.value?.bukti_url ? 'Bukti sebelumnya' : '';
  localError.value = '';
});

/** Ringkasan kanan. */
const summary = computed(() => [
  { icon: 'pi pi-comment', label: 'Keterangan', value: keterangan.value },
  { icon: 'pi pi-paperclip', label: 'Bukti kehadiran', value: buktiNama.value },
]);

/** Unggah berkas bukti lalu simpan URL. */
async function pilih(file) {
  uploading.value = true;
  localError.value = '';
  try {
    const r = await props.upload(file);
    buktiUrl.value = r.url;
    buktiNama.value = r.nama || file.name;
  } catch (e) {
    localError.value = formatUserFacingError(e);
  } finally {
    uploading.value = false;
  }
}

/** Lepas bukti terpilih. */
function lepas() {
  buktiUrl.value = '';
  buktiNama.value = '';
}
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-user-plus"
    title="Kirim Kehadiran"
    badge="Kehadiran"
    subtitle="Konfirmasi kehadiran Anda, panitia akan memverifikasi"
    save-label="Kirim"
    :saving="saving"
    :save-disabled="uploading"
    :error="localError || error"
    :valid="true"
    :summary-rows="summary"
    width="min(48rem, 98vw)"
    @update:visible="(v) => emit('update:visible', v)"
    @save="emit('save', { keterangan, bukti_url: buktiUrl })"
  >
    <section class="afd-section">
      <div class="afd-field">
        <label for="pv-ket">Keterangan</label>
        <Textarea id="pv-ket" v-model="keterangan" rows="3" maxlength="4000" size="small" class="w-full" />
      </div>
      <div class="afd-field">
        <label>Bukti kehadiran</label>
        <AppFileDropzone :url="buktiUrl" :file-name="buktiNama" :uploading="uploading" accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx" hint="Tangkapan layar atau foto kehadiran · PDF/gambar · Maks. 10 MB" @select="pilih" @clear="lepas" @invalid="(m) => (localError = m)" />
      </div>
    </section>
  </AppFormDialog>
</template>
