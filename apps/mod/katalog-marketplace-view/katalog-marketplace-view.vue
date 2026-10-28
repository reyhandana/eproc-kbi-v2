<script setup>
import { computed, ref, watch } from 'vue';
import Button from 'primevue/button';
import InputNumber from 'primevue/inputnumber';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import Tag from 'primevue/tag';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useActorInstansiContext } from '@/composables/useActorInstansiContext';
import { useApi } from '@/composables/useApi';
import { useKatalogKontrakView } from '@/composables/useKatalogKontrakView';
import { useKatalogPenawaranView } from '@/composables/useKatalogPenawaranView';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import './katalog-marketplace-view.css';

const props = defineProps({
    /** Payload tab: katalog_item_id, title. */
    payload: { type: Object, default: null },
});

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'katalog-marketplace-view';

/** Dispatcher + toast. */
const { module } = useApi();
/** Konteks instansi actor (`user_instansi`), tanpa jabatan. */
const {
    activeInstansiId,
    withWorkContext,
    loadInstansiOptions,
    setActiveInstansiId,
    workContextError,
} = useActorInstansiContext(MODULE_ID);
/** API dengan `instansi_id`. */
function api(option, action, data = {}) {
    return module(MODULE_ID, option, action, withWorkContext(data));
}
/** Siapkan instansi dari picklist, lalu kunci dari payload tab bila ada. */
async function ensureWorkContext() {
    const ok = await loadInstansiOptions();
    if (!ok) return false;
    const fromPayload = String(props.payload?.instansi_id ?? '').trim();
    if (fromPayload) {
        setActiveInstansiId(fromPayload);
    }
    return true;
}
const toast = useToast();
const { formatUserFacingError, formatRupiah } = useUtils();
const modulesStore = useModulesStore();
const { openKatalogPenawaranView } = useKatalogPenawaranView(MODULE_ID);
const { openKatalogKontrakView } = useKatalogKontrakView(MODULE_ID);

/** Sedang memuat detail. */
const loading = ref(false);
/** Sedang memproses beli langsung. */
const buying = ref(false);
/** Sedang membuat RFQ. */
const requesting = ref(false);
/** Error muat halaman. */
const pageError = ref('');
/** Galat aksi beli / RFQ. */
const actionError = ref('');
/** Detail item published. */
const detail = ref(null);
/** Jumlah beli. */
const qty = ref(1);

/** ID item dari payload. */
const itemId = computed(() => String(props.payload?.katalog_item_id ?? '').trim());

/** Judul produk. */
const productTitle = computed(
    () => String(detail.value?.katalog_item_nama ?? props.payload?.title ?? 'Detail produk'),
);

/** Minimal pesanan dari item. */
const minOrder = computed(() => Number(detail.value?.katalog_item_min_order ?? 1) || 1);

/** Lampiran dari item_get. */
const dokumen = computed(() => (Array.isArray(detail.value?.dokumen) ? detail.value.dokumen : []));

/** Gambar produk untuk galeri. */
const gambarList = computed(() =>
    dokumen.value.filter((row) => {
        const mime = String(row?.katalog_item_dokumen_mime ?? '');
        const jenis = String(row?.katalog_item_dokumen_jenis ?? '');
        return jenis === 'gambar' || mime.startsWith('image/');
    }),
);

/** Lampiran non-gambar. */
const fileList = computed(() =>
    dokumen.value.filter((row) => {
        const mime = String(row?.katalog_item_dokumen_mime ?? '');
        const jenis = String(row?.katalog_item_dokumen_jenis ?? '');
        return !(jenis === 'gambar' || mime.startsWith('image/'));
    }),
);

/** Muat detail produk. */
async function loadDetail() {
    const id = itemId.value;
    if (!id) {
        pageError.value = 'Produk tidak ditemukan.';
        return;
    }
    loading.value = true;
    pageError.value = '';
    try {
        const res = await api('item', 'get', { katalog_item_id: id });
        const row = res.result?.result ?? res.result;
        detail.value = row;
        const mo = Number(row?.katalog_item_min_order ?? 1) || 1;
        qty.value = Math.max(mo, 1);
    } catch (e) {
        pageError.value = formatUserFacingError(e);
        detail.value = null;
    } finally {
        loading.value = false;
    }
}

/** Tutup tab detail. */
function closeTab() {
    const tabId = modulesStore.activeTab;
    if (tabId) modulesStore.closeTab(tabId);
}

/** Beli langsung → kontrak katalog. */
async function handleBeliLangsung() {
    actionError.value = '';
    const q = Number(qty.value);
    if (!Number.isFinite(q) || q < minOrder.value) {
        actionError.value = `Jumlah minimal pesanan adalah ${minOrder.value}.`;
        return;
    }
    buying.value = true;
    try {
        const res = await api('kontrak', 'beli_langsung', {
            katalog_item_id: itemId.value,
            qty: q,
        });
        toast.success(res.message || 'Pembelian langsung berhasil.');
        const created = res.result?.result ?? res.result;
        if (created?.katalog_kontrak_id) {
            openKatalogKontrakView({
                ...created,
                instansi_id: activeInstansiId.value || undefined,
            });
        }
    } catch (e) {
        actionError.value = formatUserFacingError(e);
    } finally {
        buying.value = false;
    }
}

