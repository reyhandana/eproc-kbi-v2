<script setup>
/**
 * Dialog standar FW-Integra — header terang + body + footer (token --fw-*).
 * Global: terdaftar di app.js. Acuan visual: modul dev-ref-customer.
 */
import { computed, nextTick, ref } from 'vue';
import Dialog from 'primevue/dialog';

/** Peta ukuran preset → style width. */
const SIZE_WIDTH = {
  sm: 'min(26rem, 96vw)',
  md: 'min(28rem, 96vw)',
  form: 'min(52rem, 96vw)',
};

const props = defineProps({
  /** Visibilitas dialog. */
  visible: { type: Boolean, default: false },
  /** Header selalu terang. Nilai lain hanya mewarnai penanda di badan. */
  variant: { type: String, default: 'light' },
  /** Kelas ikon header (PrimeIcons). */
  icon: { type: String, default: 'pi pi-info-circle' },
  /** Judul di header. */
  title: { type: String, default: '' },
  /** Subjudul di bawah judul. */
  subtitle: { type: String, default: '' },
  /**
   * Preset lebar: sm (konfirmasi/sukses) | md (default) | form (CRUD panjang).
   * Diabaikan jika `width` diisi.
   */
  size: { type: String, default: 'md' },
  /** Lebar dialog eksplisit (mengalahkan `size`). */
  width: { type: String, default: '' },
  /** Tampilkan tombol maximize — saran untuk size=form / konten panjang. */
  maximizable: { type: Boolean, default: false },
  /**
   * Buka sudah maximized. PrimeVue Dialog menyimpan maximized di state internal
   * (bukan prop), jadi kita panggil maximize() saat @show.
   */
  maximized: { type: Boolean, default: false },
  /** Tutup saat klik mask. */
  dismissableMask: { type: Boolean, default: true },
  /** Kelas ekstra pada root Dialog (mis. fw-modal--form). */
  dialogClass: { type: String, default: '' },
});

const emit = defineEmits(['update:visible', 'hide', 'show']);

/** Instansi Dialog untuk maximize programatik. */
const dialogRef = ref(null);

/** Lebar efektif dari width atau preset size. */
const dialogWidth = computed(() => {
  if (props.width) return props.width;
  const key = ['sm', 'md', 'form'].includes(props.size) ? props.size : 'md';
  return SIZE_WIDTH[key];
});

/** Kelas root dialog menurut varian + dialogClass. */
const rootClass = computed(() => {
  const v = ['light', 'primary', 'success', 'danger', 'info'].includes(props.variant)
    ? props.variant
    : 'light';
  /** Form panjang: padding/konten khusus + auto-class bila size=form. */
  const formClass =
    props.size === 'form' && !String(props.dialogClass).includes('fw-modal--form')
      ? 'fw-modal--form'
      : '';
  return ['fw-modal', `fw-modal--${v}`, formClass, props.dialogClass].filter(Boolean).join(' ');
});

/** Sinkron v-model visible. */
function onVisibleUpdate(val) {
  emit('update:visible', val);
}

/** Setelah dialog terbuka — optional maximize awal. */
async function onShow() {
  emit('show');
  if (!props.maximized || !props.maximizable) return;
  await nextTick();
  const dlg = dialogRef.value;
  if (dlg && !dlg.maximized && typeof dlg.maximize === 'function') {
    dlg.maximize({});
  }
}

/** Setelah dialog tertutup. */
function onHide() {
  emit('hide');
}
</script>

<template>
  <Dialog
    ref="dialogRef"
    :visible="visible"
    modal
    :maximizable="maximizable"
    :dismissable-mask="dismissableMask"
    :closable="true"
    :class="rootClass"
    :style="{ width: dialogWidth }"
    :pt="{
      root: { class: rootClass },
      header: { class: 'fw-modal__header' },
      title: { class: 'fw-modal__title-wrap' },
      content: { class: 'fw-modal__content' },
      footer: { class: 'fw-modal__footer' },
      closeButton: { class: 'fw-modal__close' },
    }"
    @update:visible="onVisibleUpdate"
    @show="onShow"
    @hide="onHide"
  >
    <template #header>
      <div class="fw-modal__heading">
        <span class="fw-modal__icon" aria-hidden="true">
          <i :class="icon" />
        </span>
        <div class="fw-modal__titles min-w-0">
          <div class="fw-modal__title">{{ title }}</div>
          <div v-if="subtitle" class="fw-modal__subtitle">{{ subtitle }}</div>
        </div>
      </div>
    </template>

    <slot />

    <template v-if="$slots.footer" #footer>
      <slot name="footer" />
    </template>
  </Dialog>
</template>
