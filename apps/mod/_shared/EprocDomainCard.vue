<script setup>
/**
 * Chrome Card bersama modul domain eProcurement — pola visual master-data-metode.
 */
import Card from 'primevue/card';

defineProps({
  /** Judul kartu. */
  title: { type: String, required: true },
  /** Subtitle di bawah judul. */
  description: { type: String, default: '' },
  /** Kelas ikon Tabler/Prime. */
  icon: { type: String, default: 'ti ti-file' },
});
</script>

<template>
  <div class="eproc-domain-card" style="font-size: var(--fw-font-size-md)">
    <Card>
      <template #title>
        <div class="edc-head flex flex-wrap align-items-center justify-content-between gap-2 w-full">
          <span class="inline-flex align-items-center gap-2">
            <i :class="icon" aria-hidden="true" />
            {{ title }}
          </span>
          <div class="edc-actions inline-flex flex-wrap align-items-center gap-2">
            <slot name="actions" />
          </div>
        </div>
      </template>
      <template v-if="description || $slots.subtitle" #subtitle>
        <slot name="subtitle">{{ description }}</slot>
      </template>
      <template #content>
        <slot />
      </template>
    </Card>
  </div>
</template>

<style scoped>
.edc-head {
  width: 100%;
}

.edc-actions {
  margin-left: auto;
}
</style>
