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
import BcEditForm from './components/BcEditForm.vue';
import './stage-beauty-contest-edit.css';

// ============================================================
// PROPS
// ============================================================
/** Payload openModule (modal): paket_tahap_id (sesi baru) atau beauty_contest_sesi_id (ubah). */
const props = defineProps({
  payload: { type: Object, default: null },
});

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'stage-beauty-contest-edit';
// Dispatcher API, formatter galat, toast, dan store modul (modal/tab).
const { module, moduleWithFiles } = useApi();
const { formatUserFacingError } = useUtils();
const toast = useToast();
const modulesStore = useModulesStore();

// ============================================================
// STATE
// ============================================================
/** Hasil beauty_contest_get: { paket, tahap, sesi, vendor_options, tim_pengadaan, bahan }. */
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
/** Sesi yang baru dibuat di dialog ini (agar simpan berikutnya = ubah, bukan buat lagi). */
const createdSesiId = ref('');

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

/** PK tahap beauty contest dari payload. */
const tahapIdPayload = computed(() => String(resolvePayload().paket_tahap_id ?? '').trim() || null);
/** PK sesi yang diubah: dari payload atau yang baru dibuat. */
const sesiId = computed(() => createdSesiId.value || String(resolvePayload().beauty_contest_sesi_id ?? '').trim() || '');
/** Penyedia yang dipilih dari tombol Jadwalkan Sesi (payload vendor_id). */
const vendorPreset = computed(() => String(resolvePayload().vendor_id ?? '').trim());
/** Header paket. */
const paket = computed(() => data.value?.paket ?? null);
/** Baris tahap. */
const tahap = computed(() => data.value?.tahap ?? null);
/** Sesi (atau { ada: false }). */
const sesi = computed(() => data.value?.sesi ?? null);
/** Daftar lampiran. */
const bahan = computed(() => (Array.isArray(data.value?.bahan) ? data.value.bahan : []));
/** Anggota tim pengadaan paket (pilihan PIC). */
const timPengadaan = computed(() => (Array.isArray(data.value?.tim_pengadaan) ? data.value.tim_pengadaan : []));
/** Penyedia yang boleh dijadwalkan. */
const vendorOptions = computed(() => (Array.isArray(data.value?.vendor_options) ? data.value.vendor_options : []));
/** Sesi sudah punya PK → boleh unggah bahan. */
const canUploadBahan = computed(() => !!sesi.value?.beauty_contest_sesi_id);

