<script setup>
/**
 * Pil status definisi atau versi workflow.
 */
import { computed } from 'vue';

const props = defineProps({
  /** Status versi: draft / published / retired. */
  status: { type: String, default: '' },
  /** 1 = definisi aktif. */
  enabled: { type: [Number, Boolean, String], default: null },
});

/** Nada + label. */
const view = computed(() => {
  const st = String(props.status ?? '').trim().toLowerCase();
  if (st === 'published') return { tone: 'active', label: 'Terbit' };
  if (st === 'draft') return { tone: 'draft', label: 'Draf' };
  if (st === 'retired') return { tone: 'inactive', label: 'Diganti' };
  const on = props.enabled === true || Number(props.enabled) === 1;
  return on ? { tone: 'active', label: 'Aktif' } : { tone: 'inactive', label: 'Nonaktif' };
});
</script>

<template>
  <span class="drc-status-tag" :class="`drc-status-tag--${view.tone}`">{{ view.label }}</span>
</template>
