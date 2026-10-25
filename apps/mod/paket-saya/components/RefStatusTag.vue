<script setup>
/**
 * Pil status generik (label + nada + ikon) — pola RefStatusTag dev-ref-customer.
 */
defineProps({
  /** Teks pil. */
  label: { type: String, default: '' },
  /** Nada: active | info | warn | danger | inactive. */
  tone: { type: String, default: 'inactive' },
  /** Kelas ikon PrimeIcons. */
  icon: { type: String, default: '' },
});
</script>

<template>
  <span v-if="label" class="drc-status-tag" :class="`drc-status-tag--${tone}`">
    <i v-if="icon" :class="icon" aria-hidden="true"></i>{{ label }}
  </span>
</template>
