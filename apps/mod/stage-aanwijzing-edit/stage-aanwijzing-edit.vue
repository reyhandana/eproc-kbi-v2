<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import FileUpload from 'primevue/fileupload';
import ProgressSpinner from 'primevue/progressspinner';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import AanwijzingEditForm from './components/AanwijzingEditForm.vue';
import './stage-aanwijzing-edit.css';

// ============================================================
// PROPS
// ============================================================
/** Payload openModule (modal atau tab): paket_id, paket_tahap_id opsional. */
const props = defineProps({
  payload: { type: Object, default: null },
});

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'stage-aanwijzing-edit';
const { module, moduleWithFiles } = useApi();
const { formatUserFacingError } = useUtils();
const toast = useToast();
const modulesStore = useModulesStore();

// ============================================================
// STATE
// ============================================================
/** Hasil aanwijzing_get: { paket, tahap, aanwijzing, bahan }. */
const data = ref(null);
/** Sedang memuat. */
const loading = ref(false);
/** Sedang menyimpan. */
const saving = ref(false);
/** Sedang unggah bahan. */
const uploading = ref(false);
/** Pesan error halaman. */
const pageError = ref('');
/** Ref ke FileUpload PrimeVue (antrean berkas yang menunggu jadwal tersimpan ada di `files`). */
const uploadRef = ref(null);
/** Ref ke form anak. */
const formRef = ref(null);

// ============================================================
// COMPUTED / HELPERS
// ============================================================
/** True bila modul dibuka lewat shell modal framework. */
const isModal = computed(
  () => modulesStore.modal?.visible === true && modulesStore.modal?.module_id === MODULE_ID,
);

/** Gabungkan prop + payload modal/tab store. */
function resolvePayload() {
  const fromProps = props.payload && typeof props.payload === 'object' ? { ...props.payload } : {};
  const fromModal =
    modulesStore.modal?.module_id === MODULE_ID && modulesStore.modal.payload && typeof modulesStore.modal.payload === 'object'
      ? { ...modulesStore.modal.payload }
      : {};
  const tab = modulesStore.tabs.find((t) => t.id === modulesStore.activeTab);
  const fromTab =
    tab?.module_id === MODULE_ID && tab.payload && typeof tab.payload === 'object' ? { ...tab.payload } : {};
  return Object.assign({}, fromTab, fromModal, fromProps);
}

/** PK paket. */
const paketId = computed(() => String(resolvePayload().paket_id ?? '').trim() || null);
/** Header paket. */
const paket = computed(() => data.value?.paket ?? null);
/** Baris tahap. */
const tahap = computed(() => data.value?.tahap ?? null);
/** Meeting. */
const aanwijzing = computed(() => data.value?.aanwijzing ?? null);
/** Daftar bahan (materi). */
const bahan = computed(() => (Array.isArray(data.value?.bahan) ? data.value.bahan : []));
/** Anggota tim pengadaan paket (pilihan PIC). */
const timPengadaan = computed(() => (Array.isArray(data.value?.tim_pengadaan) ? data.value.tim_pengadaan : []));
/** Meeting sudah punya PK → boleh unggah bahan. */
const canUploadBahan = computed(() => !!aanwijzing.value?.aanwijzing_id);

// ============================================================
// HANDLERS
// ============================================================
/** Muat konteks form. */
async function loadData() {
  await nextTick();
  const p = resolvePayload();
  const id = String(p.paket_id ?? '').trim();
  if (!id) {
    data.value = null;
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'aanwijzing', 'get', {
      paket_id: id,
      paket_tahap_id: p.paket_tahap_id || undefined,
    });
    data.value = res?.result?.result ?? res?.result ?? res;
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    data.value = null;
  } finally {
    loading.value = false;
  }
}

