<script setup>
/**
 * Dialog standar modul — header berwarna + body + footer.
 * Token warna/radius mengikuti Konfigurasi Tampilan (--fw-*).
 */
import { computed } from 'vue';
import Dialog from 'primevue/dialog';

const props = defineProps({
  /** Visibilitas dialog. */
  visible: { type: Boolean, default: false },
  /** Varian warna header: primary | success | danger | info. */
  variant: { type: String, default: 'primary' },
  /** Kelas ikon header (PrimeIcons). */
  icon: { type: String, default: 'pi pi-info-circle' },
  /** Judul di header. */
  title: { type: String, default: '' },
  /** Subjudul di bawah judul. */
  subtitle: { type: String, default: '' },
  /** Lebar dialog (style width). */
  width: { type: String, default: 'min(28rem, 96vw)' },
  /** Tampilkan tombol maximize. */
  maximizable: { type: Boolean, default: false },
  /** Tutup saat klik mask. */
  dismissableMask: { type: Boolean, default: true },
  /** Kelas ekstra pada root Dialog. */
  dialogClass: { type: String, default: '' },
});

const emit = defineEmits(['update:visible', 'hide']);

/** Kelas root dialog menurut varian. */
const rootClass = computed(() => {
  const v = ['primary', 'success', 'danger', 'info'].includes(props.variant)
    ? props.variant
    : 'primary';
  return ['dsc-modal', `dsc-modal--${v}`, props.dialogClass].filter(Boolean).join(' ');
});

/** Sinkron v-model visible. */
function onVisibleUpdate(val) {
  emit('update:visible', val);
}

/** Setelah dialog tertutup. */
function onHide() {
  emit('hide');
}
</script>

<template>
  <Dialog
    :visible="visible"
    modal
    :maximizable="maximizable"
    :dismissable-mask="dismissableMask"
    :closable="true"
    :class="rootClass"
    :style="{ width }"
    :pt="{
      root: { class: rootClass },
      header: { class: 'dsc-modal__header' },
      title: { class: 'dsc-modal__title-wrap' },
      content: { class: 'dsc-modal__content' },
      footer: { class: 'dsc-modal__footer' },
      closeButton: { class: 'dsc-modal__close' },
    }"
    @update:visible="onVisibleUpdate"
    @hide="onHide"
  >
    <template #header>
      <div class="dsc-modal__heading">
        <span class="dsc-modal__icon" aria-hidden="true">
          <i :class="icon" />
        </span>
        <div class="dsc-modal__titles min-w-0">
          <div class="dsc-modal__title">{{ title }}</div>
          <div v-if="subtitle" class="dsc-modal__subtitle">{{ subtitle }}</div>
        </div>
      </div>
    </template>

    <slot />

    <template v-if="$slots.footer" #footer>
      <slot name="footer" />
    </template>
  </Dialog>
</template>
