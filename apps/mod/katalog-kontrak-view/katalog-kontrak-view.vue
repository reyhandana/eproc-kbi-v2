<script setup>
import { computed, ref, watch } from 'vue';
import Button from 'primevue/button';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import Tag from 'primevue/tag';
import Textarea from 'primevue/textarea';
import AppFileDropzone from '@/components/ui/AppFileDropzone.vue';
import AppModalDialog from '@/components/ui/AppModalDialog.vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useActorWorkContext } from '@/composables/useActorWorkContext';
import { useApi } from '@/composables/useApi';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import './katalog-kontrak-view.css';

const props = defineProps({
    /** Payload tab. */
    payload: { type: Object, default: null },
});

/** ID modul. */
const MODULE_ID = 'katalog-kontrak-view';

/** Label. */
const STATUS_LABEL = { draft: 'Draf', aktif: 'Aktif', selesai: 'Selesai', batal: 'Dibatalkan' };
const SUMBER_LABEL = { langsung: 'Beli langsung', penawaran: 'Hasil penawaran' };

/** API. */
const { module, moduleWithFiles } = useApi();
/** Konteks jabatan (dari payload tab atau picker otomatis). */
const { withWorkContext, loadJabatanOptions, setActiveUserJabatanId, workContextError } =
    useActorWorkContext(MODULE_ID);
/** API dengan user_jabatan_id. */
function api(option, action, data = {}) {
    return module(MODULE_ID, option, action, withWorkContext(data));
}
/** Upload berkas dengan user_jabatan_id. */
function apiWithFiles(option, action, data = {}, files = {}) {
    return moduleWithFiles(MODULE_ID, option, action, withWorkContext(data), files);
}
/** Siapkan jabatan dari payload atau daftar penempatan. */
async function ensureWorkContext() {
    const fromPayload = String(props.payload?.user_jabatan_id ?? '').trim();
    if (fromPayload) {
        setActiveUserJabatanId(fromPayload);
        return true;
    }
    return loadJabatanOptions();
}
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError, formatRupiah, formatDate } = useUtils();
const modulesStore = useModulesStore();

/** State. */
const loading = ref(false);
const pageError = ref('');
const detail = ref(null);
const actionVisible = ref(false);
const actionMode = ref('complete');
const actionCatatan = ref('');
const actionError = ref('');
const acting = ref(false);
/** Sedang unggah dokumen. */
const uploading = ref(false);
/** Galat unggah/hapus dokumen. */
const dokumenError = ref('');

/** PK. */
const kontrakId = computed(() => String(props.payload?.katalog_kontrak_id ?? '').trim());
/** Judul. */
const pageTitle = computed(
    () => String(detail.value?.katalog_kontrak_judul ?? props.payload?.title ?? 'Detail kontrak'),
);
/** Boleh unggah/hapus dokumen. */
const canManageDokumen = computed(() => Boolean(detail.value?.can_manage_dokumen));
/** Daftar lampiran. */
const dokumen = computed(() => (Array.isArray(detail.value?.dokumen) ? detail.value.dokumen : []));

/** Apakah path dokumen adalah gambar. */
function isImageDokumen(row) {
    const mime = String(row?.katalog_kontrak_dokumen_mime ?? '');
    return mime.startsWith('image/');
}

/** Muat detail. */
async function loadDetail() {
    const id = kontrakId.value;
    if (!id) {
        pageError.value = 'Kontrak tidak ditemukan.';
        return;
    }
    loading.value = true;
    pageError.value = '';
    dokumenError.value = '';
    try {
        const res = await api( 'kontrak', 'get', { katalog_kontrak_id: id });
        detail.value = res.result?.result ?? res.result;
    } catch (e) {
        pageError.value = formatUserFacingError(e);
        detail.value = null;
    } finally {
        loading.value = false;
    }
}

/** Tutup tab. */
function closeTab() {
    const tabId = modulesStore.activeTab;
    if (tabId) modulesStore.closeTab(tabId);
}

/** Buka dialog aksi. */
function openAction(mode) {
    actionMode.value = mode;
    actionCatatan.value = '';
    actionError.value = '';
    actionVisible.value = true;
}

