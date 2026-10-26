<script setup>
import { computed, ref, watch } from 'vue';
import Button from 'primevue/button';
import InputNumber from 'primevue/inputnumber';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import Tag from 'primevue/tag';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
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
const toast = useToast();
const { formatUserFacingError, formatRupiah } = useUtils();
const modulesStore = useModulesStore();

/** Sedang memuat detail. */
const loading = ref(false);
/** Sedang memproses beli langsung. */
const buying = ref(false);
/** Error muat halaman. */
const pageError = ref('');
/** Galat aksi beli. */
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
        const res = await module(MODULE_ID, 'item', 'get', { katalog_item_id: id });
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
        const res = await module(MODULE_ID, 'kontrak', 'beli_langsung', {
            katalog_item_id: itemId.value,
            qty: q,
        });
        toast.success(res.message || 'Pembelian langsung berhasil.');
    } catch (e) {
        actionError.value = formatUserFacingError(e);
    } finally {
        buying.value = false;
    }
}

watch(
    () => props.payload?.katalog_item_id,
    () => {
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
                        @click="handleBeliLangsung"
                    />
                    <Button label="Minta Penawaran" size="small" severity="secondary" outlined disabled />
                </div>
                <p class="kmv-note">Fitur minta penawaran multi-vendor menyusul.</p>
            </section>
        </div>
    </div>
</template>
