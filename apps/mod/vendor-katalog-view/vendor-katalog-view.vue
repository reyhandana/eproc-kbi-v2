<script setup>
import { computed, ref, watch } from 'vue';
import Button from 'primevue/button';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import Tag from 'primevue/tag';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useVendorKatalogEdit } from '@/composables/useVendorKatalogEdit';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import './vendor-katalog-view.css';

const props = defineProps({
    /** Payload tab: katalog_item_id, title. */
    payload: { type: Object, default: null },
});

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'vendor-katalog-view';

/** Label status item. */
const STATUS_LABEL = {
    draft: 'Draf',
    pending_review: 'Menunggu Review',
    published: 'Dipublikasikan',
    rejected: 'Ditolak',
    archived: 'Diarsipkan',
};

/** Dispatcher, toast, konfirmasi. */
const { module } = useApi();
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError, formatRupiah, formatDate } = useUtils();
const modulesStore = useModulesStore();
const { openVendorKatalogEdit } = useVendorKatalogEdit(MODULE_ID);

/** Sedang memuat detail. */
const loading = ref(false);
/** Sedang menjalankan aksi status. */
const acting = ref(false);
/** Error muat halaman. */
const pageError = ref('');
/** Detail item + riwayat. */
const detail = ref(null);

/** ID item dari payload tab. */
const itemId = computed(() => String(props.payload?.katalog_item_id ?? '').trim());

/** Judul hero. */
const heroTitle = computed(
    () => String(detail.value?.katalog_item_nama ?? props.payload?.title ?? 'Detail item katalog'),
);

/** Status saat ini. */
const status = computed(() => String(detail.value?.katalog_item_status ?? ''));

/** Riwayat status dari API. */
const riwayat = computed(() => (Array.isArray(detail.value?.riwayat) ? detail.value.riwayat : []));

/** Lampiran item dari API. */
const dokumen = computed(() => (Array.isArray(detail.value?.dokumen) ? detail.value.dokumen : []));

/** Boleh ajukan review. */
const canSubmit = computed(() => status.value === 'draft' || status.value === 'rejected');

/** Boleh ubah isian. */
const canEdit = computed(() => canSubmit.value);

/** Boleh arsipkan (draft/rejected/published). */
const canArchive = computed(() => {
    const s = status.value;
    return s === 'published' || s === 'draft' || s === 'rejected';
});

/** Severity tag status. */
function statusSeverity(st) {
    const s = String(st ?? '');
    if (s === 'published') return 'success';
    if (s === 'pending_review') return 'warn';
    if (s === 'rejected') return 'danger';
    return 'secondary';
}

/** Label transisi riwayat. */
function riwayatLabel(dari, ke) {
    const a = STATUS_LABEL[dari] || dari || '—';
    const b = STATUS_LABEL[ke] || ke || '—';
    return `${a} → ${b}`;
}

/** Apakah lampiran berupa gambar (preview inline). */
function isImageDokumen(row) {
    const mime = String(row?.katalog_item_dokumen_mime ?? '');
    const jenis = String(row?.katalog_item_dokumen_jenis ?? '');
    return jenis === 'gambar' || mime.startsWith('image/');
}

/** Muat detail item. */
async function loadDetail() {
    const id = itemId.value;
    if (!id) {
        pageError.value = 'Item katalog tidak ditemukan.';
        return;
    }
    loading.value = true;
    pageError.value = '';
    try {
        const res = await module(MODULE_ID, 'item', 'get', { katalog_item_id: id });
        detail.value = res.result?.result ?? res.result;
    } catch (e) {
        pageError.value = formatUserFacingError(e);
        detail.value = null;
    } finally {
        loading.value = false;
    }
}

/** Beri tahu daftar refresh. */
function notifySaved() {
    window.dispatchEvent(
        new CustomEvent('fw:katalog-item-saved', {
            detail: { katalog_item_id: itemId.value, open_detail: false },
        }),
    );
}

/** Tutup tab detail. */
function closeTab() {
    const tabId = modulesStore.activeTab;
    if (tabId) modulesStore.closeTab(tabId);
}

/** Ajukan ke review. */
async function handleSubmit() {
    acting.value = true;
    try {
        const res = await module(MODULE_ID, 'item', 'submit', { katalog_item_id: itemId.value });
        toast.success(res.message || 'Item diajukan untuk review.');
        notifySaved();
        await loadDetail();
    } catch (e) {
        toast.error(formatUserFacingError(e));
    } finally {
        acting.value = false;
    }
}

/** Arsipkan item setelah konfirmasi. */
async function handleArchive() {
    const ok = await confirm(
        'Arsipkan item?',
        'Item tidak akan tampil di marketplace setelah diarsipkan.',
        'Arsipkan',
    );
    if (!ok) return;
    acting.value = true;
    try {
        const res = await module(MODULE_ID, 'item', 'archive', { katalog_item_id: itemId.value });
        toast.success(res.message || 'Item diarsipkan.');
        notifySaved();
        await loadDetail();
    } catch (e) {
        toast.error(formatUserFacingError(e));
    } finally {
        acting.value = false;
    }
}