/** Kirim complete/cancel. */
async function submitAction() {
    actionError.value = '';
    acting.value = true;
    try {
        const action = actionMode.value === 'complete' ? 'complete' : 'cancel';
        const res = await api( 'kontrak', action, {
            katalog_kontrak_id: kontrakId.value,
            catatan: actionCatatan.value,
        });
        toast.success(res.message || 'Status diperbarui.');
        actionVisible.value = false;
        await loadDetail();
    } catch (e) {
        actionError.value = formatUserFacingError(e);
    } finally {
        acting.value = false;
    }
}

/** Unggah lampiran kontrak. */
async function handleDokumenSelect(file) {
    if (!canManageDokumen.value || !kontrakId.value) return;
    uploading.value = true;
    dokumenError.value = '';
    try {
        const res = await apiWithFiles(
            'kontrak',
            'dokumen_upload',
            { katalog_kontrak_id: kontrakId.value },
            { file },
        );
        toast.success(res.message || 'Dokumen diunggah.');
        await loadDetail();
    } catch (e) {
        dokumenError.value = formatUserFacingError(e);
    } finally {
        uploading.value = false;
    }
}

/** Galat validasi dropzone lokal. */
function handleDokumenInvalid(msg) {
    dokumenError.value = String(msg || 'Berkas tidak valid.');
}

/** Hapus lampiran setelah konfirmasi. */
async function handleDokumenDelete(row) {
    const id = String(row?.katalog_kontrak_dokumen_id ?? '').trim();
    if (!id || !canManageDokumen.value) return;
    const ok = await confirm('Hapus dokumen?', 'Berkas akan dihapus dari kontrak katalog.', 'Hapus');
    if (!ok) return;
    try {
        const res = await api( 'kontrak', 'dokumen_delete', {
            katalog_kontrak_dokumen_id: id,
        });
        toast.success(res.message || 'Dokumen dihapus.');
        await loadDetail();
    } catch (e) {
        dokumenError.value = formatUserFacingError(e);
    }
}

watch(
    () => props.payload?.katalog_kontrak_id,
    async () => {
        const ok = await ensureWorkContext();
        if (!ok) {
            pageError.value = workContextError.value || 'Konteks jabatan tidak tersedia.';
            return;
        }
        void loadDetail();
    },
    { immediate: true },
);
</script>

