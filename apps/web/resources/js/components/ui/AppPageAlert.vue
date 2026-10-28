<script setup>
/**
 * Kontainer alert untuk pesan error/warning di halaman modul (bukan toast).
 */
defineProps({
  /** error | warn | info | success */
  severity: { type: String, default: 'error' },
  /** Judul singkat opsional di atas isi alert. */
  title: { type: String, default: '' },
});
</script>

<template>
  <div
    class="app-page-alert border-1 p-3 surface-card w-full"
    :class="`app-page-alert--${severity}`"
    role="alert"
    aria-live="polite"
  >
    <Message :severity="severity" :closable="false" class="w-full m-0 border-none shadow-none">
      <div v-if="title" class="font-semibold mb-1">{{ title }}</div>
      <slot />
    </Message>
  </div>
</template>

<style scoped>
.app-page-alert {
  border-radius: 0;
}

.app-page-alert :deep(.p-message) {
  border-radius: 0;
}

.app-page-alert--error {
  border-color: var(--p-red-200, #fecaca);
  background: color-mix(in srgb, var(--p-red-50, #fef2f2) 80%, var(--p-content-background, #fff));
}

.app-page-alert--warn {
  border-color: var(--p-yellow-200, #fde68a);
  background: color-mix(in srgb, var(--p-yellow-50, #fffbeb) 80%, var(--p-content-background, #fff));
}

.app-page-alert--info {
  border-color: var(--p-blue-200, #bfdbfe);
  background: color-mix(in srgb, var(--p-blue-50, #eff6ff) 80%, var(--p-content-background, #fff));
}

.app-page-alert--success {
  border-color: var(--p-green-200, #bbf7d0);
  background: color-mix(in srgb, var(--p-green-50, #f0fdf4) 80%, var(--p-content-background, #fff));
}

:global(.p-dark) .app-page-alert--error {
  border-color: color-mix(in srgb, var(--p-red-400) 40%, transparent);
  background: color-mix(in srgb, var(--p-red-500) 12%, var(--p-content-background));
}

:global(.p-dark) .app-page-alert--warn {
  border-color: color-mix(in srgb, var(--p-yellow-400) 40%, transparent);
  background: color-mix(in srgb, var(--p-yellow-500) 12%, var(--p-content-background));
}
</style>