/** Minta penawaran → buat RFQ ke vendor produk. */
async function handleMintaPenawaran() {
    actionError.value = '';
    const q = Number(qty.value);
    if (!Number.isFinite(q) || q < minOrder.value) {
        actionError.value = `Jumlah minimal pesanan adalah ${minOrder.value}.`;
        return;
    }
    requesting.value = true;
    try {
        const nama = String(detail.value?.katalog_item_nama ?? 'produk katalog');
        const res = await api('penawaran', 'create', {
            katalog_item_id: itemId.value,
            qty: q,
            katalog_penawaran_judul: `Penawaran — ${nama}`,
            vendor_ids: detail.value?.vendor_id ? [detail.value.vendor_id] : undefined,
        });
        toast.success(res.message || 'Permintaan penawaran dibuat.');
        const created = res.result?.result ?? res.result;
        if (created?.katalog_penawaran_id) {
            openKatalogPenawaranView({
                ...created,
                instansi_id: activeInstansiId.value || undefined,
            });
        }
    } catch (e) {
        actionError.value = formatUserFacingError(e);
    } finally {
        requesting.value = false;
    }
}

watch(
    () => props.payload?.katalog_item_id,
    async () => {
        const ok = await ensureWorkContext();
        if (!ok) {
            pageError.value = workContextError.value || 'Instansi belum terpasang pada akun Anda.';
            return;
        }
        void loadDetail();
    },
    { immediate: true },
);

watch(minOrder, (m) => {
    if (qty.value < m) qty.value = m;
});
</script>

<template>
    <div class="module-katalog-marketplace-view">
        <header class="kmv-hero">
            <span class="kmv-hero-icon" aria-hidden="true"><i class="pi pi-shopping-bag" /></span>
            <div class="kmv-hero-main">
                <h1 class="kmv-title">{{ productTitle }}</h1>
                <p class="kmv-vendor">{{ detail?.vendor_nama || 'Penyedia' }}</p>
                <Tag value="Dipublikasikan" severity="success" />
            </div>
            <Button label="Tutup" severity="secondary" outlined size="small" @click="closeTab" />
        </header>

        <div v-if="loading" class="kmv-loading">
            <ProgressSpinner style="width: 2.5rem; height: 2.5rem" />
        </div>
        <AppPageAlert v-else-if="pageError">{{ pageError }}</AppPageAlert>

        <div v-else-if="detail" class="kmv-body">
            <section v-if="gambarList.length" class="kmv-card">
                <h2 class="kmv-card-title">Galeri</h2>
                <div class="kmv-gallery">
                    <a
                        v-for="row in gambarList"
                        :key="row.katalog_item_dokumen_id"
                        class="kmv-gallery-item"
                        :href="row.katalog_item_dokumen_path"
                        target="_blank"
                        rel="noopener"
                    >
                        <img :src="row.katalog_item_dokumen_path" :alt="row.katalog_item_dokumen_nama" />
                    </a>
                </div>
            </section>

            <section class="kmv-card">
                <h2 class="kmv-card-title">Informasi produk</h2>
                <dl class="kmv-dl">
                    <dt>Kode</dt>
                    <dd>{{ detail.katalog_item_kode || '—' }}</dd>
                    <dt>Kategori</dt>
                    <dd>{{ detail.katalog_item_kategori || '—' }}</dd>
                    <dt>Harga</dt>
                    <dd>{{ formatRupiah(detail.katalog_item_harga) }} / {{ detail.katalog_item_satuan || 'unit' }}</dd>
                    <dt>Min. pesanan</dt>
                    <dd>{{ minOrder }}</dd>
                    <dt>Lead time</dt>
                    <dd>
                        {{
                            detail.katalog_item_lead_time_hari != null
                                ? `${detail.katalog_item_lead_time_hari} hari`
                                : '—'
                        }}
                    </dd>
                    <dt>Uraian</dt>
                    <dd class="kmv-uraian">{{ detail.katalog_item_uraian || '—' }}</dd>
                </dl>
                <ul v-if="fileList.length" class="kmv-files">
                    <li v-for="row in fileList" :key="row.katalog_item_dokumen_id">
                        <a :href="row.katalog_item_dokumen_path" target="_blank" rel="noopener">
                            <i class="pi pi-file" aria-hidden="true" />
                            {{ row.katalog_item_dokumen_nama }}
                        </a>
                    </li>
                </ul>
            </section>

            <section class="kmv-card kmv-buy">
                <h2 class="kmv-card-title">Pesan</h2>
                <Message v-if="actionError" severity="error" :closable="false">{{ actionError }}</Message>
                <label class="kmv-label" for="kmv-qty">Jumlah</label>
                <InputNumber
                    id="kmv-qty"
                    v-model="qty"
                    :min="minOrder"
                    size="small"
                    class="kmv-qty"
                />
                <p class="kmv-hint">Minimal {{ minOrder }} {{ detail.katalog_item_satuan || 'unit' }}</p>
                <div class="kmv-buy-actions">
                    <Button
                        label="Beli Langsung"
                        icon="pi pi-shopping-cart"
                        size="small"
                        :loading="buying"
                        :disabled="requesting"
                        @click="handleBeliLangsung"
                    />
                    <Button
                        label="Minta Penawaran"
                        icon="pi pi-send"
                        size="small"
                        severity="secondary"
                        outlined
                        :loading="requesting"
                        :disabled="buying"
                        @click="handleMintaPenawaran"
                    />
                </div>
                <p class="kmv-note">
                    Minta penawaran mengundang penyedia produk ini. Undangan multi-vendor tambahan dapat
                    dikelola dari modul Penawaran.
                </p>
            </section>
        </div>
    </div>
</template>
