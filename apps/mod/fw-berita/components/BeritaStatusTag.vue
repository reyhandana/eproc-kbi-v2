<script setup>
/**
 * Badge status / jenis artikel berita.
 */
import { computed } from 'vue';
import { jenisLabel, statusLabel } from '../helpers.js';

const props = defineProps({
  /** Nilai mentah dari API. */
  value: { type: [String, null], default: null },
  /** `status` | `jenis` — menentukan mapping label. */
  kind: { type: String, default: 'status' },
});

/** Label yang ditampilkan. */
const label = computed(() => {
  if (props.kind === 'jenis') return jenisLabel(props.value);
  return statusLabel(props.value);
});

/** Modifier CSS tone. */
const toneClass = computed(() => {
  const key = String(props.value || label.value || '')
    .toLowerCase()
    .replace(/\s+/g, '-');
  return `fb-status-tag--${key || 'draft'}`;
});
</script>

<template>
  <span
    v-if="label"
    class="fb-status-tag"
    :class="toneClass"
  >{{ label }}</span>
</template>