/** Buka form ubah. */
function handleEdit() {
    if (!detail.value) return;
    openVendorKatalogEdit(detail.value);
}

watch(
    () => props.payload?.katalog_item_id,
    () => {
        void loadDetail();
    },
    { immediate: true },
);
</script>

<template>
    <div class="module-vendor-katalog-view">
        <header class="vkv-hero">
            <span class="vkv-hero-icon" aria-hidden="true"><i class="pi pi-box" /></span>
            <div class="vkv-hero-main">
                <h1 class="vkv-title">{{ heroTitle }}</h1>
                <p class="vkv-kode">{{ detail?.katalog_item_kode || '—' }}</p>
                <Tag
                    v-if="status"
                    :value="STATUS_LABEL[status] || status"
                    :severity="statusSeverity(status)"
                />
            </div>
            <div class="vkv-hero-actions">
                <Button label="Kembali" severity="secondary" outlined size="small" @click="closeTab" />
                <Button v-if="canEdit" label="Ubah" icon="pi pi-pencil" outlined size="small" @click="handleEdit" />
                <Button
                    v-if="canSubmit"
                    label="Ajukan Review"
                    icon="pi pi-send"
                    size="small"
                    :loading="acting"
                    @click="handleSubmit"
                />
                <Button
                    v-if="canArchive && status !== 'archived'"
                    label="Arsipkan"
                    icon="pi pi-inbox"
                    severity="secondary"
                    size="small"
                    :loading="acting"
                    @click="handleArchive"
                />
            </div>
        </header>

        <div v-if="loading" class="vkv-loading">
            <ProgressSpinner style="width: 2.5rem; height: 2.5rem" />
        </div>
        <AppPageAlert v-else-if="pageError">{{ pageError }}</AppPageAlert>

        <div v-else-if="detail" class="vkv-body">
            <Message
                v-if="status === 'rejected' && detail.katalog_item_review_catatan"
                severity="warn"
                :closable="false"
            >
                Catatan review: {{ detail.katalog_item_review_catatan }}
            </Message>

            <section class="vkv-card">
                <h2 class="vkv-card-title">Informasi item</h2>
                <dl class="vkv-dl">
                    <dt>Kategori</dt>
                    <dd>{{ detail.katalog_item_kategori || '—' }}</dd>
                    <dt>Satuan</dt>
                    <dd>{{ detail.katalog_item_satuan || '—' }}</dd>
                    <dt>Harga</dt>
                    <dd>{{ formatRupiah(detail.katalog_item_harga) }}</dd>
                    <dt>Min. pesanan</dt>
                    <dd>{{ detail.katalog_item_min_order ?? '—' }}</dd>
                    <dt>Lead time</dt>
                    <dd>
                        {{
                            detail.katalog_item_lead_time_hari != null
                                ? `${detail.katalog_item_lead_time_hari} hari`
                                : '—'
                        }}
                    </dd>
                    <dt>Uraian</dt>
                    <dd class="vkv-uraian">{{ detail.katalog_item_uraian || '—' }}</dd>
                </dl>
            </section>

            <section class="vkv-card">
                <h2 class="vkv-card-title">Dokumen &amp; gambar</h2>
                <ul v-if="dokumen.length" class="vkv-doc-list">
                    <li v-for="row in dokumen" :key="row.katalog_item_dokumen_id" class="vkv-doc-item">
                        <a
                            v-if="isImageDokumen(row)"
                            class="vkv-doc-thumb"
                            :href="row.katalog_item_dokumen_path"
                            target="_blank"
                            rel="noopener"
                        >
                            <img :src="row.katalog_item_dokumen_path" :alt="row.katalog_item_dokumen_nama" />
                        </a>
                        <span v-else class="vkv-doc-icon" aria-hidden="true"><i class="pi pi-file" /></span>
                        <div class="vkv-doc-meta">
                            <a
                                class="vkv-doc-name"
                                :href="row.katalog_item_dokumen_path"
                                target="_blank"
                                rel="noopener"
                            >{{ row.katalog_item_dokumen_nama }}</a>
                            <span class="vkv-doc-jenis">{{ row.katalog_item_dokumen_jenis || 'lain' }}</span>
                        </div>
                    </li>
                </ul>
                <p v-else class="vkv-empty">Belum ada dokumen.</p>
            </section>

            <section class="vkv-card">
                <h2 class="vkv-card-title">Riwayat status</h2>
                <ul v-if="riwayat.length" class="vkv-timeline">
                    <li v-for="(row, idx) in riwayat" :key="idx" class="vkv-timeline-item">
                        <div class="vkv-timeline-title">{{ riwayatLabel(row.katalog_item_riwayat_dari, row.katalog_item_riwayat_ke) }}</div>
                        <p v-if="row.katalog_item_riwayat_catatan" class="vkv-timeline-note">
                            {{ row.katalog_item_riwayat_catatan }}
                        </p>
                        <time class="vkv-timeline-time">{{ formatDate(row.created_at, 'HARI_DMY_JAM') }}</time>
                    </li>
                </ul>
                <p v-else class="vkv-empty">Belum ada riwayat.</p>
            </section>
        </div>
    </div>
</template>
