<script setup>
import { computed, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import InputGroup from 'primevue/inputgroup';
import InputGroupAddon from 'primevue/inputgroupaddon';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import Tag from 'primevue/tag';
import Textarea from 'primevue/textarea';
import AppFileDropzone from '@/components/ui/AppFileDropzone.vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import './vendor-katalog-edit.css';

const props = defineProps({
    /** Payload tab: mode create/edit, katalog_item_id. */
    payload: { type: Object, default: null },
});

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'vendor-katalog-edit';

/** Label status item. */
const STATUS_LABEL = {
    draft: 'Draf',
    pending_review: 'Menunggu Review',
    published: 'Dipublikasikan',
    rejected: 'Ditolak',
    archived: 'Diarsipkan',
};

/** Label jenis lampiran. */
const JENIS_LABEL = {
    gambar: 'Gambar',
    brosur: 'Brosur',
    lain: 'Lainnya',
};

/** Dispatcher, toast, penutup tab. */
const { module, moduleWithFiles } = useApi();
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError } = useUtils();
const modulesStore = useModulesStore();

/** Sedang memuat form. */
const loading = ref(false);
/** Sedang menyimpan. */
const saving = ref(false);
/** Sedang mengunggah lampiran. */
const uploading = ref(false);
/** Gagal muat halaman. */
const pageError = ref('');
/** Gagal validasi atau simpan. */
const formError = ref('');
/** Daftar lampiran dari item_get. */
const dokumen = ref([]);
/** Isi form item katalog. */
const form = reactive({
    katalog_item_id: '',
    katalog_item_kode: '',
    katalog_item_nama: '',
    katalog_item_satuan: '',
    katalog_item_harga: null,
    katalog_item_min_order: 1,
    katalog_item_lead_time_hari: null,
    katalog_item_kategori: '',
    katalog_item_uraian: '',
    katalog_item_status: 'draft',
});

/** Mode ubah bila ada id atau payload edit. */
const isEdit = computed(() => {
    const mode = String(props.payload?.mode ?? '').trim();
    if (mode === 'edit') return true;
    if (mode === 'create') return false;
    return Boolean(String(props.payload?.katalog_item_id ?? form.katalog_item_id ?? '').trim());
});

/** Judul header form. */
const pageTitle = computed(() => (isEdit.value ? 'Ubah item katalog' : 'Tambah item katalog'));

/** Boleh unggah/hapus dokumen (draf atau ditolak + sudah punya PK). */
const canManageDokumen = computed(() => {
    const st = String(form.katalog_item_status ?? '');
    return Boolean(form.katalog_item_id) && (st === 'draft' || st === 'rejected');
});

/** Severity tag status. */
function statusSeverity(status) {
    const s = String(status ?? '');
    if (s === 'published') return 'success';
    if (s === 'pending_review') return 'warn';
    if (s === 'rejected') return 'danger';
    return 'secondary';
}

/** Apakah path dokumen adalah gambar. */
function isImageDokumen(row) {
    const mime = String(row?.katalog_item_dokumen_mime ?? '');
    const jenis = String(row?.katalog_item_dokumen_jenis ?? '');
    return jenis === 'gambar' || mime.startsWith('image/');
}

/** Isi form dari respons item_get. */
function applyItem(row) {
    if (!row || typeof row !== 'object') return;
    form.katalog_item_id = String(row.katalog_item_id ?? '');
    form.katalog_item_kode = String(row.katalog_item_kode ?? '');
    form.katalog_item_nama = String(row.katalog_item_nama ?? '');
    form.katalog_item_satuan = String(row.katalog_item_satuan ?? '');
    form.katalog_item_harga = row.katalog_item_harga != null ? Number(row.katalog_item_harga) : null;
    form.katalog_item_min_order = row.katalog_item_min_order != null ? Number(row.katalog_item_min_order) : 1;
    form.katalog_item_lead_time_hari =
        row.katalog_item_lead_time_hari != null && row.katalog_item_lead_time_hari !== ''
            ? Number(row.katalog_item_lead_time_hari)
            : null;
    form.katalog_item_kategori = String(row.katalog_item_kategori ?? '');
    form.katalog_item_uraian = String(row.katalog_item_uraian ?? '');
    form.katalog_item_status = String(row.katalog_item_status ?? 'draft');
    dokumen.value = Array.isArray(row.dokumen) ? row.dokumen : [];
}

