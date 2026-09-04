<script setup>
import { computed, ref, watch } from 'vue';
import { useApi } from '@/composables/useApi';
import { useToast } from '@/composables/useToast';

const props = defineProps({
  visible: { type: Boolean, default: false },
  /** module_id layar pemanggil. */
  moduleId: { type: String, required: true },
  /** Instansi tujuan salin (toolbar aktif). */
  targetInstansiId: { type: Number, default: null },
  /** Opsi picklist `str_user_instansi` dari toolbar. */
  instansiOptions: { type: Array, default: () => [] },
});

const emit = defineEmits(['update:visible', 'copied']);

const { module } = useApi();
const toast = useToast();

const saving = ref(false);
/** Baris instansi sumber yang dipilih. */
const sourceInstansi = ref(null);
/** Hapus data tujuan sebelum salin. */
const replaceExisting = ref(false);

const dialogVisible = computed({
  get: () => props.visible,
  set: (v) => emit('update:visible', v),
});

/** Instansi sumber: semua opsi user kecuali instansi tujuan. */
const sourceOptions = computed(() => {
  const tid = props.targetInstansiId;
  return (props.instansiOptions ?? []).filter(
    (o) => tid == null || Number(o.instansi_id) !== Number(tid),
  );
});

/** Reset form saat dialog dibuka. */
function resetForm() {
  sourceInstansi.value = sourceOptions.value[0] ?? null;
  replaceExisting.value = false;
}

/** Jalankan salin master antar instansi. */
async function onCopy() {
  const tid = props.targetInstansiId;
  const sid = sourceInstansi.value?.instansi_id;
  if (tid == null || tid <= 0) {
    toast.warning('Instansi tujuan belum dipilih');
    return;
  }
  if (sid == null) {
    toast.warning('Pilih instansi sumber');
    return;
  }
  saving.value = true;
  try {
    const res = await module(props.moduleId, 'data', 'copy_from_instansi', {
      source_instansi_id: Number(sid),
      target_instansi_id: tid,
      replace: replaceExisting.value ? 1 : 0,
    });
    const r = res.result?.result ?? res.result;
    toast.success(res.message ?? `Disalin ${r?.inserted ?? 0} baris`);
    emit('copied');
    dialogVisible.value = false;
  } catch (e) {
    toast.error(e?.message ?? String(e));
  } finally {
    saving.value = false;
  }
}

watch(
  () => props.visible,
  (v) => {
    if (v) resetForm();
  },
);
</script>

<template>
  <Dialog
    v-model:visible="dialogVisible"
    header="Salin dari instansi lain"
    modal
    :style="{ width: 'min(28rem, 96vw)' }"
  >
    <div class="flex flex-column gap-3">
      <Message severity="info" variant="simple" size="small">
        Menyalin data master dari instansi lain ke instansi yang sedang Anda kelola.
        Baris dengan nama sama dilewati, kecuali opsi ganti diaktifkan.
      </Message>
      <div class="field">
        <label for="copy-src-instansi" class="font-medium text-sm">Instansi sumber</label>
        <Select
          id="copy-src-instansi"
          v-model="sourceInstansi"
          :options="sourceOptions"
          option-label="instansi_nama"
          size="small"
          fluid
          placeholder="Pilih instansi sumber"
          append-to="body"
        />
      </div>
      <div class="flex align-items-center gap-2">
        <Checkbox v-model="replaceExisting" input-id="copy-replace" binary />
        <label for="copy-replace" class="text-sm mb-0 cursor-pointer line-height-3">
          Ganti data yang sudah ada di instansi tujuan sebelum menyalin
        </label>
      </div>
    </div>
    <template #footer>
      <Button label="Batal" severity="secondary" size="small" @click="dialogVisible = false" />
      <Button label="Salin" icon="pi pi-copy" size="small" :loading="saving" @click="onCopy" />
    </template>
  </Dialog>
</template>

<style scoped>
.field label {
  display: block;
  margin-bottom: 0.35rem;
}
</style>
