<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import Message from 'primevue/message';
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

/** Tutup modal (atau tab bila dibuka non-modal). */
function closeForm() {
  window.dispatchEvent(
    new CustomEvent('fw:aanwijzing-saved', {
      detail: { paket_id: paketId.value, paket_tahap_id: tahap.value?.paket_tahap_id },
    }),
  );
  if (isModal.value) {
    modulesStore.closeModal();
    return;
  }
  const tabId = modulesStore.activeTab;
  if (tabId) modulesStore.closeTab(tabId);
}

/** Simpan jadwal; tetap di form agar bisa unggah bahan. */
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
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'aanwijzing', 'save', payload);
    toast.success(res?.message || 'Jadwal aanwijzing disimpan.');
    window.dispatchEvent(
      new CustomEvent('fw:aanwijzing-saved', {
        detail: { paket_id: paketId.value, paket_tahap_id: payload.paket_tahap_id },
      }),
    );
    await loadData();
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Unggah bahan (jenis materi). */
async function onBahanSelect(file) {
  if (!file || !canUploadBahan.value) return;
  uploading.value = true;
  pageError.value = '';
  try {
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
    toast.success('Bahan diunggah.');
    await loadData();
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    uploading.value = false;
  }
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
          <AanwijzingEditForm ref="formRef" :tahap="tahap" :paket="paket" :aanwijzing="aanwijzing" />

          <section class="pp-pg-card sae-bahan" aria-label="Bahan aanwijzing">
            <header class="pp-pg-card-head">
              <h3><i class="pi pi-folder-open" aria-hidden="true"></i> Bahan Aanwijzing</h3>
            </header>
            <Message v-if="!canUploadBahan" severity="warn" :closable="false">
              Simpan jadwal dulu agar dapat mengunggah bahan. Bahan akan tampil di modul proses E-Aanwijzing.
            </Message>
            <template v-else>
              <AppFileDropzone
                :url="''"
                :file-name="''"
                :size="0"
                :uploading="uploading"
                accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx"
                hint="PDF, Office, atau gambar · Maks. 10 MB — tampil di proses E-Aanwijzing"
                @select="onBahanSelect"
                @invalid="(m) => toast.warning(m)"
              />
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
              <p v-else class="sae-bahan-empty">Belum ada bahan. Unggah materi untuk peserta.</p>
            </template>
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