/** Muat detail item untuk mode ubah. */
async function loadItem(id) {
    const res = await module(MODULE_ID, 'item', 'get', { katalog_item_id: id });
    const row = res.result?.result ?? res.result;
    applyItem(row);
}

/** Reset form kosong untuk tambah. */
function resetForm() {
    form.katalog_item_id = '';
    form.katalog_item_kode = '';
    form.katalog_item_nama = '';
    form.katalog_item_satuan = '';
    form.katalog_item_harga = null;
    form.katalog_item_min_order = 1;
    form.katalog_item_lead_time_hari = null;
    form.katalog_item_kategori = '';
    form.katalog_item_uraian = '';
    form.katalog_item_status = 'draft';
    dokumen.value = [];
}

/** Muat awal sesuai payload tab. */
async function boot() {
    loading.value = true;
    pageError.value = '';
    formError.value = '';
    try {
        const id = String(props.payload?.katalog_item_id ?? '').trim();
        if (id) {
            await loadItem(id);
        } else {
            resetForm();
        }
    } catch (e) {
        pageError.value = formatUserFacingError(e);
    } finally {
        loading.value = false;
    }
}

/** Validasi minimal sebelum simpan draf. */
function validateDraft() {
    if (!String(form.katalog_item_nama ?? '').trim()) return 'Nama item wajib diisi.';
    if (!String(form.katalog_item_satuan ?? '').trim()) return 'Satuan wajib diisi.';
    if (form.katalog_item_harga == null || Number(form.katalog_item_harga) < 0) {
        return 'Harga harus diisi dengan angka nol atau lebih.';
    }
    return '';
}

/** Body API insert/update. */
function buildPayload() {
    return {
        katalog_item_id: form.katalog_item_id || undefined,
        katalog_item_kode: String(form.katalog_item_kode ?? '').trim() || undefined,
        katalog_item_nama: String(form.katalog_item_nama ?? '').trim(),
        katalog_item_satuan: String(form.katalog_item_satuan ?? '').trim(),
        katalog_item_harga: form.katalog_item_harga,
        katalog_item_min_order: form.katalog_item_min_order ?? 1,
        katalog_item_lead_time_hari: form.katalog_item_lead_time_hari,
        katalog_item_kategori: String(form.katalog_item_kategori ?? '').trim() || null,
        katalog_item_uraian: String(form.katalog_item_uraian ?? '').trim() || null,
    };
}

/** Beri tahu daftar agar dimuat ulang. */
function notifySaved(id) {
    window.dispatchEvent(
        new CustomEvent('fw:katalog-item-saved', {
            detail: { katalog_item_id: id, open_detail: false },
        }),
    );
}

/** Tutup tab form aktif. */
function closeForm() {
    const tabId = modulesStore.activeTab;
    if (tabId) modulesStore.closeTab(tabId);
}

/** Simpan draf (insert atau update). */
async function handleSaveDraft() {
    formError.value = '';
    const msg = validateDraft();
    if (msg) {
        formError.value = msg;
        return;
    }
    saving.value = true;
    try {
        const body = buildPayload();
        const action = form.katalog_item_id ? 'update' : 'insert';
        const res = await module(MODULE_ID, 'item', action, body);
        const row = res.result?.result ?? res.result;
        const id = String(row?.katalog_item_id ?? form.katalog_item_id ?? '').trim();
        if (id) {
            form.katalog_item_id = id;
            if (row?.dokumen) {
                applyItem(row);
            } else {
                applyItem({ ...row, katalog_item_id: id, dokumen: dokumen.value });
            }
        }
        toast.success(res.message || 'Item katalog disimpan.');
        notifySaved(id);
    } catch (e) {
        formError.value = formatUserFacingError(e);
    } finally {
        saving.value = false;
    }
}

