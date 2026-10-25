<script setup>
/**
 * Pil status daftar hitam (lokal modul).
 */
import { computed } from 'vue';
import { labelStatus, statusTone } from '../helpers.ts';

const props = defineProps({
  /** Kode status baris. */
  status: { type: String, default: '' },
});

/** Label dan nada warna. */
const meta = computed(() => ({
  label: labelStatus(props.status),
  tone: statusTone(props.status),
}));
</script>

<template>
  <span class="drc-status-tag" :class="'drc-status-tag--' + meta.tone">
    <i class="pi pi-ban" aria-hidden="true" />
    {{ meta.label }}
  </span>
</template>
