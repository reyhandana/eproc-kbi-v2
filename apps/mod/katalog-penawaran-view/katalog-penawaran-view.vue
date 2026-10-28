<script setup>
import { computed, ref, watch } from 'vue';
import Button from 'primevue/button';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import Tag from 'primevue/tag';
import Textarea from 'primevue/textarea';
import AppModalDialog from '@/components/ui/AppModalDialog.vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useActorWorkContext } from '@/composables/useActorWorkContext';
import { useApi } from '@/composables/useApi';
import { useKatalogKontrakView } from '@/composables/useKatalogKontrakView';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import './katalog-penawaran-view.css';

const props = defineProps({
    /** Payload tab: katalog_penawaran_id, title. */
    payload: { type: Object, default: null },
});

/** ID modul. */
const MODULE_ID = 'katalog-penawaran-view';

/** Label status header. */
const HDR_LABEL = {
    draft: 'Draf',
    dibuka: 'Dibuka',
    evaluasi: 'Evaluasi',
    selesai: 'Selesai',
    batal: 'Dibatalkan',
    kedaluwarsa: 'Kedaluwarsa',
};

/** Label status vendor. */
const VENDOR_LABEL = {
    diundang: 'Diundang',
    ditawarkan: 'Ditawarkan',
    revisi: 'Revisi',
    terpilih: 'Terpilih',
    tidak_terpilih: 'Tidak terpilih',
    ditolak_vendor: 'Ditolak penyedia',
    tidak_menjawab: 'Tidak menjawab',
};

/** Dispatcher. */
const { module } = useApi();
/** Konteks jabatan (dari payload tab atau picker otomatis). */
const { withWorkContext, loadJabatanOptions, setActiveUserJabatanId, workContextError } =
    useActorWorkContext(MODULE_ID);