/** Unggah lampiran item (setelah PK ada). */
async function handleDokumenSelect(file) {
    if (!canManageDokumen.value) {
        toast.info('Simpan draf item terlebih dahulu sebelum mengunggah lampiran.');
        return;
    }
    uploading.value = true;
    formError.value = '';
    try {
        const res = await moduleWithFiles(
            MODULE_ID,
            'item',
            'dokumen_upload',
            { katalog_item_id: form.katalog_item_id },
            { file },
        );
        toast.success(res.message || 'Dokumen diunggah.');
        await loadItem(form.katalog_item_id);
        notifySaved(form.katalog_item_id);
    } catch (e) {
        formError.value = formatUserFacingError(e);
    } finally {
        uploading.value = false;
    }
}

/** Pesan validasi dropzone lokal. */
function handleDokumenInvalid(msg) {
    formError.value = String(msg || 'Berkas tidak valid.');
}

/** Hapus lampiran setelah konfirmasi. */
async function handleDokumenDelete(row) {
    const id = String(row?.katalog_item_dokumen_id ?? '').trim();
    if (!id || !canManageDokumen.value) return;
    const ok = await confirm('Hapus dokumen?', 'Berkas akan dihapus dari item katalog.', 'Hapus');
    if (!ok) return;
    try {
        const res = await module(MODULE_ID, 'item', 'dokumen_delete', { katalog_item_dokumen_id: id });
        toast.success(res.message || 'Dokumen dihapus.');
        await loadItem(form.katalog_item_id);
        notifySaved(form.katalog_item_id);
    } catch (e) {
        formError.value = formatUserFacingError(e);
    }
}

watch(
    () => [props.payload?.katalog_item_id, props.payload?.mode],
    () => {
        void boot();
    },
    { immediate: true },
);
</script>