/** Tutup modal (atau tab bila dibuka non-modal) tanpa memancarkan event. */
function dismissForm() {
  if (isModal.value) {
    modulesStore.closeModal();
    return;
  }
  const tabId = modulesStore.activeTab;
  if (tabId) modulesStore.closeTab(tabId);
}

/** Tombol Tutup: beri tahu kertas kerja (muat ulang) lalu tutup. */
function closeForm() {
  window.dispatchEvent(
    new CustomEvent('fw:aanwijzing-saved', {
      detail: { paket_id: paketId.value, paket_tahap_id: tahap.value?.paket_tahap_id },
    }),
  );
  dismissForm();
}

/** Simpan jadwal + unggah bahan antrean, lalu tutup dialog. */
async function onSave() {
  const payload = formRef.value?.toPayload?.();
  if (!payload?.paket_tahap_id) {
    toast.warning('Tahap aanwijzing tidak ditemukan.');
    return;
  }
  if (!payload.aanwijzing_mulai) {
    toast.warning('Tanggal & jam mulai wajib diisi.');
    return;
  }
  if (payload.aanwijzing_metode === 'online' && !String(payload.aanwijzing_link || '').trim()) {
    toast.warning('Tautan meet wajib diisi untuk metode Online.');
    return;
  }
  if (payload.aanwijzing_metode === 'offline' && !String(payload.aanwijzing_lokasi || '').trim()) {
    toast.warning('Alamat / lokasi wajib diisi untuk metode Onsite.');
    return;
  }
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'aanwijzing', 'save', payload);
    toast.success(res?.message || 'Jadwal aanwijzing disimpan.');
    window.dispatchEvent(
      new CustomEvent('fw:aanwijzing-saved', {
        detail: { paket_id: paketId.value, paket_tahap_id: payload.paket_tahap_id },
      }),
    );
    await loadData();
    // Bahan yang dipilih sebelum jadwal tersimpan diunggah sekarang (jadwal sudah punya ID).
    const bahanOk = await uploadBahanQueue([...(uploadRef.value?.files ?? [])]);
    // Tutup dialog setelah jadwal + bahan tersimpan; bila unggah bahan gagal, tetap terbuka agar bisa diulang.
    if (bahanOk) dismissForm();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Unggah satu berkas bahan (jenis materi) ke meeting yang sudah tersimpan. */
async function uploadBahanFile(file) {
  await moduleWithFiles(
    MODULE_ID,
    'aanwijzing',
    'berkas_upload',
    {
      aanwijzing_id: aanwijzing.value.aanwijzing_id,
      jenis: 'materi',
      nama: file.name,
    },
    { file },
  );
}

/**
 * Unggah berkas satu per satu ke meeting tersimpan. Yang berhasil dibuang dari daftar FileUpload,
 * yang gagal tetap di daftar agar bisa dicoba lagi.
 */
async function uploadBahanQueue(files) {
  if (!files.length) return true;
  if (!canUploadBahan.value) return false;
  uploading.value = true;
  /** Berkas yang sudah sukses terunggah. */
  const done = new Set();
  /** True bila semua berkas antrean berhasil diunggah. */
  let semuaOk = true;
  try {
    for (const file of files) {
      await uploadBahanFile(file);
      done.add(file);
    }
  } catch (e) {
    semuaOk = false;
    toast.error(formatUserFacingError(e));
  } finally {
    const comp = uploadRef.value;
    if (comp) comp.files = (comp.files ?? []).filter((f) => !done.has(f));
    uploading.value = false;
  }
  if (done.size) {
    toast.success(done.size === 1 ? 'Bahan diunggah.' : `${done.size} bahan diunggah.`);
    await loadData();
  }
  return semuaOk;
}

/** Validasi bawaan FileUpload (ukuran/tipe) dipindah dari pesan inline ke toast. */
function onBahanSelect() {
  const comp = uploadRef.value;
  if (!comp) return;
  for (const msg of comp.messages ?? []) toast.warning(msg);
  comp.messages = [];
}