// ============================================================
// HANDLERS
// ============================================================
/** Muat konteks form. */
async function loadData() {
  await nextTick();
  const tahapId = tahapIdPayload.value;
  if (!tahapId && !sesiId.value) {
    data.value = null;
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'beauty_contest', 'get', {
      paket_tahap_id: tahapId || undefined,
      beauty_contest_sesi_id: sesiId.value || undefined,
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

/** Beri tahu kertas kerja (muat ulang ringkasan). */
function notifySaved() {
  window.dispatchEvent(
    new CustomEvent('fw:beauty-contest-saved', {
      detail: { paket_id: paket.value?.paket_id, paket_tahap_id: tahap.value?.paket_tahap_id },
    }),
  );
}

/** Tombol Tutup: beri tahu kertas kerja lalu tutup. */
function closeForm() {
  notifySaved();
  dismissForm();
}

/** Simpan jadwal + unggah bahan antrean, lalu tutup dialog. */
async function onSave() {
  const payload = formRef.value?.toPayload?.();
  if (!payload?.paket_tahap_id) {
    toast.warning('Tahap beauty contest tidak ditemukan.');
    return;
  }
  if (!payload.beauty_contest_sesi_id && !payload.vendor_id) {
    toast.warning('Pilih penyedia untuk sesi ini.');
    return;
  }
  if (!payload.sesi_mulai) {
    toast.warning('Tanggal & jam mulai wajib diisi.');
    return;
  }
  if (payload.sesi_metode === 'online' && !String(payload.sesi_link || '').trim()) {
    toast.warning('Tautan meet wajib diisi untuk metode Online.');
    return;
  }
  if (payload.sesi_metode === 'offline' && !String(payload.sesi_lokasi || '').trim()) {
    toast.warning('Alamat / lokasi wajib diisi untuk metode Onsite.');
    return;
  }
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'beauty_contest', 'save', payload);
    toast.success(res?.message || 'Sesi beauty contest disimpan.');
    // Sesi baru: simpan PK agar unggah bahan & simpan berikutnya memakai sesi yang sama.
    const newId = res?.result?.result?.beauty_contest_sesi_id ?? res?.result?.beauty_contest_sesi_id;
    if (newId && !payload.beauty_contest_sesi_id) createdSesiId.value = String(newId);
    notifySaved();
    await loadData();
    // Bahan yang dipilih sebelum jadwal tersimpan diunggah sekarang (sesi sudah punya ID).
    const bahanOk = await uploadBahanQueue([...(uploadRef.value?.files ?? [])]);
    // Tutup dialog setelah jadwal + bahan tersimpan; bila unggah bahan gagal, tetap terbuka agar bisa diulang.
    if (bahanOk) dismissForm();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Unggah satu berkas bahan (jenis lampiran) ke sesi yang sudah tersimpan. */
async function uploadBahanFile(file) {
  await moduleWithFiles(
    MODULE_ID,
    'beauty_contest',
    'berkas_upload',
    {
      beauty_contest_sesi_id: sesi.value.beauty_contest_sesi_id,
      jenis: 'lampiran',
      nama: file.name,
    },
    { file },
  );
}

/**
 * Unggah berkas satu per satu ke sesi tersimpan. Yang berhasil dibuang dari daftar FileUpload,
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
    toast.success(done.size === 1 ? 'Lampiran diunggah.' : `${done.size} lampiran diunggah.`);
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

/** Event `uploader` FileUpload (mode auto saat sesi sudah ada). */
function onBahanUploader(e) {
  return uploadBahanQueue([...(e?.files ?? [])]);
}

/** Hapus bahan. */
async function onBahanDelete(row) {
  if (!row?.beauty_contest_berkas_id) return;
  uploading.value = true;
  try {
    await module(MODULE_ID, 'beauty_contest', 'berkas_delete', {
      beauty_contest_berkas_id: row.beauty_contest_berkas_id,
    });
    toast.success('Lampiran dihapus.');
    await loadData();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    uploading.value = false;
  }
}

onMounted(loadData);
watch(tahapIdPayload, () => loadData());
</script>

<template>
  <div class="module-stage-beauty-contest-edit" :class="{ 'module-stage-beauty-contest-edit--modal': isModal }">
    <div class="sbe-page">
      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
      <div v-if="loading && !data" class="sbe-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>

      <div v-if="!loading && !tahapIdPayload && !sesiId" class="sbe-notfound">
        <i class="pi pi-trophy" aria-hidden="true"></i>
        <p>Belum ada tahap yang dipilih. Buka dari kertas kerja tahap Beauty Contest.</p>
      </div>

      <template v-else-if="data && paket && tahap">
        <p class="sbe-modal-sub">
          {{ paket.paket_kode || '—' }}
          <span aria-hidden="true"> · </span>
          {{ paket.paket_judul || '—' }}
        </p>

        <div class="sbe-body">
          <BcEditForm ref="formRef" :tahap="tahap" :sesi="sesi" :vendors="vendorOptions" :tim="timPengadaan" :vendor-preset="vendorPreset" />

          <section class="sbe-bahan" aria-label="Lampiran beauty contest">
            <div class="sbe-section-head">
              <h3><i class="pi pi-folder-open" aria-hidden="true"></i> Lampiran</h3>
            </div>
            <!-- Dropzone bawaan PrimeVue: auto-unggah bila sesi sudah ada, kalau belum diunggah saat Simpan -->
            <FileUpload
              ref="uploadRef"
              class="sbe-upload"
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
                <div class="sbe-upload-empty">
                  <i class="pi pi-cloud-upload" aria-hidden="true"></i>
                  <p>Seret berkas ke sini untuk mengunggah</p>
                  <small>PDF, Office, atau gambar · Maks. 10 MB — lampiran untuk penyedia</small>
                </div>
              </template>
            </FileUpload>
            <ul v-if="bahan.length" class="sbe-bahan-list">
              <li v-for="b in bahan" :key="b.beauty_contest_berkas_id">
                <a v-if="b.url" :href="b.url" target="_blank" rel="noopener">{{ b.nama }}</a>
                <span v-else>{{ b.nama }}</span>
                <Button
                  icon="pi pi-trash"
                  severity="danger"
                  text
                  rounded
                  size="small"
                  aria-label="Hapus lampiran"
                  :disabled="uploading"
                  @click="onBahanDelete(b)"
                />
              </li>
            </ul>
          </section>
        </div>

        <footer class="sbe-foot">
          <Button label="Tutup" severity="secondary" outlined size="small" @click="closeForm" />
          <Button label="Simpan" icon="pi pi-save" size="small" :loading="saving" @click="onSave" />
        </footer>
      </template>
    </div>
  </div>
</template>
