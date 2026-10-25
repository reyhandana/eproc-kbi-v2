<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import Tag from 'primevue/tag';
import { useApi } from '@/composables/useApi';
import { useBeritaEntry } from '@/composables/useBeritaEntry';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import RefStatusTag from './components/RefStatusTag.vue';
import './berita-view.css';

/** Payload tab berisi berita_id. */
const props = defineProps({
    payload: { type: Object, default: null },
});

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'berita-view';

/** Dispatcher, izin, dan pembuka form. */
const { module } = useApi();
const { can, canModule } = useRbac(MODULE_ID);
const toast = useToast();
const { confirm } = useSwal();
const { formatDate, formatUserFacingError } = useUtils();
const modulesStore = useModulesStore();
const { openBeritaEdit } = useBeritaEntry(MODULE_ID);

/** Detail tulisan. */
const row = ref(null);
/** Sedang memuat. */
const loading = ref(false);
/** Galat muat. */
const pageError = ref('');
/** Sedang mengubah status. */
const acting = ref(false);

/** Boleh mengubah lewat form. */
const canEdit = computed(() => canModule('berita-entry'));
/** Boleh menerbitkan. */
const canPublish = computed(() => can('berita_terbitkan') && row.value?.berita_status !== 'terbit');
/** Boleh mengarsipkan. */
const canArchive = computed(() => can('berita_arsip') && row.value?.berita_status === 'terbit');
/** Label jenis. */
const jenisLabel = computed(() => (row.value?.berita_jenis === 'pengumuman' ? 'Pengumuman' : 'Berita'));

/** Muat detail. */
async function load() {
    const id = String(props.payload?.berita_id ?? '').trim();
    if (!id) {
        pageError.value = 'Berita tidak ditemukan.';
        return;
    }
    loading.value = true;
    pageError.value = '';
    try {
        const res = await module(MODULE_ID, 'berita', 'get', { berita_id: id });
        row.value = res.result ?? null;
    } catch (e) {
        row.value = null;
        pageError.value = formatUserFacingError(e);
    } finally {
        loading.value = false;
    }
}

/** Tutup tab ini. */
function closeView() {
    const tabId = modulesStore.activeTab;
    if (tabId) modulesStore.closeTab(tabId);
}

/** Ubah status lalu beri tahu daftar. */
async function setStatus(action, title, text) {
    const ok = await confirm(title, text, 'Ya');
    if (!ok) return;
    acting.value = true;
    try {
        const res = await module(MODULE_ID, 'berita', action, { berita_id: row.value.berita_id });
        toast.success(res.message || 'Status diperbarui.');
        window.dispatchEvent(new CustomEvent('fw:berita-saved', { detail: { berita_id: row.value.berita_id } }));
        await load();
    } catch (e) {
        toast.error(formatUserFacingError(e));
    } finally {
        acting.value = false;
    }
}

/** Terbitkan tulisan. */
function publish() {
    void setStatus('terbitkan', 'Terbitkan berita?', 'Tulisan akan dapat dibaca sesuai tujuan yang dipilih.');
}

/** Arsipkan tulisan. */
function archive() {
    void setStatus('arsip', 'Arsipkan berita?', 'Tulisan tidak lagi tampil bagi pembaca.');
}

/** Buka form ubah. */
function edit() {
    openBeritaEdit({ berita_id: row.value?.berita_id, berita_judul: row.value?.berita_judul });
}

/** Rentang jadwal tayang. */
function jadwal(item) {
    const mulai = item?.berita_tayang_mulai ? formatDate(item.berita_tayang_mulai, 'DM3Y_JAM') : 'segera';
    const selesai = item?.berita_tayang_selesai ? formatDate(item.berita_tayang_selesai, 'DM3Y_JAM') : 'tanpa batas';
    return `${mulai} – ${selesai}`;
}

watch(() => props.payload?.berita_id, () => { void load(); });
onMounted(() => { void load(); });
</script>

<template>
    <div class="module-berita-view">
        <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
        <div v-if="loading" class="bv-loading"><ProgressSpinner style="width: 2.5rem; height: 2.5rem" /></div>
        <template v-else-if="row">
            <header class="bv-hero">
                <img v-if="row.berita_sampul" :src="row.berita_sampul" alt="" class="bv-cover" />
                <div class="bv-hero-main">
                    <p class="bv-kode">{{ row.berita_nomor }} · {{ jenisLabel }}<template v-if="row.kategori_nama"> · {{ row.kategori_kode }} {{ row.kategori_nama }}</template></p>
                    <h1>{{ row.berita_judul }}</h1>
                    <p v-if="row.berita_ringkasan" class="bv-lead">{{ row.berita_ringkasan }}</p>
                    <div class="bv-meta">
                        <RefStatusTag :status="row.berita_status" />
                        <span>{{ row.pembuat_nama }}</span>
                        <span>{{ jadwal(row) }}</span>
                    </div>
                    <div class="bv-chips">
                        <Tag v-for="(item, index) in (row.audiens_ringkas || '').split(', ').filter(Boolean)" :key="index" :value="item" severity="secondary" />
                    </div>
                </div>
                <div class="bv-actions">
                    <Button label="Kembali" icon="pi pi-arrow-left" severity="secondary" outlined size="small" @click="closeView" />
                    <Button v-if="canEdit" label="Ubah" icon="pi pi-pencil" outlined size="small" @click="edit" />
                    <Button v-if="canPublish" label="Terbitkan" icon="pi pi-check" size="small" :loading="acting" @click="publish" />
                    <Button v-if="canArchive" label="Arsipkan" icon="pi pi-inbox" severity="secondary" size="small" :loading="acting" @click="archive" />
                </div>
            </header>
            <Message v-if="row.berita_status === 'draf'" severity="info" :closable="false">Tulisan ini masih draf dan belum tampil bagi pembaca.</Message>
            <article v-if="row.berita_isi" class="bv-html" v-html="row.berita_isi"></article>
            <p v-else class="bv-empty">Isi tulisan belum diisi.</p>
        </template>
    </div>
</template>
