<script setup>
/**
 * Pratinjau berkas (gambar / PDF) untuk panel detail & dialog.
 * PDF dimaterialkan ke blob:application/pdf agar penampil bawaan peramban
 * menampilkan isi (bukan kotak kosong) — termasuk URL /storage dan unggahan lokal.
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue';

const props = defineProps({
  /** URL berkas untuk pratinjau dan unduh. */
  url: { type: String, default: '' },
  /** Nama berkas tampilan (opsional). */
  fileName: { type: String, default: '' },
  /** MIME type atau ekstensi (mis. application/pdf, .png) untuk deteksi pratinjau. */
  mimeOrExt: { type: String, default: '' },
});

/** URL sumber yang sudah siap ditampilkan (boleh blob: hasil fetch). */
const displaySrc = ref('');
/** Sedang memuat PDF dari URL server. */
const loading = ref(false);
/** Blob URL yang dibuat komponen ini (harus di-revoke). */
let ownedBlobUrl = '';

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
  const mime = String(props.mimeOrExt || '').toLowerCase();
  if (mime === 'application/pdf' || h.includes('pdf') || /\.pdf(\?|$)/.test(h)) return 'pdf';
  if (
    /^image\//.test(mime) ||
    /\.(png|jpe?g|webp|gif|bmp|svg)(\?|$)/i.test(h)
  ) {
    return 'image';
  }
  // blob: tanpa ekstensi di URL — anggap PDF bila mime kosong (unggah dokumen)
  if (src.value.startsWith('blob:') && !mime) return 'pdf';
  return 'other';
});

/** Judul aksesibilitas pratinjau PDF. */
const pdfTitle = computed(() => `Pratinjau PDF: ${displayName.value}`);

/** Lepas blob yang dimiliki komponen. */
function revokeOwnedBlob() {
  if (ownedBlobUrl) {
    URL.revokeObjectURL(ownedBlobUrl);
    ownedBlobUrl = '';
  }
}

/**
 * Siapkan src tampilan: gambar/blob langsung; PDF dari server di-fetch
 * lalu dibuat ulang sebagai blob agar Content-Type pasti application/pdf.
 */
async function prepareDisplay(url, kind) {
  revokeOwnedBlob();
  displaySrc.value = '';
  loading.value = false;
  if (!url || kind === 'empty' || kind === 'other') {
    if (kind === 'other') displaySrc.value = url;
    return;
  }
  if (kind === 'image' || url.startsWith('blob:')) {
    displaySrc.value = url;
    return;
  }
  // PDF dari /storage atau URL http(s)
  loading.value = true;
  try {
    const res = await fetch(url, { credentials: 'same-origin' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = await res.arrayBuffer();
    const blob = new Blob([buf], { type: 'application/pdf' });
    ownedBlobUrl = URL.createObjectURL(blob);
    displaySrc.value = ownedBlobUrl;
  } catch {
    // Fallback: URL asli + parameter penampil bawaan
    displaySrc.value = url.includes('#') ? url : `${url}#view=FitH&navpanes=0`;
  } finally {
    loading.value = false;
  }
}

watch(
  [src, previewKind],
  ([u, k]) => {
    prepareDisplay(u, k);
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  revokeOwnedBlob();
});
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
          target="_blank"
          rel="noopener noreferrer"
          :aria-label="`Buka ${displayName}`"
        >
          <span class="p-button-icon pi pi-external-link" aria-hidden="true"></span>
          <span class="p-button-label">Buka</span>
        </a>
      </div>

      <div v-if="loading" class="app-doc-preview__empty">
        <i class="pi pi-spin pi-spinner" aria-hidden="true"></i>
        <p>Memuat pratinjau…</p>
      </div>

      <img
        v-else-if="previewKind === 'image' && displaySrc"
        :src="displaySrc"
        :alt="`Pratinjau gambar: ${displayName}`"
        class="app-doc-preview__img"
      />

      <!-- object + iframe: object sering lebih andal menampilkan isi PDF di dalam dialog -->
      <object
        v-else-if="previewKind === 'pdf' && displaySrc"
        :key="displaySrc"
        :data="displaySrc"
        type="application/pdf"
        class="app-doc-preview__frame"
        :aria-label="pdfTitle"
      >
        <iframe
          :src="displaySrc"
          class="app-doc-preview__frame app-doc-preview__frame--inner"
          :title="pdfTitle"
        />
      </object>

      <div v-else-if="previewKind === 'other'" class="app-doc-preview__empty app-doc-preview__empty--other">
        <i class="pi pi-file" aria-hidden="true"></i>
        <p>Pratinjau langsung tidak tersedia untuk jenis berkas ini.</p>
        <p class="app-doc-preview__hint">Gunakan tombol Buka untuk membuka berkas.</p>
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
  flex: 1 1 auto;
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

.app-doc-preview__img {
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
  width: 100%;
  height: min(55vh, 28rem);
  min-height: 22rem;
  border: 1px solid var(--fw-border, var(--p-content-border-color));
  border-radius: var(--fw-radius, 0.5rem);
  background: var(--p-content-background, #fff);
}

.app-doc-preview__frame--inner {
  border: 0;
  min-height: 22rem;
  height: 100%;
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
  min-height: 12rem;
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