/** API dengan user_jabatan_id. */
function api(option, action, data = {}) {
    return module(MODULE_ID, option, action, withWorkContext(data));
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
const { formatUserFacingError, formatRupiah, formatDate } = useUtils();
const modulesStore = useModulesStore();
const { openKatalogKontrakView } = useKatalogKontrakView(MODULE_ID);

/** Loading. */
const loading = ref(false);
/** Error halaman. */
const pageError = ref('');
/** Detail RFQ. */
const detail = ref(null);
/** Dialog keputusan. */
const decideVisible = ref(false);
/** Mode keputusan. */
const decideMode = ref('terima');
/** Vendor dipilih. */
const decideVendor = ref(null);
/** Catatan keputusan. */
const decideCatatan = ref('');
/** Galat dialog. */
const decideError = ref('');
/** Sedang memproses. */
const deciding = ref(false);

/** PK dari payload. */
const penawaranId = computed(() => String(props.payload?.katalog_penawaran_id ?? '').trim());

/** Judul hero. */
const pageTitle = computed(
    () =>
        String(detail.value?.katalog_penawaran_judul ?? props.payload?.title ?? 'Detail penawaran'),
);

/** Peta harga per vendor_item. */
const vendorItemMap = computed(() => {
    const map = new Map();
    for (const vi of detail.value?.vendor_items ?? []) {
        const key = `${vi.katalog_penawaran_vendor_id}:${vi.katalog_penawaran_item_id}`;
        map.set(key, vi);
    }
    return map;
});

/** Muat detail. */
async function loadDetail() {
    const id = penawaranId.value;
    if (!id) {
        pageError.value = 'Penawaran tidak ditemukan.';
        return;
    }
    loading.value = true;
    pageError.value = '';
    try {
        const res = await api('penawaran', 'get', { katalog_penawaran_id: id });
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

/** Buka dialog keputusan. */
function openDecide(mode, vendor) {
    decideMode.value = mode;
    decideVendor.value = vendor;
    decideCatatan.value = '';
    decideError.value = '';
    decideVisible.value = true;
}

/** Kirim keputusan. */
async function submitDecide() {
    decideError.value = '';
    if (decideMode.value === 'revisi' && !String(decideCatatan.value).trim()) {
        decideError.value = 'Catatan revisi wajib diisi.';
        return;
    }
    deciding.value = true;
    try {
        const res = await api('penawaran', 'decide', {
            katalog_penawaran_id: penawaranId.value,
            katalog_penawaran_vendor_id: decideVendor.value?.katalog_penawaran_vendor_id,
            decision: decideMode.value,
            catatan: decideCatatan.value,
        });
        toast.success(res.message || 'Keputusan disimpan.');
        decideVisible.value = false;
        const kontrak = res.result?.kontrak ?? res.result?.result?.kontrak;
        if (decideMode.value === 'terima' && kontrak?.katalog_kontrak_id) {
            openKatalogKontrakView(kontrak);
        }
        await loadDetail();
    } catch (e) {
        decideError.value = formatUserFacingError(e);
    } finally {
        deciding.value = false;
    }
}

/** Batalkan RFQ. */
async function handleCancel() {
    deciding.value = true;
    pageError.value = '';
    try {
        const res = await api('penawaran', 'cancel', {
            katalog_penawaran_id: penawaranId.value,
        });
        toast.success(res.message || 'Penawaran dibatalkan.');
        await loadDetail();
    } catch (e) {
        pageError.value = formatUserFacingError(e);
    } finally {
        deciding.value = false;
    }
}

/** Harga vendor untuk baris item. */
function hargaVendor(vendorId, itemId) {
    const vi = vendorItemMap.value.get(`${vendorId}:${itemId}`);
    return vi ? Number(vi.katalog_penawaran_vendor_item_harga) : null;
}

watch(
    () => props.payload?.katalog_penawaran_id,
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
    <div class="module-katalog-penawaran-view">
        <header class="kpv-hero">
            <span class="kpv-hero-icon" aria-hidden="true"><i class="pi pi-receipt" /></span>
            <div class="kpv-hero-main">
                <h1 class="kpv-title">{{ pageTitle }}</h1>
                <p class="kpv-kode">{{ detail?.katalog_penawaran_kode || '—' }}</p>
                <Tag
                    v-if="detail"
                    :value="HDR_LABEL[detail.katalog_penawaran_status] || detail.katalog_penawaran_status"
                />
            </div>
            <div class="kpv-hero-actions">
                <Button
                    v-if="detail?.can_cancel"
                    label="Batalkan"
                    severity="danger"
                    outlined
                    size="small"
                    :loading="deciding"
                    @click="handleCancel"
                />
                <Button label="Tutup" severity="secondary" outlined size="small" @click="closeTab" />
            </div>
        </header>

        <div v-if="loading" class="kpv-loading">
            <ProgressSpinner style="width: 2.5rem; height: 2.5rem" />
        </div>
        <AppPageAlert v-else-if="pageError">{{ pageError }}</AppPageAlert>

        <div v-else-if="detail" class="kpv-body">
            <section class="kpv-card">
                <h2 class="kpv-card-title">Kebutuhan</h2>
                <ul class="kpv-items">
                    <li v-for="it in detail.items || []" :key="it.katalog_penawaran_item_id">
                        <strong>{{ it.katalog_penawaran_item_nama }}</strong>
                        <span class="kpv-muted">
                            {{ it.katalog_penawaran_item_qty }}
                            {{ it.katalog_penawaran_item_satuan || 'unit' }}
                        </span>
                    </li>
                </ul>
                <p v-if="detail.katalog_penawaran_catatan" class="kpv-note">
                    {{ detail.katalog_penawaran_catatan }}
                </p>
                <p v-if="detail.katalog_penawaran_tanggal_butuh" class="kpv-muted">
                    Dibutuhkan:
                    {{ formatDate(detail.katalog_penawaran_tanggal_butuh, 'DM3Y') }}
                </p>
            </section>

            <section class="kpv-card">
                <h2 class="kpv-card-title">Jawaban penyedia</h2>
                <div
                    v-for="v in detail.vendors || []"
                    :key="v.katalog_penawaran_vendor_id"
                    class="kpv-vendor"
                >
                    <div class="kpv-vendor-head">
                        <div>
                            <strong>{{ v.vendor_nama || 'Penyedia' }}</strong>
                            <Tag
                                class="kpv-tag"
                                :value="VENDOR_LABEL[v.katalog_penawaran_vendor_status] || v.katalog_penawaran_vendor_status"
                                :severity="
                                    v.katalog_penawaran_vendor_status === 'terpilih'
                                        ? 'success'
                                        : v.katalog_penawaran_vendor_status === 'ditawarkan'
                                          ? 'warn'
                                          : 'secondary'
                                "
                            />
                        </div>
                        <div class="kpv-vendor-total">
                            {{
                                v.katalog_penawaran_vendor_total != null
                                    ? formatRupiah(v.katalog_penawaran_vendor_total)
                                    : '—'
                            }}
                        </div>
                    </div>
                    <ul v-if="v.katalog_penawaran_vendor_status === 'ditawarkan'" class="kpv-price-lines">
                        <li v-for="it in detail.items || []" :key="it.katalog_penawaran_item_id">
                            {{ it.katalog_penawaran_item_nama }}:
                            {{
                                hargaVendor(v.katalog_penawaran_vendor_id, it.katalog_penawaran_item_id) != null
                                    ? formatRupiah(
                                          hargaVendor(v.katalog_penawaran_vendor_id, it.katalog_penawaran_item_id),
                                      )
                                    : '—'
                            }}
                        </li>
                    </ul>
                    <p v-if="v.katalog_penawaran_vendor_catatan" class="kpv-note">
                        {{ v.katalog_penawaran_vendor_catatan }}
                    </p>
                    <div v-if="detail.can_decide" class="kpv-vendor-actions">
                        <Button
                            v-if="v.katalog_penawaran_vendor_status === 'ditawarkan'"
                            label="Terima"
                            size="small"
                            @click="openDecide('terima', v)"
                        />
                        <Button
                            v-if="v.katalog_penawaran_vendor_status === 'ditawarkan'"
                            label="Minta revisi"
                            size="small"
                            severity="secondary"
                            outlined
                            @click="openDecide('revisi', v)"
                        />
                        <Button
                            v-if="
                                v.katalog_penawaran_vendor_status === 'ditawarkan' ||
                                v.katalog_penawaran_vendor_status === 'diundang'
                            "
                            label="Tolak"
                            size="small"
                            severity="danger"
                            outlined
                            @click="openDecide('tolak', v)"
                        />
                    </div>
                </div>
                <p v-if="!(detail.vendors || []).length" class="kpv-muted">Belum ada undangan penyedia.</p>
            </section>
        </div>

        <AppModalDialog
            v-model:visible="decideVisible"
            :title="
                decideMode === 'terima'
                    ? 'Terima penyedia'
                    : decideMode === 'revisi'
                      ? 'Minta revisi'
                      : 'Tolak penyedia'
            "
            :variant="decideMode === 'terima' ? 'success' : decideMode === 'tolak' ? 'danger' : 'primary'"
            size="md"
            icon="pi pi-check"
        >
            <Message v-if="decideError" severity="error" :closable="false">{{ decideError }}</Message>
            <p class="kpv-dialog-hint">
                {{ decideVendor?.vendor_nama || 'Penyedia' }}
                —
                {{
                    decideMode === 'terima'
                        ? 'Kontrak katalog akan dibuat dari penawaran ini.'
                        : decideMode === 'revisi'
                          ? 'Penyedia dapat mengirim ulang harga.'
                          : 'Penawaran penyedia ini akan ditolak.'
                }}
            </p>
            <label class="kpv-label" for="kpv-catatan">Catatan</label>
            <Textarea id="kpv-catatan" v-model="decideCatatan" rows="3" class="w-full" />
            <template #footer>
                <Button label="Batal" severity="secondary" outlined size="small" @click="decideVisible = false" />
                <Button
                    :label="decideMode === 'terima' ? 'Terima' : decideMode === 'revisi' ? 'Kirim revisi' : 'Tolak'"
                    size="small"
                    :severity="decideMode === 'tolak' ? 'danger' : undefined"
                    :loading="deciding"
                    @click="submitDecide"
                />
            </template>
        </AppModalDialog>
    </div>
</template>