<template>
    <div class="module-vendor-katalog-edit">
        <header class="vke-head">
            <span class="vke-head-icon" aria-hidden="true"><i class="pi pi-box" /></span>
            <div>
                <h1 class="vke-title">{{ pageTitle }}</h1>
                <p class="vke-subtitle">
                    {{ form.katalog_item_kode || 'Isi data produk/jasa untuk marketplace penyedia' }}
                </p>
            </div>
            <div class="vke-head-status">
                <Tag
                    :value="STATUS_LABEL[form.katalog_item_status] || form.katalog_item_status"
                    :severity="statusSeverity(form.katalog_item_status)"
                />
            </div>
        </header>

        <div v-if="loading" class="vke-loading">
            <ProgressSpinner style="width: 2.5rem; height: 2.5rem" />
        </div>
        <AppPageAlert v-else-if="pageError">{{ pageError }}</AppPageAlert>

        <div v-else class="vke-body">
            <Message v-if="formError" severity="error" :closable="false">{{ formError }}</Message>
            <section class="vke-card">
                <h2 class="vke-card-title"><i class="pi pi-info-circle" aria-hidden="true" /> Informasi item</h2>
                <div class="vke-fields">
                    <div class="vke-span-2">
                        <label class="vke-label" for="vke-nama">Nama <span class="vke-req">*</span></label>
                        <InputText id="vke-nama" v-model="form.katalog_item_nama" size="small" class="w-full" maxlength="255" />
                    </div>
                    <div>
                        <label class="vke-label" for="vke-kode">Kode</label>
                        <InputText
                            id="vke-kode"
                            v-model="form.katalog_item_kode"
                            size="small"
                            class="w-full"
                            placeholder="Kosongkan untuk otomatis"
                            maxlength="64"
                        />
                    </div>
                    <div>
                        <label class="vke-label" for="vke-kategori">Kategori</label>
                        <InputText id="vke-kategori" v-model="form.katalog_item_kategori" size="small" class="w-full" maxlength="120" />
                    </div>
                    <div>
                        <label class="vke-label" for="vke-satuan">Satuan <span class="vke-req">*</span></label>
                        <InputText id="vke-satuan" v-model="form.katalog_item_satuan" size="small" class="w-full" maxlength="32" />
                    </div>
                    <div>
                        <label class="vke-label" for="vke-harga">Harga <span class="vke-req">*</span></label>
                        <InputGroup>
                            <InputGroupAddon>Rp</InputGroupAddon>
                            <InputNumber
                                id="vke-harga"
                                v-model="form.katalog_item_harga"
                                locale="id-ID"
                                :min-fraction-digits="0"
                                :max-fraction-digits="0"
                                size="small"
                                class="w-full"
                            />
                        </InputGroup>
                    </div>
                    <div>
                        <label class="vke-label" for="vke-min">Min. pesanan</label>
                        <InputNumber id="vke-min" v-model="form.katalog_item_min_order" :min="1" size="small" class="w-full" />
                    </div>
                    <div>
                        <label class="vke-label" for="vke-lead">Lead time (hari)</label>
                        <InputNumber id="vke-lead" v-model="form.katalog_item_lead_time_hari" :min="0" size="small" class="w-full" />
                    </div>
                    <div class="vke-span-2">
                        <label class="vke-label" for="vke-uraian">Uraian</label>
                        <Textarea id="vke-uraian" v-model="form.katalog_item_uraian" rows="4" class="w-full" maxlength="2000" />
                    </div>
                </div>
            </section>

            <section class="vke-card">
                <h2 class="vke-card-title"><i class="pi pi-images" aria-hidden="true" /> Dokumen &amp; gambar</h2>
                <p v-if="!form.katalog_item_id" class="vke-doc-hint">
                    Simpan draf terlebih dahulu untuk mengunggah gambar atau brosur.
                </p>
                <template v-else>
                    <AppFileDropzone
                        accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx"
                        :max-mb="10"
                        hint="PDF, gambar, atau Office · Maks. 10 MB"
                        :uploading="uploading"
                        :disabled="!canManageDokumen"
                        @select="handleDokumenSelect"
                        @invalid="handleDokumenInvalid"
                    />
                    <ul v-if="dokumen.length" class="vke-doc-list">
                        <li v-for="row in dokumen" :key="row.katalog_item_dokumen_id" class="vke-doc-item">
                            <a
                                v-if="isImageDokumen(row)"
                                class="vke-doc-thumb"
                                :href="row.katalog_item_dokumen_path"
                                target="_blank"
                                rel="noopener"
                            >
                                <img :src="row.katalog_item_dokumen_path" :alt="row.katalog_item_dokumen_nama" />
                            </a>
                            <span v-else class="vke-doc-icon" aria-hidden="true"><i class="pi pi-file" /></span>
                            <div class="vke-doc-meta">
                                <a
                                    class="vke-doc-name"
                                    :href="row.katalog_item_dokumen_path"
                                    target="_blank"
                                    rel="noopener"
                                >{{ row.katalog_item_dokumen_nama }}</a>
                                <span class="vke-doc-jenis">
                                    {{ JENIS_LABEL[row.katalog_item_dokumen_jenis] || row.katalog_item_dokumen_jenis }}
                                </span>
                            </div>
                            <Button
                                v-if="canManageDokumen"
                                icon="pi pi-trash"
                                severity="danger"
                                text
                                rounded
                                size="small"
                                aria-label="Hapus dokumen"
                                @click="handleDokumenDelete(row)"
                            />
                        </li>
                    </ul>
                    <p v-else class="vke-doc-hint">Belum ada lampiran.</p>
                </template>
            </section>
        </div>

        <footer v-if="!loading && !pageError" class="vke-footer">
            <Button label="Batal" severity="secondary" outlined size="small" @click="closeForm" />
            <Button label="Simpan Draft" icon="pi pi-save" size="small" :loading="saving" @click="handleSaveDraft" />
        </footer>
    </div>
</template>