/** Event `uploader` FileUpload (mode auto saat jadwal sudah ada). */
function onBahanUploader(e) {
  return uploadBahanQueue([...(e?.files ?? [])]);
}

/** Hapus bahan. */
async function onBahanDelete(row) {
  if (!row?.aanwijzing_berkas_id) return;
  uploading.value = true;
  try {
    await module(MODULE_ID, 'aanwijzing', 'berkas_delete', {
      aanwijzing_berkas_id: row.aanwijzing_berkas_id,
    });
    toast.success('Bahan dihapus.');
    await loadData();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    uploading.value = false;
  }
}

onMounted(loadData);
watch(paketId, () => loadData());
</script>

<template>
  <div class="module-stage-aanwijzing-edit" :class="{ 'module-stage-aanwijzing-edit--modal': isModal }">
    <div class="sae-page">
      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
      <div v-if="loading && !data" class="sae-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>

      <div v-if="!loading && !paketId" class="sae-notfound">
        <i class="pi pi-comments" aria-hidden="true"></i>
        <p>Belum ada paket yang dipilih. Buka dari kertas kerja tahap Aanwijzing.</p>
      </div>

      <template v-else-if="data && paket && tahap">
        <p class="sae-modal-sub">
          {{ paket.paket_kode || '—' }}
          <span aria-hidden="true"> · </span>
          {{ paket.paket_judul || '—' }}
          <template v-if="paket.metode_nama"><span aria-hidden="true"> · </span>{{ paket.metode_nama }}</template>
        </p>

        <div class="sae-body">
          <AanwijzingEditForm ref="formRef" :tahap="tahap" :paket="paket" :aanwijzing="aanwijzing" :tim="timPengadaan" />

          <section class="sae-bahan" aria-label="Bahan aanwijzing">
            <div class="sae-section-head">
              <h3><i class="pi pi-folder-open" aria-hidden="true"></i> Bahan Aanwijzing</h3>
            </div>
            <!-- Dropzone bawaan PrimeVue: auto-unggah bila jadwal sudah ada, kalau belum diunggah saat Simpan -->
            <FileUpload
              ref="uploadRef"
              class="sae-upload"
              mode="advanced"
              name="file"
              multiple
              custom-upload
              :auto="canUploadBahan"
              :show-upload-button="false"
              :show-cancel-button="false"
              :disabled="uploading || saving"
              :max-file-size="10 * 1024 * 1024"
              invalid-file-size-message="{0}: ukuran berkas maksimal {1}."
              choose-label="Pilih berkas"
              accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx"
              @select="onBahanSelect"
              @uploader="onBahanUploader"
            >
              <template #empty>
                <div class="sae-upload-empty">
                  <i class="pi pi-cloud-upload" aria-hidden="true"></i>
                  <p>Seret berkas ke sini untuk mengunggah</p>
                  <small>PDF, Office, atau gambar · Maks. 10 MB — tampil di proses E-Aanwijzing</small>
                </div>
              </template>
            </FileUpload>
            <ul v-if="bahan.length" class="sae-bahan-list">
              <li v-for="b in bahan" :key="b.aanwijzing_berkas_id">
                <a v-if="b.url" :href="b.url" target="_blank" rel="noopener">{{ b.nama }}</a>
                <span v-else>{{ b.nama }}</span>
                <Button
                  icon="pi pi-trash"
                  severity="danger"
                  text
                  rounded
                  size="small"
                  aria-label="Hapus bahan"
                  :disabled="uploading"
                  @click="onBahanDelete(b)"
                />
              </li>
            </ul>
          </section>
        </div>

        <footer class="sae-foot">
          <Button label="Tutup" severity="secondary" outlined size="small" @click="closeForm" />
          <Button label="Simpan" icon="pi pi-save" size="small" :loading="saving" @click="onSave" />
        </footer>
      </template>
    </div>
  </div>
</template>
