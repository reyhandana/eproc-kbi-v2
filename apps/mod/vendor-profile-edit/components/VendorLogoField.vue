<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { nextTick, onBeforeUnmount, ref } from 'vue';
import Cropper from 'cropperjs/dist/cropper.esm.js';
import Button from 'primevue/button';
import Message from 'primevue/message';
import { useToast } from '@/composables/useToast';

// ============================================================
// PROPS / EMITS
// ============================================================
const props = defineProps({
  /** URL gambar yang sudah tersimpan; kosong = zona unggah. */
  url: { type: String, default: '' },
  /** Label pengguna: Foto atau Logo. */
  label: { type: String, default: 'Logo' },
  /** Form tidak boleh diubah. */
  disabled: { type: Boolean, default: false },
  /** Draft belum punya id; unggah ditolak sampai simpan draf. */
  needsDraft: { type: Boolean, default: false },
  /** Unggahan sedang berjalan. */
  uploading: { type: Boolean, default: false },
});

const emit = defineEmits(['file', 'clear', 'preview']);

// ============================================================
// STATE
// ============================================================
/** Toast untuk berkas yang ditolak sebelum dialog potong. */
const toast = useToast();

/** Input berkas tersembunyi. */
const inputRef = ref(null);
/** Wadah cropper di dalam dialog. */
const stageRef = ref(null);
/** Gambar sumber yang diganti cropperjs. */
const imageRef = ref(null);
/** Dialog potong sedang terbuka. */
const cropOpen = ref(false);
/** Gambar sumber sudah termuat di cropper. */
const cropReady = ref(false);
/** Ekspor kanvas sedang berjalan. */
const cropping = ref(false);
/** Pesan gagal di dalam dialog. */
const cropError = ref('');
/** Zona sedang menerima seretan. */
const dragging = ref(false);

/** URL objek berkas asli; dicabut saat dialog tutup. */
let objectUrl = '';
/** MIME sumber: PNG dipertahankan agar latar transparan tidak hilang. */
let sourceMime = 'image/jpeg';
/** Kedalaman seretan agar dragleave anak tidak mematikan highlight. */
let dragDepth = 0;
/** Instance cropperjs aktif. */
let cropper = null;

/** Sisi terpanjang hasil potong (px). */
const OUTPUT_MAX = 800;

/** Template cropperjs: rasio terkunci 1:1. */
const SQUARE_TEMPLATE = `<cropper-canvas background>
  <cropper-image rotatable scalable skewable translatable></cropper-image>
  <cropper-shade hidden></cropper-shade>
  <cropper-handle action="select" plain></cropper-handle>
  <cropper-selection initial-coverage="0.85" aspect-ratio="1" movable resizable outlined>
    <cropper-grid role="grid" bordered covered></cropper-grid>
    <cropper-crosshair centered></cropper-crosshair>
    <cropper-handle action="move" theme-color="rgba(255, 255, 255, 0.35)"></cropper-handle>
    <cropper-handle action="n-resize"></cropper-handle>
    <cropper-handle action="e-resize"></cropper-handle>
    <cropper-handle action="s-resize"></cropper-handle>
    <cropper-handle action="w-resize"></cropper-handle>
    <cropper-handle action="ne-resize"></cropper-handle>
    <cropper-handle action="nw-resize"></cropper-handle>
    <cropper-handle action="se-resize"></cropper-handle>
    <cropper-handle action="sw-resize"></cropper-handle>
  </cropper-selection>
</cropper-canvas>`;

// ============================================================
// METHODS
// ============================================================
/** Lepas URL objek berkas asli. */
function revokeUrl() {
  if (!objectUrl) return;
  URL.revokeObjectURL(objectUrl);
  objectUrl = '';
}

/** Hancurkan cropper bila dialog ditutup atau diganti. */
function destroyCropper() {
  cropper?.destroy();
  cropper = null;
}

