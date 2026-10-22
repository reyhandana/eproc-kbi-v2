<script setup>
/**
 * Panel pratinjau berkas dokumen (kanan tab Dokumen).
 */
import { computed } from 'vue';

const props = defineProps({
  /** Baris dokumen terpilih (null = belum pilih). */
  doc: { type: Object, default: null },
});

/** URL berkas. */
const src = computed(() => String(props.doc?.url ?? '').trim());

/** Nama tampilan. */
const displayName = computed(() => {
  const nama = String(props.doc?.nama ?? '').trim();
  if (nama) return nama;
  if (!src.value) return '';
  const parts = src.value.split('/');
  return parts[parts.length - 1] || 'Berkas';
});

/** URL PDF dengan parameter penampil (lebar halaman, tanpa panel samping). */
const pdfSrc = computed(() => (src.value.includes('#') ? src.value : `${src.value}#view=FitH&navpanes=0`));

/** image | pdf | other | empty. */
const kind = computed(() => {
  if (!src.value) return 'empty';
  const hint = `${displayName.value} ${src.value} ${props.doc?.jenis || ''}`.toLowerCase();
  if (/\.(png|jpe?g|webp|gif)(\?|$)/i.test(hint)) return 'image';
  if (/\.pdf(\?|$)/i.test(hint)) return 'pdf';
  return 'other';
});
</script>

<template>
  <aside class="ppv-dok-preview" aria-label="Pratinjau dokumen">
    <header class="ppv-dok-preview-head">
      <div class="ppv-dok-preview-title">
        <i class="pi pi-eye" aria-hidden="true"></i>
        <div>
          <strong>Pratinjau</strong>
          <span v-if="doc">{{ displayName }}</span>
          <span v-else>Pilih dokumen di daftar</span>
        </div>
      </div>
      <a
        v-if="src"
        :href="src"
        target="_blank"
        rel="noopener noreferrer"
        class="ppv-dok-open"
        aria-label="Buka dokumen di tab baru"
      >
        <i class="pi pi-external-link" aria-hidden="true"></i>
        Buka
      </a>
    </header>

    <div class="ppv-dok-preview-body">
      <div v-if="kind === 'empty'" class="ppv-dok-preview-empty">
        <i class="pi pi-file" aria-hidden="true"></i>
        <p>{{ doc ? 'Dokumen ini belum memiliki berkas.' : 'Pilih baris dokumen untuk melihat pratinjau di sini.' }}</p>
      </div>
      <img
        v-else-if="kind === 'image'"
        :src="src"
        :alt="displayName"
        class="ppv-dok-preview-img"
      />
      <object
        v-else-if="kind === 'pdf'"
        :data="pdfSrc"
        type="application/pdf"
        class="ppv-dok-preview-frame"
        :aria-label="`Pratinjau ${displayName}`"
      >
        <!-- Fallback bila peramban tidak punya penampil PDF bawaan -->
        <div class="ppv-dok-preview-other">
          <i class="pi pi-file-pdf" aria-hidden="true"></i>
          <strong>{{ displayName }}</strong>
          <p>Peramban tidak dapat menampilkan PDF di sini. Gunakan tombol Buka.</p>
        </div>
      </object>
      <div v-else class="ppv-dok-preview-other">
        <i class="pi pi-file" aria-hidden="true"></i>
        <strong>{{ displayName }}</strong>
        <p>Pratinjau langsung tidak tersedia untuk jenis berkas ini. Gunakan tombol Buka.</p>
        <dl v-if="doc" class="ppv-dok-preview-meta">
          <div><dt>Jenis</dt><dd>{{ doc.jenis || '—' }}</dd></div>
          <div><dt>Nomor</dt><dd>{{ doc.nomor || '—' }}</dd></div>
        </dl>
      </div>
    </div>
  </aside>
</template>