<template>
    <div class="module-katalog-kontrak-view">
        <header class="kkv-hero">
            <span class="kkv-hero-icon" aria-hidden="true"><i class="pi pi-file" /></span>
            <div class="kkv-hero-main">
                <h1 class="kkv-title">{{ pageTitle }}</h1>
                <p class="kkv-kode">{{ detail?.katalog_kontrak_kode || '—' }}</p>
                <Tag
                    v-if="detail"
                    :value="STATUS_LABEL[detail.katalog_kontrak_status] || detail.katalog_kontrak_status"
                    :severity="detail.katalog_kontrak_status === 'aktif' ? 'success' : 'secondary'"
                />
            </div>
            <div class="kkv-hero-actions">
                <Button
                    v-if="detail?.can_complete"
                    label="Selesaikan"
                    size="small"
                    @click="openAction('complete')"
                />
                <Button
                    v-if="detail?.can_cancel"
                    label="Batalkan"
                    severity="danger"
                    outlined
                    size="small"
                    @click="openAction('cancel')"
                />
                <Button label="Tutup" severity="secondary" outlined size="small" @click="closeTab" />
            </div>
        </header>

        <div v-if="loading" class="kkv-loading">
            <ProgressSpinner style="width: 2.5rem; height: 2.5rem" />
        </div>
        <AppPageAlert v-else-if="pageError">{{ pageError }}</AppPageAlert>

        <div v-else-if="detail" class="kkv-body">
            <section class="kkv-card">
                <h2 class="kkv-card-title">Informasi</h2>
                <dl class="kkv-dl">
                    <dt>Penyedia</dt>
                    <dd>{{ detail.vendor_nama || '—' }}</dd>
                    <dt>Sumber</dt>
                    <dd>{{ SUMBER_LABEL[detail.katalog_kontrak_sumber] || detail.katalog_kontrak_sumber }}</dd>
                    <dt>Nilai</dt>
                    <dd>{{ formatRupiah(detail.katalog_kontrak_nilai) }}</dd>
                    <dt>Mulai</dt>
                    <dd>{{ detail.katalog_kontrak_mulai ? formatDate(detail.katalog_kontrak_mulai, 'DM3Y') : '—' }}</dd>
                    <dt>Selesai</dt>
                    <dd>{{ detail.katalog_kontrak_akhir ? formatDate(detail.katalog_kontrak_akhir, 'DM3Y') : '—' }}</dd>
                    <dt>RFQ</dt>
                    <dd>{{ detail.katalog_penawaran_kode || '—' }}</dd>
                    <dt>Catatan</dt>
                    <dd class="kkv-uraian">{{ detail.katalog_kontrak_catatan || '—' }}</dd>
                </dl>
            </section>

            <section class="kkv-card">
                <h2 class="kkv-card-title">Baris kontrak</h2>
                <ul class="kkv-items">
                    <li v-for="it in detail.items || []" :key="it.katalog_kontrak_item_id">
                        <div>
                            <strong>{{ it.katalog_kontrak_item_nama }}</strong>
                            <span class="kkv-muted">
                                {{ it.katalog_kontrak_item_qty }}
                                {{ it.katalog_kontrak_item_satuan || 'unit' }}
                            </span>
                        </div>
                        <div>{{ formatRupiah(it.katalog_kontrak_item_harga) }}</div>
                    </li>
                </ul>
                <p v-if="!(detail.items || []).length" class="kkv-muted">Tidak ada baris.</p>
            </section>

            <section class="kkv-card">
                <h2 class="kkv-card-title">Dokumen</h2>
                <Message v-if="dokumenError" severity="error" :closable="false">{{ dokumenError }}</Message>
                <AppFileDropzone
                    v-if="canManageDokumen"
                    accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx"
                    :max-mb="10"
                    hint="PDF, gambar, atau Office · Maks. 10 MB"
                    :uploading="uploading"
                    @select="handleDokumenSelect"
                    @invalid="handleDokumenInvalid"
                />
                <ul v-if="dokumen.length" class="kkv-doc-list">
                    <li v-for="d in dokumen" :key="d.katalog_kontrak_dokumen_id" class="kkv-doc-item">
                        <a
                            v-if="isImageDokumen(d)"
                            class="kkv-doc-thumb"
                            :href="d.katalog_kontrak_dokumen_path"
                            target="_blank"
                            rel="noopener"
                        >
                            <img :src="d.katalog_kontrak_dokumen_path" :alt="d.katalog_kontrak_dokumen_nama" />
                        </a>
                        <span v-else class="kkv-doc-icon" aria-hidden="true"><i class="pi pi-file" /></span>
                        <div class="kkv-doc-meta">
                            <a
                                class="kkv-doc-name"
                                :href="d.katalog_kontrak_dokumen_path"
                                target="_blank"
                                rel="noopener"
                            >{{ d.katalog_kontrak_dokumen_nama }}</a>
                        </div>
                        <Button
                            v-if="canManageDokumen"
                            icon="pi pi-trash"
                            severity="danger"
                            text
                            rounded
                            size="small"
                            aria-label="Hapus dokumen"
                            @click="handleDokumenDelete(d)"
                        />
                    </li>
                </ul>
                <p v-else class="kkv-muted">Belum ada dokumen terunggah.</p>
            </section>
        </div>

        <AppModalDialog
            v-model:visible="actionVisible"
            :title="actionMode === 'complete' ? 'Selesaikan kontrak' : 'Batalkan kontrak'"
            :variant="actionMode === 'complete' ? 'success' : 'danger'"
            size="md"
            icon="pi pi-check"
        >
            <Message v-if="actionError" severity="error" :closable="false">{{ actionError }}</Message>
            <label class="kkv-label" for="kkv-catatan">Catatan</label>
            <Textarea id="kkv-catatan" v-model="actionCatatan" rows="3" class="w-full" />
            <template #footer>
                <Button label="Batal" severity="secondary" outlined size="small" @click="actionVisible = false" />
                <Button
                    :label="actionMode === 'complete' ? 'Selesaikan' : 'Batalkan'"
                    size="small"
                    :severity="actionMode === 'cancel' ? 'danger' : undefined"
                    :loading="acting"
                    @click="submitAction"
                />
            </template>
        </AppModalDialog>
    </div>
</template>