/** Boleh memilih berkas. Draft yang belum tersimpan diberi tahu, bukan dibuka. */
function canPick() {
  if (props.disabled || props.uploading || cropOpen.value) return false;
  if (props.needsDraft) {
    toast.info('Simpan draft terlebih dahulu untuk mengunggah berkas.');
    return false;
  }
  return true;
}

/** Buka pemilih berkas sistem. */
function choose() {
  if (!canPick()) return;
  inputRef.value?.click();
}

/** Terima satu gambar, lalu buka dialog potong. */
function takeFile(file) {
  if (!file || !canPick()) return;
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  const mime = file.type || (ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg');
  if (!['png', 'jpg', 'jpeg', 'webp'].includes(ext) && !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    toast.error(`${props.label} harus berupa gambar PNG, JPG, atau WEBP.`);
    return;
  }
  if (file.size > 10 * 1024 * 1024) {
    toast.error('Ukuran berkas maksimal 10 MB.');
    return;
  }
  revokeUrl();
  destroyCropper();
  sourceMime = mime === 'image/png' ? 'image/png' : 'image/jpeg';
  objectUrl = URL.createObjectURL(file);
  cropError.value = '';
  cropReady.value = false;
  cropOpen.value = true;
}

/** Berkas dipilih dari dialog sistem. */
function onChange(event) {
  takeFile(event.target.files?.[0]);
  event.target.value = '';
}

/** Mulai highlight saat berkas masuk zona. */
function onDragEnter() {
  if (props.disabled || props.uploading || props.needsDraft) return;
  dragDepth += 1;
  dragging.value = true;
}

/** Matikan highlight hanya setelah pointer benar-benar keluar. */
function onDragLeave() {
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dragging.value = false;
}

/** Berkas dilepas di zona. */
function onDrop(event) {
  dragDepth = 0;
  dragging.value = false;
  if (props.disabled || props.uploading) return;
  takeFile(event.dataTransfer?.files?.[0]);
}

/** Pasang cropper setelah dialog tampil (ukuran wadah sudah pasti). */
async function onCropShow() {
  cropError.value = '';
  cropReady.value = false;
  await nextTick();
  if (!imageRef.value || !stageRef.value) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
  const img = imageRef.value;
  const stage = stageRef.value;
  if (!img || !stage || !objectUrl) {
    cropError.value = 'Gambar tidak dapat dibuka. Coba berkas lain.';
    return;
  }
  destroyCropper();
  img.alt = props.label;
  img.src = objectUrl;
  try {
    cropper = new Cropper(img, { container: stage, template: SQUARE_TEMPLATE });
    await cropper.getCropperImage()?.$ready();
    const selection = cropper.getCropperSelection();
    if (selection) selection.aspectRatio = 1;
    cropReady.value = true;
  } catch {
    cropError.value = 'Gambar tidak dapat dibuka. Coba berkas lain.';
  }
}

/** Bersihkan cropper saat dialog tertutup. */
function onCropHide() {
  destroyCropper();
  revokeUrl();
  cropReady.value = false;
  cropping.value = false;
}

/** Kanvas hasil potong, sisi terpanjang dibatasi. */
async function exportCanvas(selection) {
  const raw = await selection.$toCanvas();
  const scale = Math.min(1, OUTPUT_MAX / Math.max(raw.width, raw.height, 1));
  if (scale >= 1) return raw;
  return selection.$toCanvas({
    width: Math.max(1, Math.round(raw.width * scale)),
    height: Math.max(1, Math.round(raw.height * scale)),
  });
}

/** JPEG tanpa kanal alpha: latar putih agar sudut transparan tidak menjadi hitam. */
function flattenWhite(canvas) {
  const out = document.createElement('canvas');
  out.width = canvas.width;
  out.height = canvas.height;
  const ctx = out.getContext('2d');
  if (!ctx) return canvas;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(canvas, 0, 0);
  return out;
}

/** Ubah kanvas menjadi Blob unduhan. */
function canvasToBlob(canvas, type) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('blob'))), type, 0.92);
  });
}

