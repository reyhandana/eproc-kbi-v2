<script setup>
/**
 * Dialog konfirmasi buka/tutup tahap + tanggal aktual + dampak tahap tetangga.
 */
import { computed, ref, watch } from 'vue';
import Button from 'primevue/button';
import DatePicker from 'primevue/datepicker';
import Message from 'primevue/message';

const props = defineProps({
  /** Dialog terbuka. */
  visible: { type: Boolean, default: false },
  /** Mode aksi. */
  mode: { type: String, default: 'buka' }, // buka | tutup
  /** Nama tahap yang diubah. */
  tahapNama: { type: String, default: 'Tahap' },
  /** Jadwal rencana (info saja). */
  jadwalMulai: { type: [String, Date], default: null },
  jadwalSelesai: { type: [String, Date], default: null },
  /** @deprecated Tidak dipakai — tahap sequential; tidak ada tutup otomatis. */
  tutupOtomatis: { type: Array, default: () => [] },
  /** Nama tahap pending berikutnya yang akan dibuka (mode tutup). */
  bukaBerikutnya: { type: String, default: '' },
  /** Sedang mengirim. */
  loading: { type: Boolean, default: false },
});

const emit = defineEmits(['update:visible', 'confirm']);

/** Tanggal/jam aktual yang diisi pengguna. */
const aktual = ref(new Date());
/** Galat validasi lokal. */
const localError = ref('');

/** Judul dialog. */
const title = computed(() =>
  props.mode === 'tutup' ? `Tutup tahap ${props.tahapNama}?` : `Buka tahap ${props.tahapNama}?`,
);

/** Teks konfirmasi dampak ke tahap lain (selalu ada). */
const impactText = computed(() => {
  if (props.mode === 'buka') {
    return `Anda akan membuka tahap «${props.tahapNama}». Tahap berjalan berurutan — pastikan tahap sebelumnya sudah ditutup.`;
  }
  const next = String(props.bukaBerikutnya || '').trim();
  if (next) {
    return `Anda akan menutup tahap «${props.tahapNama}». Tahap berikutnya «${next}» akan dibuka.`;
  }
  return `Anda akan menutup tahap «${props.tahapNama}». Tidak ada tahap berikutnya yang menunggu untuk dibuka.`;
});

/** Label field tanggal. */
const fieldLabel = computed(() =>
  props.mode === 'tutup' ? 'Tanggal & jam aktual penutupan' : 'Tanggal & jam aktual pembukaan',
);

/** Label tombol utama. */
const confirmLabel = computed(() => {
  if (props.mode === 'tutup') {
    return props.bukaBerikutnya ? 'Ya, tutup & buka berikutnya' : 'Ya, tutup tahap';
  }
  return 'Ya, buka tahap';
});

/** Format singkat untuk petunjuk jadwal. */
function tglLabel(v) {
  if (!v) return '—';
  const d = v instanceof Date ? v : new Date(v);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

watch(
  () => props.visible,
  (open) => {
    if (open) {
      aktual.value = new Date();
      localError.value = '';
    }
  },
);

/** Tutup dialog. */
function close() {
  if (props.loading) return;
  emit('update:visible', false);
}

/** Konfirmasi — wajib tanggal aktual. */
function submit() {
  if (!aktual.value || Number.isNaN(new Date(aktual.value).getTime())) {
    localError.value = 'Tanggal aktual wajib diisi.';
    return;
  }
  localError.value = '';
  emit('confirm', new Date(aktual.value).toISOString());
}
</script>

<template>
  <AppModalDialog
    :visible="visible"
    :title="title"
    subtitle="Konfirmasi aksi tahap. Tanggal aktual tersimpan terpisah dari jadwal rencana."
    icon="pi pi-exclamation-triangle"
    variant="primary"
    size="sm"
    @update:visible="(v) => emit('update:visible', v)"
  >
    <Message severity="warn" :closable="false" class="pp-aktual-msg">{{ impactText }}</Message>
    <Message severity="info" :closable="false" class="pp-aktual-msg">
      Jadwal rencana: {{ tglLabel(jadwalMulai) }} – {{ tglLabel(jadwalSelesai) }}
    </Message>
    <Message v-if="localError" severity="error" :closable="false" class="pp-aktual-msg">{{ localError }}</Message>

    <label class="pp-aktual-field">
      <span>{{ fieldLabel }} <em>*</em></span>
      <DatePicker
        v-model="aktual"
        show-time
        hour-format="24"
        date-format="dd/mm/yy"
        size="small"
        class="w-full"
        show-icon
      />
    </label>

    <template #footer>
      <Button label="Batal" severity="secondary" outlined size="small" :disabled="loading" @click="close" />
      <Button
        :label="confirmLabel"
        :icon="mode === 'tutup' ? 'pi pi-check' : 'pi pi-play'"
        size="small"
        :loading="loading"
        @click="submit"
      />
    </template>
  </AppModalDialog>
</template>

<style scoped>
.pp-aktual-msg {
  margin-bottom: 0.75rem;
}
.pp-aktual-field {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}
.pp-aktual-field > span {
  font-size: 0.8rem;
  font-weight: 600;
}
.pp-aktual-field em {
  color: var(--p-red-500, #ea5455);
  font-style: normal;
}
.pp-aktual-field .w-full {
  width: 100%;
}
</style>
