<script setup>
import { computed } from 'vue';

const props = defineProps({
  /** URL berkas untuk pratinjau dan unduh. */
  url: { type: String, default: '' },
  /** Nama berkas tampilan (opsional). */
  fileName: { type: String, default: '' },
  /** MIME type atau ekstensi (mis. application/pdf, .png) untuk deteksi pratinjau. */
  mimeOrExt: { type: String, default: '' },
});

/** URL trim; kosong = tidak ada berkas. */
const src = computed(() => String(props.url || '').trim());

/** Nama berkas untuk label dan alt. */
const displayName = computed(() => {
  const n = String(props.fileName || '').trim();
  if (n) return n;
  const u = src.value;
  if (!u) return 'Berkas';
  const parts = u.split(/[/\\?#]/);
  return parts.filter(Boolean).pop() || 'Berkas';
});

/** Petunjuk tipe dari mimeOrExt, nama, atau URL. */
const typeHint = computed(() => {
  const parts = [
    String(props.mimeOrExt || '').trim().toLowerCase(),
    displayName.value.toLowerCase(),
    src.value.toLowerCase(),
  ];
  return parts.join(' ');
});

/** Jenis pratinjau: empty | image | pdf | other. */
const previewKind = computed(() => {
  if (!src.value) return 'empty';
  const h = typeHint.value;
  if (h.includes('pdf') || /\.pdf(\?|$)/.test(h)) return 'pdf';
  if (
    /^image\//.test(String(props.mimeOrExt || '')) ||
    /\.(png|jpe?g|webp|gif|bmp|svg)(\?|$)/i.test(h)
  ) {
    return 'image';
  }
  return 'other';
});

/** Judul aksesibilitas pratinjau PDF. */
const pdfTitle = computed(() => `Pratinjau PDF: ${displayName.value}`);
</script>

<template>
  <div class="app-doc-preview" aria-live="polite">
    <div v-if="!src" class="app-doc-preview__empty">
      <i class="pi pi-file" aria-hidden="true"></i>
      <p>Tidak ada berkas untuk ditampilkan.</p>
    </div>

    <template v-else>
      <div class="app-doc-preview__toolbar">
        <span class="app-doc-preview__name" :title="displayName">{{ displayName }}</span>
        <a
          class="p-button p-component p-button-sm p-button-outlined p-button-secondary app-doc-preview__dl"
          :href="src"
          :download="displayName !== 'Berkas' ? displayName : undefined"
          rel="noopener noreferrer"
          :aria-label="`Unduh ${displayName}`"
        >
          <span class="p-button-icon pi pi-download" aria-hidden="true"></span>
          <span class="p-button-label">Unduh</span>
        </a>
      </div>

      <img
        v-if="previewKind === 'image'"
        :src="src"
        :alt="`Pratinjau gambar: ${displayName}`"
        class="app-doc-preview__img"
      />
      <object
        v-else-if="previewKind === 'pdf'"
        :data="`${src}#view=FitH`"
        type="application/pdf"
        class="app-doc-preview__frame"
        :aria-label="pdfTitle"
      >
        <iframe :src="src" class="app-doc-preview__frame" :title="pdfTitle"></iframe>
      </object>
      <div v-else class="app-doc-preview__empty app-doc-preview__empty--other">
        <i class="pi pi-file" aria-hidden="true"></i>
        <p>Pratinjau langsung tidak tersedia untuk jenis berkas ini.</p>
        <p class="app-doc-preview__hint">Gunakan tombol Unduh untuk membuka berkas.</p>
      </div>
    </template>
  </div>
</template>

<style scoped>
.app-doc-preview {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  min-height: 0;
  font-size: var(--fw-font-size-sm, 0.85rem);
  color: var(--fw-text, var(--p-text-color));
}

.app-doc-preview__toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.app-doc-preview__name {
  font-weight: 600;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.app-doc-preview__img,
.app-doc-preview__frame {
  width: 100%;
  max-height: min(70vh, 32rem);
  min-height: 12rem;
  border: 1px solid var(--fw-border, var(--p-content-border-color));
  border-radius: var(--fw-radius, 0.5rem);
  background: var(--p-content-background, #fff);
  object-fit: contain;
}

.app-doc-preview__frame {
  display: block;
}

.app-doc-preview__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  padding: 1.25rem 0.75rem;
  text-align: center;
  border: 1px dashed var(--fw-border, var(--p-content-border-color));
  border-radius: var(--fw-radius, 0.5rem);
  color: var(--p-text-muted-color, #64748b);
}

.app-doc-preview__empty .pi {
  font-size: 1.5rem;
  opacity: 0.7;
}

.app-doc-preview__empty p {
  margin: 0;
}

.app-doc-preview__hint {
  font-size: 0.8rem;
}

.app-doc-preview__dl {
  text-decoration: none;
  flex-shrink: 0;
}
</style>