/** Potong, lalu kirim berkas ke induk untuk diunggah. */
async function confirmCrop() {
  const selection = cropper?.getCropperSelection();
  if (!selection || cropping.value) return;
  cropping.value = true;
  cropError.value = '';
  try {
    const png = sourceMime === 'image/png';
    const canvas = png ? await exportCanvas(selection) : flattenWhite(await exportCanvas(selection));
    const blob = await canvasToBlob(canvas, png ? 'image/png' : 'image/jpeg');
    const file = new File([blob], png ? 'logo.png' : 'logo.jpg', { type: blob.type });
    cropOpen.value = false;
    emit('file', file);
  } catch {
    cropError.value = 'Gambar tidak dapat dipotong. Coba lagi.';
  } finally {
    cropping.value = false;
  }
}

onBeforeUnmount(() => {
  destroyCropper();
  revokeUrl();
});
</script>

<template>
  <div class="ve-logo-field">
    <input ref="inputRef" type="file" accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" class="ve-logo-file" tabindex="-1" aria-hidden="true" @change="onChange" />

    <div v-if="url" class="ve-logo-thumb">
      <button type="button" class="ve-logo-thumb__link" :aria-label="`Lihat ${label.toLowerCase()}`" @click="emit('preview', url)">
        <img :src="url" :alt="label" />
      </button>
      <button v-if="!disabled" type="button" class="ve-logo-x" :disabled="uploading" :aria-label="`Hapus ${label.toLowerCase()}`" @click="emit('clear')">
        <i class="pi pi-times" aria-hidden="true"></i>
      </button>
    </div>

    <div v-else-if="uploading" class="ve-logo-pending" role="status">
      <i class="pi pi-spin pi-spinner" aria-hidden="true"></i>
      <span>Mengunggah…</span>
    </div>

    <p v-else-if="disabled" class="ve-logo-empty">Belum ada {{ label.toLowerCase() }}.</p>

    <div
      v-else
      class="ve-logo-drop"
      :class="{ 've-logo-drop--on': dragging }"
      @dragover.prevent
      @dragenter.prevent="onDragEnter"
      @dragleave.prevent="onDragLeave"
      @drop.prevent="onDrop"
      @click="choose"
    >
      <span class="ve-logo-drop__icon" aria-hidden="true"><i class="pi pi-cloud-upload"></i></span>
      <div class="ve-logo-drop__text">
        <strong>Seret {{ label.toLowerCase() }} ke sini atau <button type="button" class="ve-logo-drop__link" @click.stop="choose">pilih dari perangkat</button></strong>
        <span>PNG, JPG, atau WEBP · potongan persegi · maks. 10 MB</span>
      </div>
      <Button label="Pilih gambar" icon="pi pi-upload" severity="secondary" outlined size="small" @click.stop="choose" />
    </div>

    <AppModalDialog
      v-model:visible="cropOpen"
      variant="primary"
      icon="pi pi-image"
      :title="`Potong ${label.toLowerCase()}`"
      subtitle="Geser dan perbesar gambar. Hasilnya berbentuk persegi."
      width="min(34rem, 96vw)"
      dialog-class="ve-logo-crop"
      @show="onCropShow"
      @hide="onCropHide"
    >
      <div ref="stageRef" class="ve-logo-crop-stage">
        <img ref="imageRef" alt="" />
      </div>
      <p class="ve-logo-crop-note">Rasio tetap 1:1.</p>
      <Message v-if="cropError" severity="error" size="small" variant="simple" class="ve-logo-crop-msg">{{ cropError }}</Message>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" :disabled="cropping" @click="cropOpen = false" />
        <Button label="Gunakan" icon="pi pi-check" size="small" :disabled="!cropReady" :loading="cropping" @click="confirmCrop" />
      </template>
    </AppModalDialog>
  </div>
</template>
