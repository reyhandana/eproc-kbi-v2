<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed } from 'vue';
import Button from 'primevue/button';

// ============================================================
// PROPS / EMITS
// ============================================================
const props = defineProps({
  /** Visibilitas dialog pratinjau. */
  visible: { type: Boolean, default: false },
  /** URL/path berkas (sudah dapat dibuka penampil). */
  url: { type: String, default: '' },
  /** Nama tampilan berkas. */
  fileName: { type: String, default: '' },
  /** Judul dialog. */
  title: { type: String, default: 'Pratinjau berkas' },
});

const emit = defineEmits(['update:visible']);

/** Subjudul dari nama berkas. */
const subtitle = computed(() => String(props.fileName || '').trim() || 'Dokumen pendukung');
</script>

<template>
  <AppModalDialog
    :visible="visible"
    variant="info"
    icon="pi pi-eye"
    :title="title"
    :subtitle="subtitle"
    width="min(58rem, 96vw)"
    maximizable
    dialog-class="ve-berkas-preview-dialog"
    @update:visible="emit('update:visible', $event)"
  >
    <div class="ve-berkas-preview-body">
      <AppFilePreview :url="url" :file-name="fileName" height="100%" />
    </div>
    <template #footer>
      <Button label="Tutup" severity="secondary" outlined size="small" @click="emit('update:visible', false)" />
    </template>
  </AppModalDialog>
</template>
