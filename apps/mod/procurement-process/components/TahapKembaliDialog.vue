<script setup>
/**
 * Dialog kembali ke tahap sebelumnya: peringatan data tahap aktif dihapus + konfirmasi eksplisit.
 */
import { ref, watch } from 'vue';
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import Textarea from 'primevue/textarea';

const props = defineProps({
  /** Dialog terbuka. */
  visible: { type: Boolean, default: false },
  /** Nama tahap aktif (datanya akan dihapus). */
  tahapNama: { type: String, default: '' },
  /** Nama tahap sebelumnya (akan dibuka ulang). */
  prevNama: { type: String, default: '' },
  /** Sedang mengirim. */
  loading: { type: Boolean, default: false },
});

const emit = defineEmits(['update:visible', 'confirm']);

/** Alasan pengembalian (opsional, masuk jejak audit). */
const alasan = ref('');
/** Persetujuan bahwa data tahap aktif dihapus permanen. */
const paham = ref(false);

watch(
  () => props.visible,
  (open) => {
    if (open) {
      alasan.value = '';
      paham.value = false;
    }
  },
);

/** Tutup dialog (diabaikan saat mengirim). */
function close() {
  if (props.loading) return;
  emit('update:visible', false);
}

/** Kirim konfirmasi bersama alasan. */
function submit() {
  if (!paham.value) return;
  emit('confirm', String(alasan.value || '').trim());
}
</script>

<template>
  <AppModalDialog
    :visible="visible"
    title="Kembali ke tahap sebelumnya"
    :subtitle="`${tahapNama || 'Tahap aktif'} → ${prevNama || 'tahap sebelumnya'}`"
    icon="pi pi-history"
    variant="danger"
    size="md"
    @update:visible="(v) => emit('update:visible', v)"
  >
    <ul class="pp-kembali-list">
      <li>
        Seluruh data tahap <strong>{{ tahapNama }}</strong> (jadwal, peserta, berkas, hasil, dan isian lain) akan
        <strong>dihapus permanen</strong> dan tidak dapat dipulihkan.
      </li>
      <li>Tahap <strong>{{ tahapNama }}</strong> kembali berstatus <strong>Belum dimulai</strong>.</li>
      <li>
        Tahap <strong>{{ prevNama }}</strong> dibuka ulang (status <strong>Sedang berjalan</strong>); datanya tetap
        dipertahankan.
      </li>
    </ul>

    <label class="pp-kembali-label" for="pp-kembali-alasan">Alasan (opsional)</label>
    <Textarea
      id="pp-kembali-alasan"
      v-model="alasan"
      rows="3"
      class="w-full"
      maxlength="2000"
      placeholder="Contoh: jadwal diubah / dokumen perlu direvisi…"
      :disabled="loading"
      aria-label="Alasan kembali ke tahap sebelumnya"
    />

    <label class="pp-kembali-paham" for="pp-kembali-paham">
      <Checkbox v-model="paham" input-id="pp-kembali-paham" binary :disabled="loading" />
      <span>Saya mengerti data tahap {{ tahapNama }} akan dihapus.</span>
    </label>

    <template #footer>
      <Button label="Batal" severity="secondary" outlined size="small" :disabled="loading" @click="close" />
      <Button
        label="Kembali ke Tahap Sebelumnya"
        icon="pi pi-history"
        severity="danger"
        size="small"
        :disabled="!paham"
        :loading="loading"
        @click="submit"
      />
    </template>
  </AppModalDialog>
</template>

<style scoped>
.pp-kembali-list {
  margin: 0 0 0.9rem;
  padding-left: 1.1rem;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  font-size: 0.85rem;
  line-height: 1.45;
  color: var(--p-text-muted-color, #64748b);
}
.pp-kembali-label {
  display: block;
  font-size: 0.8rem;
  font-weight: 600;
  margin-bottom: 0.35rem;
}
.pp-kembali-paham {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-top: 0.85rem;
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
}
</style>
