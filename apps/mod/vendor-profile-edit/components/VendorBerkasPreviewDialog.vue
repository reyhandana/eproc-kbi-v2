<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed } from 'vue';
import Button from 'primevue/button';
import Dialog from 'primevue/dialog';

// ============================================================
// PROPS / EMITS
// ============================================================
const props = defineProps({
  /** Visibilitas dialog pratinjau. */
  visible: { type: Boolean, default: false },
  /** URL/path berkas (sudah dapat dibuka penampil). */
  url: { type: String, default: '' },
  /** Nama tampilan berkas (penampil + ekstensi). */
  fileName: { type: String, default: '' },
  /** Judul (disimpan untuk kompatibilitas pemanggil; dialog tanpa header). */
  title: { type: String, default: 'Pratinjau berkas' },
});

const emit = defineEmits(['update:visible']);

/** v-model visible dialog. */
const dialogVisible = computed({
  get: () => props.visible,
  set: (v) => emit('update:visible', v),
});
</script>

<template>
  <Dialog
    v-model:visible="dialogVisible"
    modal
    maximizable
    :show-header="false"
    :dismissable-mask="true"
    class="ve-berkas-preview-dialog"
    :style="{ width: 'min(58rem, 96vw)' }"
  >
    <div class="ve-berkas-preview-body">
      <AppFilePreview :url="url" :file-name="fileName" height="100%" />
    </div>
    <template #footer>
      <Button label="Tutup" severity="secondary" outlined size="small" @click="dialogVisible = false" />
    </template>
  </Dialog>
</template>
