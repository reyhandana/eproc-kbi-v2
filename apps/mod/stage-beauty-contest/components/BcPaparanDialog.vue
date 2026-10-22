<script setup>
/**
 * Dialog penyedia: unggah / hapus bahan paparan untuk sesi E-Beauty Contest miliknya.
 */
import { computed, ref, watch } from 'vue';
import Button from 'primevue/button';
import FileUpload from 'primevue/fileupload';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import { useApi } from '@/composables/useApi';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';

const props = defineProps({
  /** v-model:visible. */
  visible: { type: Boolean, default: false },
  /** ID modul pemanggil (RBAC + dispatcher). */
  moduleId: { type: String, required: true },
  /** Sesi tujuan unggah. */
  sesiId: { type: String, default: '' },
  /** Nama paket (subjudul). */
  paketJudul: { type: String, default: '' },
  /** Boleh mengunggah / menghapus (sesi masih aktif). */
  editable: { type: Boolean, default: true },
  /** Hak action hapus berkas. */
  canDelete: { type: Boolean, default: false },
});
const emit = defineEmits(['update:visible']);

// Dispatcher API (+ unggah), konfirmasi, toast, util
const { module, moduleWithFiles } = useApi();
const swal = useSwal();
const toast = useToast();
const { formatUserFacingError, formatDate } = useUtils();

/** Berkas paparan sesi ini. */
const items = ref([]);
/** Sedang memuat daftar. */
const loading = ref(false);
/** Sedang mengunggah / menghapus. */
const busy = ref(false);
/** Galat di dalam dialog. */
const error = ref('');

/** Tutup dialog. */
function close() {
  emit('update:visible', false);
}

/** Muat daftar bahan paparan sesi. */
async function load() {
  if (!props.sesiId) return;
  loading.value = true;
  error.value = '';
  try {
    const res = await module(props.moduleId, 'beauty_contest', 'get', { beauty_contest_sesi_id: props.sesiId });
    const r = res?.result?.result ?? res?.result ?? res;
    items.value = (Array.isArray(r?.berkas) ? r.berkas : []).filter((b) => b.berkas_jenis === 'paparan');
  } catch (e) {
    error.value = formatUserFacingError(e);
    items.value = [];
  } finally {
    loading.value = false;
  }
}

/** Unggah berkas terpilih sebagai bahan paparan. */
async function onUpload(e) {
  busy.value = true;
  error.value = '';
  try {
    for (const file of e?.files ?? []) {
      await moduleWithFiles(props.moduleId, 'beauty_contest', 'berkas_upload', { beauty_contest_sesi_id: props.sesiId, jenis: 'paparan', nama: file.name }, { file });
    }
    toast.success('Bahan paparan diunggah.');
    await load();
  } catch (err) {
    error.value = formatUserFacingError(err);
  } finally {
    busy.value = false;
  }
}

/** Hapus satu bahan paparan setelah konfirmasi. */
async function onHapus(b) {
  const ok = await swal.confirm('Hapus bahan paparan?', b.berkas_nama || '', 'Ya, Hapus');
  if (!ok) return;
  busy.value = true;
  error.value = '';
  try {
    await module(props.moduleId, 'beauty_contest', 'berkas_delete', { beauty_contest_berkas_id: b.beauty_contest_berkas_id });
    toast.success('Bahan paparan dihapus.');
    await load();
  } catch (err) {
    error.value = formatUserFacingError(err);
  } finally {
    busy.value = false;
  }
}

/** Boleh mengubah bahan? */
const bisaUbah = computed(() => props.editable);

watch(
  () => props.visible,
  (v) => {
    if (v) void load();
  },
);
</script>

<template>
  <AppModalDialog
    :visible="visible"
    variant="primary"
    icon="pi pi-desktop"
    title="Bahan Paparan"
    :subtitle="paketJudul || 'E-Beauty Contest'"
    size="md"
    @update:visible="(v) => emit('update:visible', v)"
  >
    <Message severity="info" :closable="false" class="mb-3">
      Unggah bahan presentasi Anda untuk sesi E-Beauty Contest. Panitia dapat melihat berkas ini di ruang kerja sesi.
    </Message>
    <Message v-if="error" severity="error" :closable="false" class="mb-3">{{ error }}</Message>

    <div v-if="loading" class="flex justify-center py-3"><ProgressSpinner style="width: 1.75rem; height: 1.75rem" /></div>
    <p v-else-if="!items.length" class="text-sm opacity-70">Belum ada bahan paparan.</p>
    <ul v-else class="m-0 list-none p-0">
      <li v-for="b in items" :key="b.beauty_contest_berkas_id" class="flex items-center justify-between gap-2 py-1">
        <span class="min-w-0 truncate">
          <a v-if="b.berkas_url" :href="b.berkas_url" target="_blank" rel="noopener">{{ b.berkas_nama }}</a>
          <span v-else>{{ b.berkas_nama }}</span>
          <small class="ml-2 opacity-60">{{ formatDate(b.created_at, 'DM3Y_JAM') }}</small>
        </span>
        <Button
          v-if="bisaUbah && canDelete"
          icon="pi pi-trash"
          severity="danger"
          text
          rounded
          size="small"
          aria-label="Hapus bahan paparan"
          :disabled="busy"
          @click="onHapus(b)"
        />
      </li>
    </ul>

    <FileUpload
      v-if="bisaUbah"
      class="mt-3"
      mode="basic"
      name="file"
      auto
      custom-upload
      multiple
      choose-label="Unggah bahan paparan"
      :disabled="busy"
      :max-file-size="10 * 1024 * 1024"
      accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx"
      @uploader="onUpload"
    />
    <p v-else class="mt-3 text-sm opacity-70">Sesi sudah tidak aktif; bahan tidak dapat diubah.</p>

    <template #footer>
      <Button label="Tutup" severity="secondary" outlined size="small" @click="close" />
    </template>
  </AppModalDialog>
</template>
