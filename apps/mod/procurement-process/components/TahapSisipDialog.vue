<script setup>
/**
 * Dialog sisip tahap dari katalog md_tahap (posisi setelah tahap tertentu).
 */
import { computed, ref, watch } from 'vue';
import Button from 'primevue/button';
import Select from 'primevue/select';

const props = defineProps({
  /** Dialog terbuka. */
  visible: { type: Boolean, default: false },
  /** Opsi katalog: { tahap_id, tahap_nama, tahap_kode, sudah_dipakai }. */
  katalog: { type: Array, default: () => [] },
  /** Daftar tahap paket untuk posisi sisip. */
  tahapList: { type: Array, default: () => [] },
  /** Default after_paket_tahap_id (tahap terpilih). */
  defaultAfterId: { type: String, default: '' },
  /** Sedang memuat katalog / mengirim. */
  loading: { type: Boolean, default: false },
});

const emit = defineEmits(['update:visible', 'confirm']);

/** tahap_id katalog terpilih. */
const tahapId = ref(null);
/** Sisip setelah paket_tahap_id; '' = di awal. */
const afterId = ref('');
/** Galat lokal. */
const localError = ref('');

/** Opsi katalog yang belum dipakai. */
const katalogOptions = computed(() =>
  (props.katalog || [])
    .filter((k) => !k.sudah_dipakai)
    .map((k) => ({
      value: k.tahap_id,
      label: `${k.tahap_nama}${k.tahap_kode ? ` (${k.tahap_kode})` : ''}`,
    })),
);

/** Opsi posisi: awal + setelah tiap tahap. */
const posisiOptions = computed(() => {
  const opts = [{ value: '', label: 'Di awal (sebelum semua tahap)' }];
  for (const t of props.tahapList || []) {
    opts.push({
      value: t.paket_tahap_id,
      label: `Setelah «${t.tahap_nama || t.tahap_kode || 'tahap'}»`,
    });
  }
  return opts;
});

watch(
  () => props.visible,
  (open) => {
    if (!open) return;
    tahapId.value = null;
    afterId.value = props.defaultAfterId || '';
    localError.value = '';
  },
);

/** Tutup. */
function close() {
  if (props.loading) return;
  emit('update:visible', false);
}

/** Sisipkan. */
function submit() {
  if (!tahapId.value) {
    localError.value = 'Pilih tahap dari katalog.';
    return;
  }
  localError.value = '';
  emit('confirm', {
    tahap_id: tahapId.value,
    after_paket_tahap_id: afterId.value || undefined,
  });
}
</script>

<template>
  <AppModalDialog
    :visible="visible"
    title="Sisipkan tahap"
    subtitle="Tambah tahap dari katalog di tengah proses"
    icon="pi pi-plus-circle"
    variant="primary"
    size="md"
    @update:visible="(v) => emit('update:visible', v)"
  >
    <p class="pp-sisip-lead">
      Setelah disisipkan, jadwal tahap yang belum dibuka akan disusun ulang berantai (durasi dari katalog /
      jadwal lama). Kualifikasi hanya satu: sebelum Bidding = Prakualifikasi, sesudah = Pascakualifikasi.
    </p>

    <label class="pp-sisip-label" for="pp-sisip-tahap">Tahap <span aria-hidden="true">*</span></label>
    <Select
      id="pp-sisip-tahap"
      v-model="tahapId"
      :options="katalogOptions"
      option-label="label"
      option-value="value"
      placeholder="Pilih dari katalog"
      filter
      show-clear
      class="w-full"
      size="small"
      :disabled="loading"
    />

    <label class="pp-sisip-label pp-sisip-label--mt" for="pp-sisip-pos">Posisi</label>
    <Select
      id="pp-sisip-pos"
      v-model="afterId"
      :options="posisiOptions"
      option-label="label"
      option-value="value"
      placeholder="Setelah tahap…"
      class="w-full"
      size="small"
      :disabled="loading"
    />

    <p v-if="!katalogOptions.length && !loading" class="pp-sisip-hint">
      Semua tahap di katalog sudah ada pada paket ini.
    </p>
    <p v-if="localError" class="pp-sisip-err">{{ localError }}</p>

    <template #footer>
      <Button label="Batal" severity="secondary" outlined size="small" :disabled="loading" @click="close" />
      <Button
        label="Sisipkan"
        icon="pi pi-plus"
        size="small"
        :loading="loading"
        :disabled="!katalogOptions.length"
        @click="submit"
      />
    </template>
  </AppModalDialog>
</template>

<style scoped>
.pp-sisip-lead {
  margin: 0 0 0.85rem;
  font-size: 0.85rem;
  color: var(--p-text-muted-color, #64748b);
  line-height: 1.45;
}
.pp-sisip-label {
  display: block;
  font-size: 0.8rem;
  font-weight: 600;
  margin-bottom: 0.35rem;
}
.pp-sisip-label--mt {
  margin-top: 0.85rem;
}
.pp-sisip-hint {
  margin: 0.65rem 0 0;
  font-size: 0.8rem;
  color: var(--p-text-muted-color, #64748b);
}
.pp-sisip-err {
  margin: 0.5rem 0 0;
  font-size: 0.8rem;
  color: var(--p-red-600, #dc2626);
}
</style>
