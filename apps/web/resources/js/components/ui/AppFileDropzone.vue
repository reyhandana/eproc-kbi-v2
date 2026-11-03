<script setup>
/**
 * Area unggah berkas standar: zona seret-lepas + tombol "Pilih Berkas"; setelah ada berkas tampil baris berkas
 * (jenis, nama, ukuran, badge status, lihat, hapus/ganti). Komponen presentasi — pengunggahan dilakukan induk
 * lewat event `select` (File). Gaya: css/fw-form-dialog.css. Skill: fw-form-dialog-standard.
 */
import { computed, ref } from 'vue';
import Button from 'primevue/button';

const props = defineProps({
  /** URL/path berkas yang sudah tersimpan ('' = belum ada). */
  url: { type: String, default: '' },
  /** Nama tampilan berkas (kosong → dari URL). */
  fileName: { type: String, default: '' },
  /** Ukuran (byte) berkas yang baru dipilih; 0 = tidak diketahui. */
  size: { type: Number, default: 0 },
  /** Filter `accept` pemilih berkas. */
  accept: { type: String, default: '.pdf,.png,.jpg,.jpeg' },
  /** Batas ukuran (MB) untuk pengecekan awal. */
  maxMb: { type: Number, default: 10 },
  /** Teks bantu di zona. */
  hint: { type: String, default: 'PDF, JPG, atau PNG · Maks. 10 MB' },
  /** Sedang mengunggah. */
  uploading: { type: Boolean, default: false },
  /** Nonaktifkan interaksi. */
  disabled: { type: Boolean, default: false },
  /** Pratinjau lewat emit `view` (dialog), bukan tab baru. */
  previewInDialog: { type: Boolean, default: false },
});

const emit = defineEmits(['select', 'clear', 'invalid', 'view']);

/** Elemen input file tersembunyi + status seret. */
const inputRef = ref(null);
const dragging = ref(false);

/** Nama berkas: prop atau segmen terakhir URL. */
const displayName = computed(() => props.fileName || decodeURIComponent(String(props.url).split('/').pop() ?? ''));
/** Ekstensi huruf besar untuk lencana jenis. */
const ext = computed(() => (displayName.value.split('.').pop() ?? '').toUpperCase().slice(0, 4));
/** Ukuran terbaca ("1,8 MB") atau kosong. */
const sizeText = computed(() => {
  if (!props.size) return '';
  const mb = props.size / (1024 * 1024);
  return mb >= 1 ? `${mb.toLocaleString('id-ID', { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(props.size / 1024))} KB`;
});

/** Buka pemilih berkas. */
function choose() {
  if (!props.disabled && !props.uploading) inputRef.value?.click();
}

/** Validasi awal lalu teruskan berkas ke induk. */
function emitFile(file) {
  if (!file) return;
  if (file.size > props.maxMb * 1024 * 1024) {
    emit('invalid', `Ukuran berkas maksimal ${props.maxMb} MB.`);
    return;
  }
  emit('select', file);
}

/** Berkas dipilih lewat dialog sistem. */
function onChange(e) {
  emitFile(e.target.files?.[0]);
  e.target.value = '';
}

/** Berkas dilepas di zona. */
function onDrop(e) {
  dragging.value = false;
  if (props.disabled || props.uploading) return;
  emitFile(e.dataTransfer?.files?.[0]);
}
</script>

<template>
  <div class="afd-drop-wrap">
    <input ref="inputRef" type="file" :accept="accept" class="afd-drop__input" tabindex="-1" aria-hidden="true" @change="onChange" />

    <div
      v-if="!url"
      class="afd-drop"
      :class="{ 'afd-drop--on': dragging, 'afd-drop--off': disabled }"
      @dragover.prevent="dragging = true"
      @dragleave.prevent="dragging = false"
      @drop.prevent="onDrop"
    >
      <i class="pi pi-cloud-upload afd-drop__icon" aria-hidden="true"></i>
      <div class="afd-drop__text">
        <strong>Seret dokumen ke sini atau <button type="button" class="afd-link" :disabled="disabled || uploading" @click="choose">pilih dari perangkat</button></strong>
        <span>{{ hint }}</span>
      </div>
      <Button label="Pilih Berkas" icon="pi pi-upload" severity="secondary" outlined size="small" :loading="uploading" :disabled="disabled" @click="choose" />
    </div>

    <div v-else class="afd-file">
      <span class="afd-file__type">{{ ext || 'FILE' }}</span>
      <div class="afd-file__main">
        <strong :title="displayName">{{ displayName }}</strong>
        <span v-if="sizeText">{{ sizeText }}</span>
      </div>
      <span class="afd-chip afd-chip--ok"><i class="pi pi-check-circle" aria-hidden="true"></i>Terunggah</span>
      <button
        v-if="previewInDialog"
        type="button"
        class="afd-icon-btn"
        aria-label="Lihat berkas"
        @click="emit('view', url)"
      ><i class="pi pi-eye" aria-hidden="true"></i></button>
      <a v-else :href="url" target="_blank" rel="noopener noreferrer" class="afd-icon-btn" aria-label="Lihat berkas"><i class="pi pi-eye" aria-hidden="true"></i></a>
      <button type="button" class="afd-icon-btn" :disabled="disabled || uploading" aria-label="Ganti berkas" @click="choose"><i class="pi pi-refresh" aria-hidden="true"></i></button>
      <button type="button" class="afd-icon-btn afd-icon-btn--danger" :disabled="disabled || uploading" aria-label="Hapus berkas" @click="emit('clear')"><i class="pi pi-trash" aria-hidden="true"></i></button>
    </div>
  </div>
</template>
